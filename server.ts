import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import type { ReadableStream as NodeWebReadableStream } from 'stream/web';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const GRIDDED_DIR = path.resolve(__dirname, 'data', 'gridded_imd');
const PERMANENT_ASSETS_DIR = path.resolve(
  __dirname,
  'public',
  'assets',
  'aistudio',
);
const ALLOWED_EXTENSIONS = new Set([
  '.csv',
  '.tsv',
  '.txt',
  '.json',
  '.gz',
  '.nc',
  '.nc4',
  '.zip',
  '.dat',
  '.asc',
  '.xlsx',
  '.xls',
  '.parquet',
  '.grd',
  '.ctl',
  '.grib',
  '.grib2',
  '.grb',
  '.h5',
  '.hdf',
  '.hdf5',
  '.pdf',
  '.xml',
  '.md',
  '.7z',
  '.tar',
  '.bz2',
  '.xz',
]);
const MAX_CHUNK_BYTES = 10 * 1024 * 1024; // 10 MB per chunk (well under Cloud Run 32 MB request limit)
const MAX_SUMMARY_BYTES = 20 * 1024 * 1024; // 20 MB for pre-aggregated JSON/CSV summaries
const MAX_ACTIVE_SESSIONS = 16;

interface UploadSession {
  uploadId: string;
  safeFilename: string;
  finalPath: string;
  partPath: string;
  totalBytes: number;
  receivedBytes: number;
  createdAt: number;
  updatedAt: number;
}

const uploadSessions = new Map<string, UploadSession>();

/** Ensures the dedicated gridded data folder and portal subfolders exist on startup. */
async function ensureGriddedDir(): Promise<void> {
  await fsp.mkdir(GRIDDED_DIR, { recursive: true });
  await fsp.mkdir(path.resolve(GRIDDED_DIR, 'imd_tmax'), { recursive: true });
  await fsp.mkdir(path.resolve(GRIDDED_DIR, 'gridded_parts'), {
    recursive: true,
  });
}

/**
 * Sanitizes a user-provided filename or relative folder path (e.g. "folder/sub/data.csv")
 * and verifies strict confinement inside GRIDDED_DIR.
 * Rejects absolute paths, traversal sequences, hidden dotfiles/folders, excessive depth,
 * and disallowed extensions.
 */
function resolveSafeGriddedPath(rawRelativePath: string): {
  safeName: string;
  resolvedPath: string;
} | null {
  const normalized = rawRelativePath.trim().replace(/\\/g, '/');
  if (
    !normalized ||
    normalized.length > 260 ||
    normalized.startsWith('/') ||
    normalized.includes('\0') ||
    normalized.includes('..')
  ) {
    return null;
  }

  const rawSegments = normalized.split('/').filter((s) => s.length > 0);
  if (rawSegments.length === 0 || rawSegments.length > 12) {
    return null;
  }

  const safeSegments: string[] = [];
  for (const seg of rawSegments) {
    if (seg === '.' || seg === '..' || seg.startsWith('.') || seg.length > 140) {
      return null;
    }
    const clean = seg.replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!clean || clean.startsWith('.') || clean.includes('..')) {
      return null;
    }
    safeSegments.push(clean);
  }

  const leaf = safeSegments[safeSegments.length - 1];
  if (leaf === 'README.md') {
    return null;
  }

  const ext = path.extname(leaf).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) && !/^\.\d{3}$/.test(ext)) {
    return null;
  }

  const safeName = safeSegments.join('/');
  const resolvedPath = path.resolve(GRIDDED_DIR, ...safeSegments);
  if (!resolvedPath.startsWith(GRIDDED_DIR + path.sep)) {
    return null;
  }

  return { safeName, resolvedPath };
}

function normalizeHost(raw: string): string {
  const first = raw.split(',')[0]?.trim().toLowerCase() ?? '';
  return first.replace(/:(80|443)$/, '');
}

/**
 * Verifies same-origin or explicit X-Requested-With header on state-changing routes.
 * Handles Cloud Run / Nginx forwarded host headers cleanly while keeping CORS/CSRF protection.
 */
