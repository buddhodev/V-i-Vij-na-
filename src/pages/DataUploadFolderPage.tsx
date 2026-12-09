import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FolderOpen,
  FolderUp,
  HardDrive,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import {
  KpiCard,
  NoticeBox,
  PageHeader,
  SectionHeading,
} from '../components/UiPrimitives';
import type { Language } from '../data/translations';

interface FolderFileItem {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  relativePath: string;
}

interface InspectResult {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  header: string[];
  sampleLines: string[];
  delimiter: string;
}

type QueueItemStatus =
  | 'queued'
  | 'uploading'
  | 'paused'
  | 'completed'
  | 'error';

interface UploadQueueItem {
  id: string;
  file: File;
  relativePath: string;
  sizeBytes: number;
  uploadedBytes: number;
  status: QueueItemStatus;
  errorMsg?: string;
}

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (
    success: (file: File) => void,
    error?: (err: unknown) => void,
  ) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: FileSystemEntryLike[]) => void,
      error?: (err: unknown) => void,
    ) => void;
  };
}

const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks — reliable across proxy timeouts
const MAX_CHUNK_RETRIES = 12;
const ALLOWED_EXTS = new Set([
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
]);

function hasAllowedExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return false;
  return ALLOWED_EXTS.has(lower.slice(dot));
}