function requireSameOriginMutation(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const xrw = req.header('x-requested-with');
  const origin = req.header('origin');
  const forwardedHost = req.header('x-forwarded-host') || '';
  const directHost = req.header('host') || '';

  if (origin) {
    try {
      const originHost = normalizeHost(new URL(origin).host);
      const candidates = [forwardedHost, directHost]
        .filter(Boolean)
        .map(normalizeHost);
      if (candidates.includes(originHost)) {
        next();
        return;
      }
      // Browsers cannot attach custom X-Requested-With cross-origin without CORS preflight
      // (and this server sets no Access-Control-Allow-Origin), so XMLHttpRequest from
      // Cloud Run / localhost preview hosts is safe even if a proxy rewrites Host.
      if (
        xrw === 'XMLHttpRequest' &&
        (originHost.endsWith('.run.app') ||
          originHost.startsWith('localhost') ||
          originHost.startsWith('127.0.0.1'))
      ) {
        next();
        return;
      }
      res.status(403).json({
        error: `Cross-origin mutation rejected (origin=${originHost}, host=${candidates.join('|')}).`,
      });
      return;
    } catch {
      res.status(403).json({ error: 'Invalid Origin header.' });
      return;
    }
  }

  if (xrw === 'XMLHttpRequest') {
    next();
    return;
  }

  res.status(403).json({ error: 'Missing required request verification header.' });
}

/**
 * Reads only the first `maxBytes` of a file using a stream so even a 22 GB CSV
 * inspects instantaneously in constant memory.
 */
async function peekFileHead(
  filePath: string,
  maxBytes = 16384,
): Promise<{ header: string[]; sampleLines: string[]; delimiter: string }> {
  const chunks: Buffer[] = [];
  let totalRead = 0;

  await new Promise<void>((resolve, reject) => {
    const stream = fs.createReadStream(filePath, {
      start: 0,
      end: Math.max(0, maxBytes - 1),
    });
    stream.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      chunks.push(buf);
      totalRead += buf.length;
      if (totalRead >= maxBytes) {
        stream.destroy();
      }
    });
    stream.on('end', () => resolve());
    stream.on('close', () => resolve());
    stream.on('error', (err) => reject(err));
  });

  const text = Buffer.concat(chunks).toString('utf8');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const firstLine = lines[0] ?? '';
  const delimiter =
    firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const header = firstLine
    ? firstLine.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''))
    : [];

  return {
    header,
    sampleLines: lines.slice(0, 6),
    delimiter,
  };
}