function isHiddenPath(relPath: string): boolean {
  return relPath
    .split('/')
    .some((seg) => seg.startsWith('.') || seg === '__MACOSX' || seg === 'Thumbs.db');
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) {
    return '—';
  }
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)),
  );
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx >= 2 ? 2 : 1)} ${units[idx]}`;
}

function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    const snippet = text.replace(/<[^>]+>/g, ' ').trim().slice(0, 120);
    throw new Error(
      `HTTP ${res.status} non-JSON response (${snippet || 'proxy timeout / gateway reset'})`,
    );
  }
}

async function readDroppedEntries(
  items: DataTransferItemList,
): Promise<Array<{ file: File; relativePath: string }>> {
  const collected: Array<{ file: File; relativePath: string }> = [];

  const readEntry = async (
    entry: FileSystemEntryLike,
    prefix: string,
  ): Promise<void> => {
    if (entry.isFile && entry.file) {
      await new Promise<void>((resolve) => {
        entry.file!(
          (file) => {
            const rel = prefix ? `${prefix}/${file.name}` : file.name;
            collected.push({ file, relativePath: rel });
            resolve();
          },
          () => resolve(),
        );
      });
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      while (true) {
        const batch = await new Promise<FileSystemEntryLike[]>((resolve) => {
          reader.readEntries(
            (entries) => resolve(entries),
            () => resolve([]),
          );
        });
        if (batch.length === 0) break;
        for (const child of batch) {
          await readEntry(child, nextPrefix);
        }
      }
    }
  };

  const entries: FileSystemEntryLike[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i] as DataTransferItem & {
      webkitGetAsEntry?: () => FileSystemEntryLike | null;
    };
    const entry = item.webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }

  for (const entry of entries) {
    await readEntry(entry, '');
  }
  return collected;
}

export function DataUploadFolderPage({ lang }: { lang: Language }) {
  const [folderPath, setFolderPath] = useState<string>('data/gridded_imd');
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [files, setFiles] = useState<FolderFileItem[]>([]);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [listError, setListError] = useState<string | null>(null);

  // Batch upload queue state
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [overwrite, setOverwrite] = useState<boolean>(false);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [isRunningBatch, setIsRunningBatch] = useState<boolean>(false);
  const [batchMessage, setBatchMessage] = useState<string>('');
  const [skippedNote, setSkippedNote] = useState<string | null>(null);
  const [speedBps, setSpeedBps] = useState<number>(0);
  const [retryNote, setRetryNote] = useState<string | null>(null);

  // Inspector & delete confirmation state
  const [inspectingFile, setInspectingFile] = useState<string | null>(null);
  const [inspectResult, setInspectResult] = useState<InspectResult | null>(
    null,
  );
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(
    null,
  );
  const [deletingName, setDeletingName] = useState<string | null>(null);

  const multiFileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const queueRef = useRef<UploadQueueItem[]>([]);
  const pauseRequestedRef = useRef<boolean>(false);
  const abortRequestedRef = useRef<boolean>(false);

  // Set webkitdirectory / directory attributes on folder input safely for React/TS
  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  const refreshFiles = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch('/api/gridded/files');
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : 'Unable to list folder.',
        );
      }
      setFolderPath(
        typeof data.folderPath === 'string'
          ? data.folderPath
          : 'data/gridded_imd',
      );
      setFreeBytes(typeof data.freeBytes === 'number' ? data.freeBytes : null);
      setFiles(Array.isArray(data.files) ? (data.files as FolderFileItem[]) : []);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Unable to fetch folder contents.',
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void refreshFiles();
  }, [refreshFiles]);

  const enqueueFiles = useCallback(
    (incoming: Array<{ file: File; relativePath: string }>) => {
      let skipped = 0;
      const accepted: UploadQueueItem[] = [];

      for (const { file, relativePath } of incoming) {
        const cleanRel = relativePath.replace(/^\/+/, '').replace(/\\/g, '/');
        if (
          !cleanRel ||
          file.size <= 0 ||
          isHiddenPath(cleanRel) ||
          !hasAllowedExtension(file.name)
        ) {
          skipped += 1;
          continue;
        }
        accepted.push({
          id: `${cleanRel}::${file.size}::${file.lastModified}`,
          file,
          relativePath: cleanRel,
          sizeBytes: file.size,
          uploadedBytes: 0,
          status: 'queued',
        });
      }

      if (accepted.length > 0) {
        setQueue((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const deduped = accepted.filter((item) => !existingIds.has(item.id));
          return [...prev, ...deduped];
        });
      }

      if (skipped > 0) {
        setSkippedNote(
          `Queued ${accepted.length} data file(s). Skipped ${skipped} hidden/empty/unsupported item(s) (supported: .csv, .tsv, .txt, .json, .gz, .nc, .nc4, .zip, .dat, .asc, .xlsx, .xls, .parquet).`,
        );
      } else if (accepted.length > 0) {
        setSkippedNote(null);
      }
    },
    [],
  );

  const handleFileListSelect = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming: Array<{ file: File; relativePath: string }> = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i] as File & { webkitRelativePath?: string };
      const rel =
        f.webkitRelativePath && f.webkitRelativePath.trim().length > 0
          ? f.webkitRelativePath
          : f.name;
      incoming.push({ file: f, relativePath: rel });
    }
    enqueueFiles(incoming);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      const traversed = await readDroppedEntries(e.dataTransfer.items);
      if (traversed.length > 0) {
        enqueueFiles(traversed);
        return;
      }
    }
    handleFileListSelect(e.dataTransfer.files);
  };

  const updateQueueItem = (
    id: string,
    patch: Partial<UploadQueueItem>,
  ): void => {
    setQueue((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const uploadSingleItem = async (
    item: UploadQueueItem,
    forceOverwrite: boolean,
  ): Promise<'completed' | 'paused' | 'aborted' | 'error'> => {
    updateQueueItem(item.id, { status: 'uploading', errorMsg: undefined });
    setRetryNote(null);

    let currentUploadId = '';
    let offset = 0;

    try {
      const initRes = await fetch('/api/gridded/upload-init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          filename: item.relativePath,
          totalBytes: item.sizeBytes,
          overwrite: forceOverwrite,
        }),
      });
      const initData = await parseJsonSafe(initRes);
      if (!initRes.ok) {
        throw new Error(
          typeof initData.error === 'string'
            ? initData.error
            : 'Failed to initialize upload.',
        );
      }

      currentUploadId = String(initData.uploadId || '');
      offset = Number(initData.receivedBytes ?? 0);
      updateQueueItem(item.id, { uploadedBytes: offset });

      const startTime = Date.now();
      const startOffset = offset;

      while (offset < item.sizeBytes) {
        if (abortRequestedRef.current) {
          await fetch('/api/gridded/upload-abort', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({ uploadId: currentUploadId }),
          });
          updateQueueItem(item.id, {
            status: 'queued',
            uploadedBytes: 0,
            errorMsg: 'Cancelled',
          });
          return 'aborted';
        }

        if (pauseRequestedRef.current) {
          updateQueueItem(item.id, {
            status: 'paused',
            uploadedBytes: offset,
          });
          return 'paused';
        }

        const chunkEnd = Math.min(item.sizeBytes, offset + CHUNK_SIZE_BYTES);
        const buf = await item.file.slice(offset, chunkEnd).arrayBuffer();

        let chunkDone = false;
        let lastErr = '';

        for (let attempt = 1; attempt <= MAX_CHUNK_RETRIES; attempt++) {
          try {
            const chunkRes = await fetch('/api/gridded/upload-chunk', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Requested-With': 'XMLHttpRequest',
                'X-Upload-Id': currentUploadId,
                'X-Chunk-Offset': String(offset),
              },
              body: buf,
            });

            if (chunkRes.status === 409) {
              const conflict = await parseJsonSafe(chunkRes);
              const expected = Number(conflict.expectedOffset);
              if (Number.isInteger(expected) && expected >= 0) {
                offset = expected;
                updateQueueItem(item.id, { uploadedBytes: offset });
                chunkDone = true;
                break;
              }
            }

            if (chunkRes.status === 404) {
              const reInit = await fetch('/api/gridded/upload-init', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Requested-With': 'XMLHttpRequest',
                },
                body: JSON.stringify({
                  filename: item.relativePath,
                  totalBytes: item.sizeBytes,
                  overwrite: false,
                }),
              });
              const reData = await parseJsonSafe(reInit);
              if (reInit.ok && reData.uploadId) {
                currentUploadId = String(reData.uploadId);
                offset = Number(reData.receivedBytes ?? 0);
                updateQueueItem(item.id, { uploadedBytes: offset });
                chunkDone = true;
                break;
              }
            }

            const chunkData = await parseJsonSafe(chunkRes);
            if (!chunkRes.ok) {
              throw new Error(
                typeof chunkData.error === 'string'
                  ? chunkData.error
                  : `Chunk HTTP ${chunkRes.status}`,
              );
            }

            offset = Number(chunkData.receivedBytes ?? chunkEnd);
            updateQueueItem(item.id, { uploadedBytes: offset });
            setRetryNote(null);

            const elapsedSec = Math.max(0.25, (Date.now() - startTime) / 1000);
            setSpeedBps(Math.max(0, offset - startOffset) / elapsedSec);
            chunkDone = true;
            break;
          } catch (err) {
            lastErr = err instanceof Error ? err.message : 'Network error';
            if (attempt < MAX_CHUNK_RETRIES) {
              const waitMs = Math.min(12000, 750 * Math.pow(1.6, attempt - 1));
              setRetryNote(
                `${item.relativePath}: transient error at ${formatBytes(offset)} (retry ${attempt}/${MAX_CHUNK_RETRIES} in ${(waitMs / 1000).toFixed(1)}s) — ${lastErr}`,
              );
              await new Promise((r) => setTimeout(r, waitMs));
            }
          }
        }

        if (!chunkDone) {
          throw new Error(
            `Paused at ${formatBytes(offset)} after ${MAX_CHUNK_RETRIES} retries: ${lastErr}`,
          );
        }
      }

      const completeRes = await fetch('/api/gridded/upload-complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ uploadId: currentUploadId }),
      });
      const completeData = await parseJsonSafe(completeRes);
      if (!completeRes.ok) {
        throw new Error(
          typeof completeData.error === 'string'
            ? completeData.error
            : 'Failed to finalize file.',
        );
      }

      updateQueueItem(item.id, {
        status: 'completed',
        uploadedBytes: item.sizeBytes,
        errorMsg: undefined,
      });
      return 'completed';
    } catch (err) {
      updateQueueItem(item.id, {
        status: 'error',
        errorMsg: err instanceof Error ? err.message : 'Upload error',
      });
      return 'error';
    }
  };

  const runBatchUpload = async () => {
    const pending = queueRef.current.filter((q) => q.status !== 'completed');
    if (pending.length === 0) return;

    pauseRequestedRef.current = false;
    abortRequestedRef.current = false;
    setIsRunningBatch(true);
    setBatchMessage(`Uploading ${pending.length} file(s) to /${folderPath}…`);

    let completedInRun = 0;
    let failedInRun = 0;

    for (const item of pending) {
      if (pauseRequestedRef.current || abortRequestedRef.current) break;
      setBatchMessage(`Streaming ${item.relativePath} (${formatBytes(item.sizeBytes)})…`);
      const outcome = await uploadSingleItem(item, overwrite);
      if (outcome === 'completed') {
        completedInRun += 1;
        await refreshFiles();
      } else if (outcome === 'paused') {
        setBatchMessage(
          `Batch paused on ${item.relativePath}. Click Resume All anytime to continue.`,
        );
        break;
      } else if (outcome === 'aborted') {
        setBatchMessage('Upload batch cancelled.');
        break;
      } else {
        failedInRun += 1;
      }
    }

    setIsRunningBatch(false);
    setSpeedBps(0);

    if (!pauseRequestedRef.current && !abortRequestedRef.current) {
      if (failedInRun === 0) {
        setBatchMessage(
          `Uploaded ${completedInRun} file(s) verbatim to /${folderPath}. Reply "Done" in chat whenever you want me to analyze them directly from disk.`,
        );
      } else {
        setBatchMessage(
          `Completed ${completedInRun} file(s); ${failedInRun} file(s) need retry. Click Resume / Retry All to resume them cleanly.`,
        );
      }
    }
  };

  const handleInspect = async (filename: string) => {
    setInspectingFile(filename);
    setInspectError(null);
    setInspectResult(null);
    try {
      const res = await fetch('/api/gridded/inspect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ filename }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Inspection failed.',
        );
      }
      setInspectResult(data as unknown as InspectResult);
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : 'Unable to inspect file.',
      );
    } finally {
      setInspectingFile(null);
    }
  };

  const handleDelete = async (filename: string) => {
    setDeletingName(filename);
    try {
      const res = await fetch(
        `/api/gridded/file?path=${encodeURIComponent(filename)}`,
        {
          method: 'DELETE',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        },
      );
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Delete failed.',
        );
      }
      if (inspectResult?.name === filename) {
        setInspectResult(null);
      }
      setConfirmDeleteName(null);
      await refreshFiles();
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Unable to delete file.',
      );
    } finally {
      setDeletingName(null);
    }
  };

  const totalStoredBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);
  const queueTotalBytes = queue.reduce((acc, q) => acc + q.sizeBytes, 0);
  const queueUploadedBytes = queue.reduce((acc, q) => acc + q.uploadedBytes, 0);
  const queueCompletedCount = queue.filter((q) => q.status === 'completed').length;
  const queuePendingCount = queue.length - queueCompletedCount;
  const overallPct =
    queueTotalBytes > 0
      ? Math.min(100, (queueUploadedBytes / queueTotalBytes) * 100)
      : 0;
  const remainingBytes = Math.max(0, queueTotalBytes - queueUploadedBytes);
  const etaSeconds = speedBps > 0 ? remainingBytes / speedBps : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="LARGE DATASET WORKSPACE INGESTION"
        title={
          lang === 'hi'
            ? 'डेटा अपलोड फ़ोल्डर (बड़ी फ़ाइलें व पूर्ण फ़ोल्डर)'
            : lang === 'sa'
              ? 'दत्तांश-उत्क्षेपण-पुटकम्'
              : 'Data Upload Folder (Multi-File & Full Folder Direct Drop)'
        }
        description="Upload an entire folder or multiple multi-GB files in one go straight into the workspace directory without passing rows through the chat prompt. Preserves folder structure verbatim on disk with resumable 4 MB chunked streaming."
        metaItems={[
          `Target folder: /${folderPath}`,
          'Full folder + Multi-file batch queue · 4 MB resumable chunks',
          'Verbatim storage — zero alteration on disk',
        ]}
      />

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <KpiCard
          label="Workspace Target Folder"
          value={`/${folderPath}`}
          footnote="Subfolder structure preserved verbatim for direct script analysis"
          tone="teal"
        />
        <KpiCard
          label="Files Currently Stored"
          value={String(files.length)}
          footnote={`Total stored: ${formatBytes(totalStoredBytes)}`}
          tone="blue"
        />
        <KpiCard
          label="Available Disk Space"
          value={formatBytes(freeBytes)}
          footnote="Checked live via server statfs"
          tone="default"
        />
      </div>

      {/* Multi-File & Full-Folder Batch Uploader */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5">
        <SectionHeading
          title="1. Upload Full Folder or Multiple Files in One Go"
          subtitle="Choose an entire folder, select multiple files at once, or drag-and-drop folders/files below. Every queued file streams sequentially in 4 MB resumable chunks with up to 12 automatic retries per chunk."
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => void handleDrop(e)}
          className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
            dragActive
              ? 'border-[var(--accent-teal)] bg-sky-50/80'
              : 'border-[var(--border-strong)] bg-[var(--bg-inset)]'
          }`}
        >
          <UploadCloud className="w-9 h-9 mx-auto text-[var(--accent-teal)] mb-2.5" />
          <p className="text-sm font-medium text-[var(--ink-primary)]">
            Drop an entire folder or multiple multi-GB files here
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Supported: .csv, .tsv, .txt, .json, .gz, .nc, .nc4, .zip, .dat,
            .asc, .xlsx, .xls, .parquet · Preserves subfolder paths automatically
          </p>

          {/* Hidden inputs: Multi-File & Full-Folder */}
          <input
            ref={multiFileInputRef}
            type="file"
            multiple
            accept=".csv,.tsv,.txt,.json,.gz,.nc,.nc4,.zip,.dat,.asc,.xlsx,.xls,.parquet"
            className="hidden"
            onChange={(e) => {
              handleFileListSelect(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFileListSelect(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={isRunningBatch}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-teal)] hover:opacity-95 text-white disabled:opacity-50 transition-opacity"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Select Full Folder</span>
            </button>

            <button
              type="button"
              disabled={isRunningBatch}
              onClick={() => multiFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[var(--ink-primary)] disabled:opacity-50 transition-colors"
            >
              <FolderUp className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
              <span>Select Multiple Files</span>
            </button>

            {queuePendingCount > 0 && !isRunningBatch && (
              <button
                type="button"
                onClick={() => void runBatchUpload()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-sky-700 hover:bg-sky-800 text-white transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {queueUploadedBytes > 0
                    ? `Resume Batch (${queuePendingCount} left)`
                    : `Upload All ${queuePendingCount} File${queuePendingCount === 1 ? '' : 's'}`}
                </span>
              </button>
            )}

            {isRunningBatch && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    pauseRequestedRef.current = true;
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-primary)]"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    abortRequestedRef.current = true;
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-red-50 border border-red-200 text-red-700 hover:bg-red-100"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </>
            )}

            {queue.length > 0 && !isRunningBatch && (
              <button
                type="button"
                onClick={() => {
                  setQueue([]);
                  setBatchMessage('');
                  setSkippedNote(null);
                  setRetryNote(null);
                }}
                className="px-3 py-2 rounded-md text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-[var(--border-card)] bg-[var(--bg-surface)]"
              >
                Clear Queue
              </button>
            )}
          </div>

          <label className="mt-3.5 inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={overwrite}
              disabled={isRunningBatch}
              onChange={(e) => setOverwrite(e.target.checked)}
              className="rounded border-[var(--border-strong)]"
            />
            <span>
              Force restart from byte 0 (leave unchecked to auto-resume
              interrupted uploads)
            </span>
          </label>
        </div>

        {skippedNote && (
          <p className="mt-3 text-xs text-[var(--ink-secondary)] font-mono">
            {skippedNote}
          </p>
        )}

        {/* Batch Overall Progress & File Queue */}
        {queue.length > 0 && (
          <div className="mt-4 space-y-3">
            <div className="rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-medium text-[var(--ink-primary)]">
                  {queueCompletedCount === queue.length && !isRunningBatch ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-teal)] shrink-0" />
                  ) : (
                    <FolderUp className="w-4 h-4 text-[var(--accent-teal)] shrink-0" />
                  )}
                  <span>
                    {batchMessage ||
                      `Ready to upload ${queue.length} file(s) (${formatBytes(queueTotalBytes)})`}
                  </span>
                </div>
                <span className="font-mono text-[var(--ink-secondary)] tabular-nums">
                  {queueCompletedCount}/{queue.length} files ·{' '}
                  {formatBytes(queueUploadedBytes)} /{' '}
                  {formatBytes(queueTotalBytes)} ({overallPct.toFixed(1)}%)
                  {isRunningBatch && speedBps > 0
                    ? ` · ${formatBytes(speedBps)}/s · ETA ${formatEta(etaSeconds)}`
                    : ''}
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-teal)] transition-all duration-200"
                  style={{ width: `${overallPct}%` }}
                />
              </div>

              {retryNote && (
                <p className="text-[11px] font-mono text-[var(--accent-amber)]">
                  {retryNote}
                </p>
              )}
            </div>

            {/* Individual Queued Files Table */}
            <div className="max-h-[280px] overflow-y-auto rounded-md border border-[var(--border-card)]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                    <th className="py-2 px-3">Queued File / Folder Path</th>
                    <th className="py-2 px-3 text-right">Size</th>
                    <th className="py-2 px-3 w-44">Progress</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-2 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                  {queue.map((item) => {
                    const pct =
                      item.sizeBytes > 0
                        ? Math.min(100, (item.uploadedBytes / item.sizeBytes) * 100)
                        : 0;
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-2 px-3 font-mono text-[var(--ink-primary)] break-all">
                          {item.relativePath}
                          {item.errorMsg && (
                            <div className="text-[10px] text-[var(--accent-red)] mt-0.5">
                              {item.errorMsg}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[var(--ink-secondary)] whitespace-nowrap">
                          {formatBytes(item.sizeBytes)}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className={`h-full transition-all ${
                                  item.status === 'error'
                                    ? 'bg-[var(--accent-red)]'
                                    : 'bg-[var(--accent-teal)]'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="font-mono text-[10px] text-[var(--ink-muted)] w-9 text-right">
                              {pct.toFixed(0)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono uppercase border ${
                              item.status === 'completed'
                                ? 'bg-sky-100 text-sky-900 border-sky-300 font-semibold'
                                : item.status === 'uploading'
                                  ? 'bg-blue-50 text-blue-800 border-blue-200 font-semibold'
                                  : item.status === 'error'
                                    ? 'bg-red-50 text-red-700 border-red-200 font-semibold'
                                    : item.status === 'paused'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right">
                          {!isRunningBatch && (
                            <button
                              type="button"
                              aria-label={`Remove ${item.relativePath} from queue`}
                              onClick={() =>
                                setQueue((prev) =>
                                  prev.filter((q) => q.id !== item.id),
                                )
                              }
                              className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Folder File Inventory */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5">
        <SectionHeading
          title={`2. Files Stored in /${folderPath}`}
          subtitle="Includes all files and uploaded subfolders on disk. Click Inspect on any text/CSV file (even 22 GB+) to peek at its column headers and first 5 rows in constant memory."
          action={
            <button
              type="button"
              onClick={() => void refreshFiles()}
              disabled={loadingList}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] text-[var(--ink-primary)]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[var(--accent-teal)] ${loadingList ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          }
        />

        {listError && (
          <div className="mb-4 rounded-md bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
            {listError}
          </div>
        )}

        {loadingList && files.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] py-4">
            Listing workspace data folder…
          </p>
        ) : files.length === 0 ? (
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-5 text-center text-xs text-[var(--ink-muted)]">
            <HardDrive className="w-6 h-6 mx-auto mb-2 text-[var(--ink-subtle)]" />
            No dataset files uploaded yet. Select a folder or multiple files
            above to stream them into{' '}
            <span className="font-mono">/{folderPath}</span>.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-[var(--border-card)]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Path in Folder</th>
                  <th className="py-2.5 px-3 text-right">Size</th>
                  <th className="py-2.5 px-3">Modified</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                {files.map((item) => (
                  <tr
                    key={item.name}
                    className="hover:bg-[var(--bg-surface-hover)]"
                  >
                    <td className="py-2.5 px-3 font-mono text-[var(--ink-primary)] font-medium">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent-teal)] shrink-0" />
                        <span className="break-all">{item.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-secondary)] whitespace-nowrap">
                      {formatBytes(item.sizeBytes)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[var(--ink-muted)] whitespace-nowrap">
                      {new Date(item.modifiedAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleInspect(item.name)}
                          disabled={inspectingFile === item.name}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-active)] text-[var(--ink-primary)] text-[11px] font-medium"
                        >
                          <Eye className="w-3 h-3 text-[var(--accent-teal)]" />
                          <span>
                            {inspectingFile === item.name
                              ? 'Reading…'
                              : 'Inspect'}
                          </span>
                        </button>
                        {confirmDeleteName === item.name ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingName === item.name}
                              onClick={() => void handleDelete(item.name)}
                              className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-medium hover:bg-red-700"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteName(null)}
                              className="px-2 py-1 rounded border border-[var(--border-card)] text-[var(--ink-secondary)] text-[11px]"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteName(item.name)}
                            aria-label={`Delete ${item.name}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:border-red-300 hover:text-red-700 text-[var(--ink-muted)] text-[11px]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Constant-memory Head Inspector Panel */}
        {inspectError && (
          <div className="mt-4 rounded-md bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
            {inspectError}
          </div>
        )}

        {inspectResult && (
          <div className="mt-4 rounded-md border border-[var(--border-strong)] bg-[var(--bg-inset)] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                Head Preview: {inspectResult.name} (
                {formatBytes(inspectResult.sizeBytes)})
              </div>
              <button
                type="button"
                onClick={() => setInspectResult(null)}
                className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                Close
              </button>
            </div>
            {inspectResult.header.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {inspectResult.header.map((col, idx) => (
                  <span
                    key={`${col}-${idx}`}
                    className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-card)] font-mono text-[11px] text-[var(--accent-teal)]"
                  >
                    {col}
                  </span>
                ))}
              </div>
            )}
            <pre className="overflow-x-auto rounded bg-[var(--bg-surface)] border border-[var(--border-card)] p-3 text-[11px] font-mono text-[var(--ink-secondary)] leading-relaxed">
              {inspectResult.sampleLines.join('\n')}
            </pre>
          </div>
        )}
      </section>

      <NoticeBox variant="info">
        <strong className="block text-[var(--ink-primary)] mb-1">
          Workflow for Full Folders &amp; Multi-GB Climate Datasets
        </strong>
        Click <strong>Select Full Folder</strong> or{' '}
        <strong>Select Multiple Files</strong> (or drag-and-drop a folder
        directly onto the dropzone), then click <strong>Upload All</strong>.
        Files stream verbatim into{' '}
        <span className="font-mono">/data/gridded_imd/</span> with their
        subfolder structure preserved. When the batch reaches 100%, simply reply{' '}
        <strong>&ldquo;Done&rdquo;</strong> in chat to run analysis directly
        from disk.
      </NoticeBox>
    </div>
  );
}