function flatKeyFor(safeName: string): string {
  const hash = crypto
    .createHash('sha1')
    .update(safeName)
    .digest('hex')
    .slice(0, 12);
  const leaf = path.basename(safeName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${leaf}.${hash}`;
}

function metaPathFor(safeFilename: string): string {
  return path.resolve(GRIDDED_DIR, `${flatKeyFor(safeFilename)}.upload-meta.json`);
}

async function saveSessionMeta(session: UploadSession): Promise<void> {
  const mPath = metaPathFor(session.safeFilename);
  if (!mPath.startsWith(GRIDDED_DIR + path.sep)) return;
  await fsp.writeFile(mPath, JSON.stringify(session), 'utf8');
}

async function removeSessionMeta(safeFilename: string): Promise<void> {
  try {
    await fsp.unlink(metaPathFor(safeFilename));
  } catch {
    // ignore if absent
  }
}

async function recoverSessionFromDisk(
  safeFilename: string,
  totalBytes: number,
): Promise<UploadSession | null> {
  try {
    const raw = await fsp.readFile(metaPathFor(safeFilename), 'utf8');
    const parsed = JSON.parse(raw) as UploadSession;
    if (
      parsed.safeFilename !== safeFilename ||
      parsed.totalBytes !== totalBytes
    ) {
      return null;
    }
    const resolvedPart = path.resolve(GRIDDED_DIR, path.basename(parsed.partPath));
    if (!resolvedPart.startsWith(GRIDDED_DIR + path.sep)) return null;
    const targetResolved = resolveSafeGriddedPath(safeFilename);
    if (!targetResolved) return null;
    const st = await fsp.stat(resolvedPart);
    parsed.partPath = resolvedPart;
    parsed.finalPath = targetResolved.resolvedPath;
    parsed.receivedBytes = st.size;
    parsed.updatedAt = Date.now();
    uploadSessions.set(parsed.uploadId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

async function recoverSessionByIdFromDisk(
  uploadId: string,
): Promise<UploadSession | null> {
  if (!uploadId) return null;
  try {
    const entries = await fsp.readdir(GRIDDED_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.upload-meta.json')) continue;
      const fullMeta = path.resolve(GRIDDED_DIR, entry.name);
      if (!fullMeta.startsWith(GRIDDED_DIR + path.sep)) continue;
      try {
        const raw = await fsp.readFile(fullMeta, 'utf8');
        const parsed = JSON.parse(raw) as UploadSession;
        if (parsed.uploadId !== uploadId) continue;
        const resolvedPart = path.resolve(
          GRIDDED_DIR,
          path.basename(parsed.partPath),
        );
        if (!resolvedPart.startsWith(GRIDDED_DIR + path.sep)) return null;
        const targetResolved = resolveSafeGriddedPath(parsed.safeFilename);
        if (!targetResolved) return null;
        const st = await fsp.stat(resolvedPart);
        parsed.partPath = resolvedPart;
        parsed.finalPath = targetResolved.resolvedPath;
        parsed.receivedBytes = st.size;
        parsed.updatedAt = Date.now();
        uploadSessions.set(parsed.uploadId, parsed);
        return parsed;
      } catch {
        // skip corrupted or stale meta
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function listGriddedFilesRecursive(
  dirPath: string,
  relPrefix = '',
  depth = 0,
): Promise<
  Array<{
    name: string;
    sizeBytes: number;
    modifiedAt: string;
    relativePath: string;
  }>
> {
  if (depth > 12) return [];
  const entries = await fsp.readdir(dirPath, { withFileTypes: true });
  const results: Array<{
    name: string;
    sizeBytes: number;
    modifiedAt: string;
    relativePath: string;
  }> = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.resolve(dirPath, entry.name);
    if (!fullPath.startsWith(GRIDDED_DIR + path.sep)) continue;

    if (entry.isDirectory()) {
      const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const nested = await listGriddedFilesRecursive(
        fullPath,
        nextRel,
        depth + 1,
      );
      results.push(...nested);
    } else if (entry.isFile()) {
      if (
        entry.name === 'README.md' ||
        entry.name.endsWith('.part') ||
        entry.name.endsWith('.upload-meta.json')
      ) {
        continue;
      }
      const stat = await fsp.stat(fullPath);
      const name = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      results.push({
        name,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        relativePath: `data/gridded_imd/${name}`,
      });
    }
  }
  return results;
}

async function listInProgressUploads(): Promise<
  Array<{
    name: string;
    receivedBytes: number;
    totalBytes: number;
    modifiedAt: string;
  }>
> {
  const inProgress: Array<{
    name: string;
    receivedBytes: number;
    totalBytes: number;
    modifiedAt: string;
  }> = [];
  try {
    const entries = await fsp.readdir(GRIDDED_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.upload-meta.json')) continue;
      const fullMeta = path.resolve(GRIDDED_DIR, entry.name);
      if (!fullMeta.startsWith(GRIDDED_DIR + path.sep)) continue;
      try {
        const raw = await fsp.readFile(fullMeta, 'utf8');
        const parsed = JSON.parse(raw) as UploadSession;
        const resolvedPart = path.resolve(
          GRIDDED_DIR,
          path.basename(parsed.partPath),
        );
        if (!resolvedPart.startsWith(GRIDDED_DIR + path.sep)) continue;
        const st = await fsp.stat(resolvedPart);
        inProgress.push({
          name: parsed.safeFilename,
          receivedBytes: st.size,
          totalBytes: parsed.totalBytes,
          modifiedAt: st.mtime.toISOString(),
        });
      } catch {
        // skip stale metadata
      }
    }
  } catch {
    // ignore
  }
  return inProgress.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

async function listPermanentDatasets(
  dirPath = PERMANENT_ASSETS_DIR,
  relPrefix = '',
  depth = 0,
): Promise<
  Array<{
    name: string;
    sizeBytes: number;
    modifiedAt: string;
    relativePath: string;
  }>
> {
  if (depth > 4) return [];
  const out: Array<{
    name: string;
    sizeBytes: number;
    modifiedAt: string;
    relativePath: string;
  }> = [];
  try {
    const entries = await fsp.readdir(dirPath, {
      withFileTypes: true,
    });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.resolve(dirPath, entry.name);
      if (!fullPath.startsWith(PERMANENT_ASSETS_DIR + path.sep)) continue;
      if (entry.isDirectory()) {
        const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        const nested = await listPermanentDatasets(fullPath, nextRel, depth + 1);
        out.push(...nested);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (
          ext !== '.csv' &&
          ext !== '.json' &&
          ext !== '.gz' &&
          ext !== '.zip' &&
          ext !== '.parquet' &&
          !/^\.\d{3}$/.test(ext)
        ) {
          continue;
        }
        const st = await fsp.stat(fullPath);
        const name = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        out.push({
          name,
          sizeBytes: st.size,
          modifiedAt: st.mtime.toISOString(),
          relativePath: `public/assets/aistudio/${name}`,
        });
      }
    }
  } catch {
    // ignore if folder missing
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function getFolderSnapshot() {
  await ensureGriddedDir();
  const [files, inProgress, permanentFiles] = await Promise.all([
    listGriddedFilesRecursive(GRIDDED_DIR),
    listInProgressUploads(),
    listPermanentDatasets(),
  ]);
  files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));

  let freeBytes: number | null = null;
  try {
    const fsStat = await fsp.statfs(GRIDDED_DIR);
    freeBytes = Number(fsStat.bavail) * Number(fsStat.bsize);
  } catch {
    freeBytes = null;
  }

  return {
    folderPath: 'data/gridded_imd',
    freeBytes,
    files,
    inProgress,
    permanentFiles,
  };
}

async function startServer(): Promise<void> {
  await ensureGriddedDir();
  const app = express();
  app.set('trust proxy', 1);

  // Prevent browser or proxy caching on all gridded & Google Drive storage API endpoints
  app.use(
    ['/api/gridded', '/api/drive'],
    (_req: Request, res: Response, next: NextFunction) => {
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate',
      );
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Surrogate-Control', 'no-store');
      next();
    },
  );

  // 1. List files in /data/gridded_imd (including uploaded subfolders & in-progress partials)
  app.get('/api/gridded/files', async (_req: Request, res: Response) => {
    try {
      const snapshot = await getFolderSnapshot();
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Unable to list gridded folder.',
      });
    }
  });

  // 2. Stream-inspect header & first 5 rows of any file in /data/gridded_imd
  app.post(
    '/api/gridded/inspect',
    express.json({ limit: '64kb' }),
    requireSameOriginMutation,
    async (req: Request, res: Response) => {
      try {
        const filename =
          typeof req.body?.filename === 'string' ? req.body.filename : '';
        const resolved = resolveSafeGriddedPath(filename);
        if (!resolved) {
          res.status(400).json({ error: 'Invalid filename.' });
          return;
        }
        const stat = await fsp.stat(resolved.resolvedPath);
        const head = await peekFileHead(resolved.resolvedPath);
        res.json({
          name: resolved.safeName,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
          header: head.header,
          sampleLines: head.sampleLines,
          delimiter: head.delimiter,
        });
      } catch (err) {
        res.status(404).json({
          error:
            err instanceof Error ? err.message : 'File could not be inspected.',
        });
      }
    },
  );

  // 3. Initialize a resumable chunked upload into /data/gridded_imd
  app.post(
    '/api/gridded/upload-init',
    express.json({ limit: '64kb' }),
    requireSameOriginMutation,
    async (req: Request, res: Response) => {
      try {
        if (uploadSessions.size >= MAX_ACTIVE_SESSIONS) {
          const cutoff = Date.now() - 6 * 60 * 60 * 1000;
          for (const [id, sess] of uploadSessions.entries()) {
            if (sess.updatedAt < cutoff) uploadSessions.delete(id);
          }
        }

        const rawFilename =
          typeof req.body?.filename === 'string' ? req.body.filename : '';
        const totalBytes = Number(req.body?.totalBytes ?? 0);
        const overwrite = Boolean(req.body?.overwrite);

        const resolved = resolveSafeGriddedPath(rawFilename);
        if (!resolved) {
          res.status(400).json({
            error:
              'Invalid filename. Allowed extensions: .csv, .tsv, .txt, .json, .gz',
          });
          return;
        }
        if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
          res.status(400).json({ error: 'Invalid file size.' });
          return;
        }

        await ensureGriddedDir();

        // Check in-memory or disk-persisted session for exact resume
        if (!overwrite) {
          for (const existing of uploadSessions.values()) {
            if (
              existing.safeFilename === resolved.safeName &&
              existing.totalBytes === totalBytes
            ) {
              try {
                const st = await fsp.stat(existing.partPath);
                existing.receivedBytes = st.size;
                existing.updatedAt = Date.now();
                res.json({
                  uploadId: existing.uploadId,
                  safeFilename: existing.safeFilename,
                  receivedBytes: existing.receivedBytes,
                  resumed: true,
                });
                return;
              } catch {
                uploadSessions.delete(existing.uploadId);
              }
            }
          }

          const recovered = await recoverSessionFromDisk(
            resolved.safeName,
            totalBytes,
          );
          if (recovered) {
            res.json({
              uploadId: recovered.uploadId,
              safeFilename: recovered.safeFilename,
              receivedBytes: recovered.receivedBytes,
              resumed: true,
            });
            return;
          }
        }

        const uploadId = crypto.randomUUID();
        const partPath = path.resolve(
          GRIDDED_DIR,
          `${flatKeyFor(resolved.safeName)}.${uploadId}.part`,
        );
        if (!partPath.startsWith(GRIDDED_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid upload target path.' });
          return;
        }

        await fsp.writeFile(partPath, Buffer.alloc(0));

        const session: UploadSession = {
          uploadId,
          safeFilename: resolved.safeName,
          finalPath: resolved.resolvedPath,
          partPath,
          totalBytes,
          receivedBytes: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        uploadSessions.set(uploadId, session);
        await saveSessionMeta(session);

        res.json({
          uploadId,
          safeFilename: resolved.safeName,
          receivedBytes: 0,
          resumed: false,
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to initialize upload.',
        });
      }
    },
  );

  // 4. Append a single binary chunk (up to 10 MB) straight to disk
  app.post(
    '/api/gridded/upload-chunk',
    requireSameOriginMutation,
    express.raw({
      type: 'application/octet-stream',
      limit: MAX_CHUNK_BYTES,
    }),
    async (req: Request, res: Response) => {
      try {
        const uploadId = String(req.header('x-upload-id') || '');
        const offset = Number(req.header('x-chunk-offset') ?? -1);
        const session =
          uploadSessions.get(uploadId) ??
          (await recoverSessionByIdFromDisk(uploadId));

        if (!session) {
          res.status(404).json({ error: 'Upload session not found.' });
          return;
        }
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Empty chunk payload.' });
          return;
        }
        if (!Number.isInteger(offset) || offset < 0) {
          res.status(400).json({ error: 'Invalid chunk offset.' });
          return;
        }

        // Idempotent retry handling: if client retries an already-written offset
        if (offset < session.receivedBytes) {
          res.json({
            uploadId,
            receivedBytes: session.receivedBytes,
            skippedDuplicate: true,
          });
          return;
        }

        if (offset !== session.receivedBytes) {
          res.status(409).json({
            error: `Out-of-order chunk offset ${offset}; expected ${session.receivedBytes}.`,
            expectedOffset: session.receivedBytes,
          });
          return;
        }

        if (session.receivedBytes + req.body.length > session.totalBytes) {
          res.status(400).json({
            error: 'Chunk exceeds declared totalBytes.',
          });
          return;
        }

        await fsp.appendFile(session.partPath, req.body);
        session.receivedBytes += req.body.length;
        session.updatedAt = Date.now();

        res.json({
          uploadId,
          receivedBytes: session.receivedBytes,
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Failed to write file chunk.',
        });
      }
    },
  );

  // 5. Finalize chunked upload atomically (.part -> final filename)
  app.post(
    '/api/gridded/upload-complete',
    express.json({ limit: '64kb' }),
    requireSameOriginMutation,
    async (req: Request, res: Response) => {
      try {
        const uploadId =
          typeof req.body?.uploadId === 'string' ? req.body.uploadId : '';
        const session =
          uploadSessions.get(uploadId) ??
          (await recoverSessionByIdFromDisk(uploadId));
        if (!session) {
          res.status(404).json({ error: 'Upload session not found.' });
          return;
        }

        const stat = await fsp.stat(session.partPath);
        if (stat.size !== session.totalBytes) {
          res.status(400).json({
            error: `Incomplete file: received ${stat.size} of ${session.totalBytes} bytes.`,
          });
          return;
        }

        await fsp.mkdir(path.dirname(session.finalPath), { recursive: true });
        try {
          await fsp.rename(session.partPath, session.finalPath);
        } catch (renameErr: unknown) {
          const code =
            renameErr && typeof renameErr === 'object' && 'code' in renameErr
              ? String((renameErr as { code?: unknown }).code)
              : '';
          if (code === 'EXDEV') {
            await fsp.copyFile(session.partPath, session.finalPath);
            await fsp.unlink(session.partPath);
          } else {
            throw renameErr;
          }
        }

        const verified = await fsp.stat(session.finalPath);
        if (verified.size !== session.totalBytes) {
          res.status(500).json({
            error: `Disk verification mismatch: expected ${session.totalBytes} bytes, found ${verified.size} bytes.`,
          });
          return;
        }

        uploadSessions.delete(uploadId);
        await removeSessionMeta(session.safeFilename);

        const snapshot = await getFolderSnapshot();
        res.json({
          ok: true,
          name: session.safeFilename,
          sizeBytes: verified.size,
          relativePath: `data/gridded_imd/${session.safeFilename}`,
          files: snapshot.files,
          inProgress: snapshot.inProgress,
          permanentFiles: snapshot.permanentFiles,
          freeBytes: snapshot.freeBytes,
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Failed to finalize upload.',
        });
      }
    },
  );

  // 6. Abort an in-progress chunked upload and clean up .part file
  app.post(
    '/api/gridded/upload-abort',
    express.json({ limit: '64kb' }),
    requireSameOriginMutation,
    async (req: Request, res: Response) => {
      const uploadId =
        typeof req.body?.uploadId === 'string' ? req.body.uploadId : '';
      const session = uploadSessions.get(uploadId);
      if (session) {
        uploadSessions.delete(uploadId);
        await removeSessionMeta(session.safeFilename);
        try {
          await fsp.unlink(session.partPath);
        } catch {
          // ignore if already removed
        }
      }
      res.json({ ok: true });
    },
  );

  // 7. Save compact client-side pre-aggregated gridded summary directly into /data/gridded_imd
  app.post(
    '/api/gridded/save-summary',
    express.json({ limit: MAX_SUMMARY_BYTES }),
    requireSameOriginMutation,
    async (req: Request, res: Response) => {
      try {
        const rawFilename =
          typeof req.body?.filename === 'string' ? req.body.filename : '';
        const content =
          typeof req.body?.content === 'string' ? req.body.content : '';
        const resolved = resolveSafeGriddedPath(rawFilename);
        if (!resolved) {
          res.status(400).json({ error: 'Invalid summary filename.' });
          return;
        }
        if (!content || content.length === 0) {
          res.status(400).json({ error: 'Summary content is empty.' });
          return;
        }
        await ensureGriddedDir();
        await fsp.writeFile(resolved.resolvedPath, content, 'utf8');
        const stat = await fsp.stat(resolved.resolvedPath);
        res.json({
          ok: true,
          name: resolved.safeName,
          sizeBytes: stat.size,
          relativePath: `data/gridded_imd/${resolved.safeName}`,
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Failed to save summary file.',
        });
      }
    },
  );

  // 8. Delete a file inside /data/gridded_imd (supports nested folder paths via ?path=...)
  app.delete(
    '/api/gridded/file',
    requireSameOriginMutation,
    async (req: Request, res: Response) => {
      try {
        const rawName = typeof req.query.path === 'string' ? req.query.path : '';
        const resolved = resolveSafeGriddedPath(rawName);
        if (!resolved) {
          res.status(400).json({ error: 'Invalid filename.' });
          return;
        }
        await fsp.unlink(resolved.resolvedPath);
        res.json({ ok: true, deleted: resolved.safeName });
      } catch (err) {
        res.status(404).json({
          error: err instanceof Error ? err.message : 'File not found.',
        });
      }
    },
  );

  // Backwards-compatible flat delete route
  app.delete(
    '/api/gridded/files/:name',
    requireSameOriginMutation,
    async (req: Request, res: Response) => {
      try {
        const rawName = String(req.params.name || '');
        const resolved = resolveSafeGriddedPath(rawName);
        if (!resolved) {
          res.status(400).json({ error: 'Invalid filename.' });
          return;
        }
        await fsp.unlink(resolved.resolvedPath);
        res.json({ ok: true, deleted: resolved.safeName });
      } catch (err) {
        res.status(404).json({
          error: err instanceof Error ? err.message : 'File not found.',
        });
      }
    },
  );

  // 9. Stream a file directly from Google Drive into the unified /data/gridded_imd folder using client Bearer token
  app.post(
    '/api/drive/pull',
    express.json({ limit: '64kb' }),
    requireSameOriginMutation,
    async (req: Request, res: Response) => {
      const authHeader = req.header('authorization') || '';
      if (!authHeader.startsWith('Bearer ') || authHeader.length < 20) {
        res
          .status(401)
          .json({ error: 'Missing Google Drive Bearer access token.' });
        return;
      }

      const fileId = typeof req.body?.fileId === 'string' ? req.body.fileId.trim() : '';
      const rawFilename =
        typeof req.body?.filename === 'string' ? req.body.filename.trim() : '';
      const rawRelativePath =
        typeof req.body?.relativePath === 'string'
          ? req.body.relativePath.trim()
          : '';
      const mimeType =
        typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
      const rawSubfolder =
        typeof req.body?.subfolder === 'string' ? req.body.subfolder.trim() : '';

      if (!/^[a-zA-Z0-9_-]{8,128}$/.test(fileId)) {
        res.status(400).json({ error: 'Invalid Google Drive fileId.' });
        return;
      }

      const isGoogleSheet =
        mimeType === 'application/vnd.google-apps.spreadsheet';

      let combinedRel = '';
      if (rawRelativePath) {
        combinedRel = rawRelativePath;
      } else {
        const targetFilename = path.basename(rawFilename || `drive_${fileId}.csv`);
        const allowedSubfolders = new Set(['', 'imd_tmax', 'gridded_parts']);
        if (!allowedSubfolders.has(rawSubfolder)) {
          res.status(400).json({ error: 'Invalid target subfolder.' });
          return;
        }
        combinedRel = rawSubfolder
          ? `${rawSubfolder}/${targetFilename}`
          : targetFilename;
      }

      if (isGoogleSheet && !combinedRel.toLowerCase().endsWith('.csv')) {
        combinedRel = `${combinedRel}.csv`;
      }

      const resolved = resolveSafeGriddedPath(combinedRel);
      if (!resolved) {
        res.status(400).json({
          error: `Unsupported or unsafe path "${combinedRel}". Allowed data formats: .csv, .tsv, .txt, .json, .gz, .zip, .nc, .parquet, .grd, .001+ parts.`,
        });
        return;
      }

      await ensureGriddedDir();
      const tempPartPath = path.resolve(
        GRIDDED_DIR,
        `${flatKeyFor(resolved.safeName)}.${crypto.randomUUID()}.part`,
      );
      if (!tempPartPath.startsWith(GRIDDED_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid staging path.' });
        return;
      }

      try {
        const driveUrl = isGoogleSheet
          ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text%2Fcsv`
          : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;

        const driveRes = await fetch(driveUrl, {
          headers: { Authorization: authHeader },
        });

        if (driveRes.status === 401) {
          res.status(401).json({
            error:
              'Google Drive session expired (401). Please click Sign in with Google again.',
          });
          return;
        }

        if (!driveRes.ok || !driveRes.body) {
          const errText = await driveRes.text().catch(() => '');
          res.status(driveRes.status >= 400 ? driveRes.status : 502).json({
            error: `Google Drive download failed (HTTP ${driveRes.status})${errText ? `: ${errText.slice(0, 180)}` : ''}`,
          });
          return;
        }

        await fsp.mkdir(path.dirname(resolved.resolvedPath), {
          recursive: true,
        });
        const nodeStream = Readable.fromWeb(
          driveRes.body as unknown as NodeWebReadableStream,
        );
        await pipeline(nodeStream, fs.createWriteStream(tempPartPath));

        try {
          await fsp.rename(tempPartPath, resolved.resolvedPath);
        } catch (renameErr: unknown) {
          const code =
            renameErr && typeof renameErr === 'object' && 'code' in renameErr
              ? String((renameErr as { code?: unknown }).code)
              : '';
          if (code === 'EXDEV') {
            await fsp.copyFile(tempPartPath, resolved.resolvedPath);
            await fsp.unlink(tempPartPath);
          } else {
            throw renameErr;
          }
        }

        const verified = await fsp.stat(resolved.resolvedPath);
        const snapshot = await getFolderSnapshot();
        res.json({
          ok: true,
          name: resolved.safeName,
          sizeBytes: verified.size,
          relativePath: `data/gridded_imd/${resolved.safeName}`,
          files: snapshot.files,
          inProgress: snapshot.inProgress,
          permanentFiles: snapshot.permanentFiles,
          freeBytes: snapshot.freeBytes,
        });
      } catch (err) {
        try {
          await fsp.unlink(tempPartPath);
        } catch {
          // ignore cleanup errors
        }
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to stream file from Google Drive.',
        });
      }
    },
  );

  // 10. Read/stream any file from the designated /data/gridded_imd folder so any page or analysis module can use it directly
  app.get('/api/gridded/read', async (req: Request, res: Response) => {
    try {
      const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
      const resolved = resolveSafeGriddedPath(rawPath);
      if (!resolved) {
        res.status(400).json({ error: 'Invalid data path.' });
        return;
      }
      const st = await fsp.stat(resolved.resolvedPath);
      if (!st.isFile()) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      const ext = path.extname(resolved.resolvedPath).toLowerCase();
      if (ext === '.json') res.type('application/json; charset=utf-8');
      else if (ext === '.csv') res.type('text/csv; charset=utf-8');
      else if (ext === '.tsv' || ext === '.txt' || ext === '.md')
        res.type('text/plain; charset=utf-8');
      else res.type('application/octet-stream');

      res.setHeader('Content-Length', String(st.size));
      fs.createReadStream(resolved.resolvedPath).pipe(res);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'File not found.',
      });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Vrsti-Vijnana server listening on http://0.0.0.0:${PORT} (gridded drop folder: ${GRIDDED_DIR})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
