import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  Database,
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
import { GoogleDriveFetchPanel } from '../components/GoogleDriveFetchPanel';
import {
  KpiCard,
  NoticeBox,
  PageHeader,
  SectionHeading,
} from '../components/UiPrimitives';
import type { Language } from '../data/translations';
import {
  classifyDataCategory,
  DATA_CATEGORY_LABELS,
  getDesignatedDriveFolder,
  type DataCategory,
  type DesignatedDriveFolder,
} from '../services/googleDriveAuth';

interface FolderFileItem {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  relativePath: string;
}

interface InProgressDiskItem {
  name: string;
  receivedBytes: number;
  totalBytes: number;
  modifiedAt: string;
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

const CHUNK_SIZE_BYTES = 4 * 1024 * 1024;
const GITHUB_MAX_FILE_BYTES = 100 * 1024 * 1024;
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
  '.7z',
  '.tar',
  '.bz2',
  '.xz',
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
]);

const ACCEPT_ALL_ATTR =
  '.csv,.tsv,.txt,.json,.gz,.nc,.nc4,.zip,.7z,.tar,.bz2,.xz,.dat,.asc,.xlsx,.xls,.parquet,.grd,.ctl,.grib,.grib2,.grb,.h5,.hdf,.hdf5,.pdf,.xml,.md,.001,.002,.003,.004,.005,.006,.007,.008,.009,.010';

function hasAllowedExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return false;
  const ext = lower.slice(dot);
  return ALLOWED_EXTS.has(ext) || /^\.\d{3}$/.test(ext);
}

function isHiddenPath(relPath: string): boolean {
  return relPath
    .split('/')
    .some(
      (seg) =>
        seg.startsWith('.') || seg === '__MACOSX' || seg === 'Thumbs.db',
    );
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
  const [sourceMode, setSourceMode] = useState<'drive' | 'local'>('drive');
  const [designatedDriveFolder, setDesignatedDriveFolder] =
    useState<DesignatedDriveFolder | null>(() => getDesignatedDriveFolder());
  const [stagedCategoryFilter, setStagedCategoryFilter] = useState<
    'all' | DataCategory
  >('all');
  const [folderPath, setFolderPath] = useState<string>('data/gridded_imd');
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [files, setFiles] = useState<FolderFileItem[]>([]);
  const [inProgressDisk, setInProgressDisk] = useState<InProgressDiskItem[]>(
    [],
  );
  const [permanentFiles, setPermanentFiles] = useState<FolderFileItem[]>([]);
  const [permanentFilter, setPermanentFilter] = useState<string>('');
  const [showPermanentList, setShowPermanentList] = useState<boolean>(false);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [listError, setListError] = useState<string | null>(null);

  // Batch upload queue state (local fallback)
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [overwrite, setOverwrite] = useState<boolean>(false);
  const [autoStart, setAutoStart] = useState<boolean>(true);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [isRunningBatch, setIsRunningBatch] = useState<boolean>(false);
  const [batchMessage, setBatchMessage] = useState<string>('');
  const [batchErrorBanner, setBatchErrorBanner] = useState<string | null>(null);
  const [skippedNote, setSkippedNote] = useState<string | null>(null);
  const [speedBps, setSpeedBps] = useState<number>(0);
  const [retryNote, setRetryNote] = useState<string | null>(null);
  const [testingUpload, setTestingUpload] = useState<boolean>(false);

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
  const isRunningRef = useRef<boolean>(false);
  const pauseRequestedRef = useRef<boolean>(false);
  const abortRequestedRef = useRef<boolean>(false);

  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, [sourceMode]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  const applyServerSnapshot = useCallback(
    (data: Record<string, unknown>) => {
      if (typeof data.folderPath === 'string') {
        setFolderPath(data.folderPath);
      }
      if (typeof data.freeBytes === 'number') {
        setFreeBytes(data.freeBytes);
      }
      if (Array.isArray(data.files)) {
        setFiles(data.files as FolderFileItem[]);
      }
      if (Array.isArray(data.inProgress)) {
        setInProgressDisk(data.inProgress as InProgressDiskItem[]);
      }
      if (Array.isArray(data.permanentFiles)) {
        setPermanentFiles(data.permanentFiles as FolderFileItem[]);
      }
    },
    [],
  );

  const refreshFiles = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch(`/api/gridded/files?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : 'Unable to list folder.',
        );
      }
      applyServerSnapshot(data);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Unable to fetch folder contents.',
      );
    } finally {
      setLoadingList(false);
    }
  }, [applyServerSnapshot]);

  useEffect(() => {
    void refreshFiles();
  }, [refreshFiles]);

  const updateQueueItem = useCallback(
    (id: string, patch: Partial<UploadQueueItem>): void => {
      setQueue((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  const uploadSingleItem = useCallback(
    async (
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
          cache: 'no-store',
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
              : `Upload init failed (HTTP ${initRes.status})`,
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
              cache: 'no-store',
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
            await refreshFiles();
            return 'aborted';
          }

          if (pauseRequestedRef.current) {
            updateQueueItem(item.id, {
              status: 'paused',
              uploadedBytes: offset,
            });
            await refreshFiles();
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
                cache: 'no-store',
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
                  cache: 'no-store',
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
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ uploadId: currentUploadId }),
        });
        const completeData = await parseJsonSafe(completeRes);
        if (!completeRes.ok || completeData.ok !== true) {
          throw new Error(
            typeof completeData.error === 'string'
              ? completeData.error
              : `Finalize failed (HTTP ${completeRes.status})`,
          );
        }

        applyServerSnapshot(completeData);

        updateQueueItem(item.id, {
          status: 'completed',
          uploadedBytes: item.sizeBytes,
          errorMsg: undefined,
        });
        return 'completed';
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload error';
        setBatchErrorBanner(`${item.relativePath}: ${msg}`);
        updateQueueItem(item.id, {
          status: 'error',
          errorMsg: msg,
        });
        await refreshFiles();
        return 'error';
      }
    },
    [applyServerSnapshot, refreshFiles, updateQueueItem],
  );

  const runBatchUpload = useCallback(
    async (explicitItems?: UploadQueueItem[]) => {
      if (isRunningRef.current) return;
      const source = explicitItems ?? queueRef.current;
      const pending = source.filter((q) => q.status !== 'completed');
      if (pending.length === 0) return;

      isRunningRef.current = true;
      pauseRequestedRef.current = false;
      abortRequestedRef.current = false;
      setIsRunningBatch(true);
      setBatchErrorBanner(null);
      setBatchMessage(`Uploading ${pending.length} file(s) to /${folderPath}…`);

      let completedInRun = 0;
      let failedInRun = 0;

      for (const item of pending) {
        if (pauseRequestedRef.current || abortRequestedRef.current) break;
        setBatchMessage(
          `Streaming ${item.relativePath} (${formatBytes(item.sizeBytes)})…`,
        );
        const outcome = await uploadSingleItem(item, overwrite);
        if (outcome === 'completed') {
          completedInRun += 1;
        } else if (outcome === 'paused') {
          setBatchMessage(
            `Batch paused on ${item.relativePath}. Click Resume Batch anytime to continue.`,
          );
          break;
        } else if (outcome === 'aborted') {
          setBatchMessage('Upload batch cancelled.');
          break;
        } else {
          failedInRun += 1;
        }
      }

      isRunningRef.current = false;
      setIsRunningBatch(false);
      setSpeedBps(0);
      await refreshFiles();

      if (!pauseRequestedRef.current && !abortRequestedRef.current) {
        if (failedInRun === 0 && completedInRun > 0) {
          setBatchMessage(
            `Verified ${completedInRun} file(s) stored verbatim on disk in /${folderPath}.`,
          );
        } else if (failedInRun > 0) {
          setBatchMessage(
            `Saved ${completedInRun} file(s); ${failedInRun} file(s) failed (see error details below).`,
          );
        }
      }
    },
    [folderPath, overwrite, refreshFiles, uploadSingleItem],
  );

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

      let mergedQueue: UploadQueueItem[] = queueRef.current;
      if (accepted.length > 0) {
        const existingIds = new Set(queueRef.current.map((p) => p.id));
        const deduped = accepted.filter((item) => !existingIds.has(item.id));
        mergedQueue = [...queueRef.current, ...deduped];
        queueRef.current = mergedQueue;
        setQueue(mergedQueue);
      }

      if (skipped > 0) {
        setSkippedNote(
          `Queued ${accepted.length} data file(s) into /${folderPath}. Skipped ${skipped} hidden/empty/unsupported item(s).`,
        );
      } else if (accepted.length > 0) {
        setSkippedNote(null);
      }

      if (accepted.length > 0 && autoStart && !isRunningRef.current) {
        void runBatchUpload(mergedQueue);
      }
    },
    [autoStart, folderPath, runBatchUpload],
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

  const handleSelfTestUpload = async () => {
    setTestingUpload(true);
    setBatchErrorBanner(null);
    try {
      const relName = 'connection_test.csv';
      const content = `date,lat,lon,tmax_c,rain_mm\n2025-05-15,22.5,75.5,41.8,0.0\n2026-07-15,22.5,75.5,31.2,24.6\n`;
      const testFile = new File([content], relName, { type: 'text/csv' });
      const testItem: UploadQueueItem = {
        id: `selftest::${Date.now()}`,
        file: testFile,
        relativePath: relName,
        sizeBytes: testFile.size,
        uploadedBytes: 0,
        status: 'queued',
      };
      const outcome = await uploadSingleItem(testItem, true);
      if (outcome === 'completed') {
        setBatchMessage(
          `Connection test passed: ${relName} verified on disk in /${folderPath}.`,
        );
      }
    } finally {
      setTestingUpload(false);
    }
  };

  const handleInspect = async (filename: string) => {
    setInspectingFile(filename);
    setInspectError(null);
    setInspectResult(null);
    try {
      const res = await fetch('/api/gridded/inspect', {
        method: 'POST',
        cache: 'no-store',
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
          cache: 'no-store',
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
  const totalPermanentBytes = permanentFiles.reduce(
    (acc, f) => acc + f.sizeBytes,
    0,
  );
  const totalInProgressBytes = inProgressDisk.reduce(
    (acc, p) => acc + p.receivedBytes,
    0,
  );
  const queueTotalBytes = queue.reduce((acc, q) => acc + q.sizeBytes, 0);
  const queueUploadedBytes = queue.reduce((acc, q) => acc + q.uploadedBytes, 0);
  const queueCompletedCount = queue.filter(
    (q) => q.status === 'completed',
  ).length;
  const queuePendingCount = queue.length - queueCompletedCount;
  const overallPct =
    queueTotalBytes > 0
      ? Math.min(100, (queueUploadedBytes / queueTotalBytes) * 100)
      : 0;
  const remainingBytes = Math.max(0, queueTotalBytes - queueUploadedBytes);
  const etaSeconds = speedBps > 0 ? remainingBytes / speedBps : 0;

  const filteredPermanent = permanentFilter.trim()
    ? permanentFiles.filter((f) =>
        f.name.toLowerCase().includes(permanentFilter.trim().toLowerCase()),
      )
    : permanentFiles;

  const stagedCategoryCounts: Record<'all' | DataCategory, number> = {
    all: files.length,
    imd_tmax: 0,
    gridded_rain: 0,
    climate_index: 0,
    traditional_knowledge: 0,
    general: 0,
  };
  for (const f of files) {
    stagedCategoryCounts[classifyDataCategory(f.name)] += 1;
  }

  const filteredStagedFiles =
    stagedCategoryFilter === 'all'
      ? files
      : files.filter(
          (f) => classifyDataCategory(f.name) === stagedCategoryFilter,
        );
  const queueOverLimitCount = queue.filter(
    (q) => q.sizeBytes > GITHUB_MAX_FILE_BYTES,
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="UNIFIED DESIGNATED DATA FOLDER HUB"
        title={
          lang === 'hi'
            ? 'एकीकृत डेटा फ़ोल्डर हब (Google Drive व लोकल)'
            : lang === 'sa'
              ? 'एकीकृत-दत्तांश-कोशः'
              : 'Designated Data Folder Hub (All Datasets in One Place)'
        }
        description="Designate one master Google Drive folder (and unified /data/gridded_imd workspace directory) from which every kind of data—IMD Tmax .csv, gridded rainfall parts, climate indices, station series, and traditional knowledge tables—is auto-categorized, previewed, and synced in one click."
        metaItems={[
          `Workspace hub: /${folderPath}`,
          designatedDriveFolder
            ? `Designated Drive folder: ${designatedDriveFolder.name}`
            : 'Designated Drive folder: Not linked yet',
          `Permanent GitHub archive: ${permanentFiles.length} datasets (${formatBytes(totalPermanentBytes)})`,
        ]}
      />

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="Designated Drive Folder"
          value={designatedDriveFolder ? designatedDriveFolder.name : 'Not Set'}
          footnote={
            designatedDriveFolder
              ? 'Auto-opens after Google sign-in'
              : 'Link 1 Drive folder below'
          }
          tone="teal"
        />
        <KpiCard
          label="Active Hub Files Ready"
          value={String(files.length)}
          footnote={`/${folderPath} (${formatBytes(totalStoredBytes)})`}
          tone="blue"
        />
        <KpiCard
          label="Permanent App & GitHub"
          value={String(permanentFiles.length)}
          footnote={`/public/assets/aistudio (${formatBytes(totalPermanentBytes)})`}
          tone="default"
        />
        <KpiCard
          label="Available Disk Space"
          value={formatBytes(freeBytes)}
          footnote={
            inProgressDisk.length > 0
              ? `In-progress partials: ${inProgressDisk.length} (${formatBytes(totalInProgressBytes)})`
              : `Read API: /api/gridded/read?path=...`
          }
          tone="default"
        />
      </div>

      {/* Section 1: Single Unified Data Hub (Designated Google Drive Folder or Computer Drop) */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-4 border-b border-[var(--border-subtle)]">
          <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] p-1">
            <button
              type="button"
              onClick={() => setSourceMode('drive')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold transition-colors ${
                sourceMode === 'drive'
                  ? 'bg-[var(--accent-teal)] text-white'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <CloudDownload className="w-3.5 h-3.5" />
              <span>Designated Google Drive Folder</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('local')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold transition-colors ${
                sourceMode === 'local'
                  ? 'bg-[var(--accent-teal)] text-white'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload from Computer</span>
            </button>
          </div>
          <span className="text-[11px] font-mono text-[var(--ink-muted)]">
            Unified target: /{folderPath} (subfolders preserved verbatim)
          </span>
        </div>

        <SectionHeading
          title={
            sourceMode === 'drive'
              ? `1. Sync Every Dataset from One Designated Google Drive Folder → /${folderPath}`
              : `1. Direct Drop Any Folder or Data Files into /${folderPath}`
          }
          subtitle={
            sourceMode === 'drive'
              ? 'Put all your IMD Tmax (.csv), gridded rainfall parts, NOAA indices, or traditional knowledge files (in any subfolder structure) inside one Google Drive folder. Every file is auto-detected by type and synced straight into the unified hub.'
              : 'Drop any data files or an entire local folder here. Subfolder structure is preserved verbatim inside /data/gridded_imd and automatically tagged by data category.'
          }
        />

        {sourceMode === 'drive' ? (
          <GoogleDriveFetchPanel
            stagedFiles={files}
            onServerSnapshot={applyServerSnapshot}
            onRefreshDisk={refreshFiles}
            onDesignatedFolderChange={setDesignatedDriveFolder}
          />
        ) : (
          <>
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
                Drop any data files or your full master data folder here
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                All formats supported in one folder: .csv, .tsv, .txt, .json,
                .gz, .zip, .7z, .nc/.nc4, .parquet, .grd, .grib/.grib2, .h5,
                .xlsx, .pdf, .001+ split parts
              </p>

              <input
                ref={multiFileInputRef}
                type="file"
                multiple
                accept={ACCEPT_ALL_ATTR}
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
                  <span>Select Master Data Folder</span>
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
                        ? `Resume / Retry (${queuePendingCount} left)`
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
                      queueRef.current = [];
                      setQueue([]);
                      setBatchMessage('');
                      setBatchErrorBanner(null);
                      setSkippedNote(null);
                      setRetryNote(null);
                    }}
                    className="px-3 py-2 rounded-md text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-[var(--border-card)] bg-[var(--bg-surface)]"
                  >
                    Clear Queue
                  </button>
                )}
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-5 text-xs text-[var(--ink-secondary)]">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoStart}
                    disabled={isRunningBatch}
                    onChange={(e) => setAutoStart(e.target.checked)}
                    className="rounded border-[var(--border-strong)]"
                  />
                  <span>
                    Auto-start upload immediately when files/folder are picked
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={overwrite}
                    disabled={isRunningBatch}
                    onChange={(e) => setOverwrite(e.target.checked)}
                    className="rounded border-[var(--border-strong)]"
                  />
                  <span>Force restart from byte 0</span>
                </label>
              </div>
            </div>

            {batchErrorBanner && (
              <div className="mt-3 rounded-md bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800 font-mono">
                Upload error: {batchErrorBanner}
              </div>
            )}

            {skippedNote && (
              <p className="mt-3 text-xs text-[var(--ink-secondary)] font-mono">
                {skippedNote}
              </p>
            )}

            {batchMessage && queue.length === 0 && (
              <div className="mt-3 rounded-md border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
                {batchMessage}
              </div>
            )}

            {queueOverLimitCount > 0 && (
              <div className="mt-3 rounded-md bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <strong>
                    {queueOverLimitCount} queued file
                    {queueOverLimitCount === 1 ? '' : 's'} exceed 100 MB
                  </strong>{' '}
                  (GitHub&rsquo;s per-file limit). They can still upload here
                  for live session analysis, or split into ≤ 95 MB parts for
                  GitHub storage.
                </span>
              </div>
            )}

            {queue.length > 0 && (
              <div className="mt-4 space-y-3">
                <div className="rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-medium text-[var(--ink-primary)]">
                      {queueCompletedCount === queue.length &&
                      !isRunningBatch ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--accent-teal)] shrink-0" />
                      ) : (
                        <FolderUp className="w-4 h-4 text-[var(--accent-teal)] shrink-0" />
                      )}
                      <span>
                        {batchMessage ||
                          `Queued ${queue.length} file(s) (${formatBytes(queueTotalBytes)}).`}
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

                <div className="max-h-[280px] overflow-y-auto rounded-md border border-[var(--border-card)]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                        <th className="py-2 px-3">Queued File / Path</th>
                        <th className="py-2 px-3 text-right">Size / GitHub</th>
                        <th className="py-2 px-3 w-44">Progress</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-2 text-right" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                      {queue.map((item) => {
                        const pct =
                          item.sizeBytes > 0
                            ? Math.min(
                                100,
                                (item.uploadedBytes / item.sizeBytes) * 100,
                              )
                            : 0;
                        const overGithub =
                          item.sizeBytes > GITHUB_MAX_FILE_BYTES;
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
                              <div>{formatBytes(item.sizeBytes)}</div>
                              <div
                                className={`text-[10px] ${
                                  overGithub
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-sky-700'
                                }`}
                              >
                                {overGithub ? '> 100 MB' : '≤ 100 MB OK'}
                              </div>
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
          </>
        )}
      </section>

      {/* Section 2: Active Unified Hub Directory (/data/gridded_imd) */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5">
        <SectionHeading
          title={`2. Active Data Hub Directory (/${folderPath})`}
          subtitle="Every dataset synced from your designated Google Drive folder or uploaded locally is stored here with its subfolders intact, auto-categorized by type, and directly readable at /api/gridded/read?path=<file>."
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSelfTestUpload()}
                disabled={testingUpload || isRunningBatch}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] text-[var(--ink-primary)] disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>
                  {testingUpload ? 'Testing…' : 'Test Hub Write'}
                </span>
              </button>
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
            </div>
          }
        />

        {listError && (
          <div className="mb-4 rounded-md bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
            {listError}
          </div>
        )}

        {inProgressDisk.length > 0 && (
          <div className="mb-4 rounded-md border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-amber-900">
              In-Progress / Resumable Partial Files on Disk (
              {inProgressDisk.length})
            </div>
            <div className="space-y-1.5">
              {inProgressDisk.map((part) => {
                const pct =
                  part.totalBytes > 0
                    ? Math.min(100, (part.receivedBytes / part.totalBytes) * 100)
                    : 0;
                return (
                  <div
                    key={part.name}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-amber-950"
                  >
                    <span className="break-all">{part.name}</span>
                    <span>
                      {formatBytes(part.receivedBytes)} /{' '}
                      {formatBytes(part.totalBytes)} ({pct.toFixed(1)}%) —
                      re-select file to resume
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Auto-Detected Data Category Filter Strip */}
        {files.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all' as const, label: 'All Data' },
                {
                  id: 'imd_tmax' as const,
                  label: DATA_CATEGORY_LABELS.imd_tmax,
                },
                {
                  id: 'gridded_rain' as const,
                  label: DATA_CATEGORY_LABELS.gridded_rain,
                },
                {
                  id: 'climate_index' as const,
                  label: DATA_CATEGORY_LABELS.climate_index,
                },
                {
                  id: 'traditional_knowledge' as const,
                  label: DATA_CATEGORY_LABELS.traditional_knowledge,
                },
                {
                  id: 'general' as const,
                  label: DATA_CATEGORY_LABELS.general,
                },
              ] as const
            ).map((tab) => {
              const count = stagedCategoryCounts[tab.id];
              if (tab.id !== 'all' && count === 0) return null;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStagedCategoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                    stagedCategoryFilter === tab.id
                      ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)] font-semibold'
                      : 'bg-[var(--bg-inset)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>
        )}

        {loadingList && files.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] py-4">
            Listing active data hub directory…
          </p>
        ) : filteredStagedFiles.length === 0 ? (
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-5 text-center text-xs text-[var(--ink-muted)]">
            <HardDrive className="w-6 h-6 mx-auto mb-2 text-[var(--ink-subtle)]" />
            {files.length === 0 ? (
              <>
                No files synced into{' '}
                <span className="font-mono">/{folderPath}</span> in this live
                session yet. Sign in to your designated Google Drive folder
                above and click <strong>Sync</strong> to pull all datasets in
                one click.
              </>
            ) : (
              <>No synced files match this data category filter.</>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-[var(--border-card)]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Path in Hub</th>
                  <th className="py-2.5 px-3">Data Type</th>
                  <th className="py-2.5 px-3 text-right">Size / GitHub</th>
                  <th className="py-2.5 px-3">Modified</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                {filteredStagedFiles.map((item) => {
                  const overGithub = item.sizeBytes > GITHUB_MAX_FILE_BYTES;
                  const category = classifyDataCategory(item.name);
                  return (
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
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-inset)] border border-[var(--border-card)] text-[var(--ink-secondary)]">
                          {DATA_CATEGORY_LABELS[category]}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--ink-secondary)] whitespace-nowrap">
                        <div>{formatBytes(item.sizeBytes)}</div>
                        <div
                          className={`text-[10px] ${
                            overGithub
                              ? 'text-amber-700 font-semibold'
                              : 'text-sky-700'
                          }`}
                        >
                          {overGithub ? '> 100 MB' : '≤ 100 MB OK'}
                        </div>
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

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

      {/* Section 3: Permanent Integrated Datasets (App & GitHub Archive) */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5">
        <SectionHeading
          title={`3. Permanently Stored App & GitHub Datasets (${permanentFiles.length} files · ${formatBytes(totalPermanentBytes)})`}
          subtitle="All CSV and JSON datasets permanently committed inside /public/assets/aistudio (survive container restarts and push directly to GitHub)."
          action={
            <button
              type="button"
              onClick={() => setShowPermanentList((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] text-[var(--ink-primary)]"
            >
              <Database className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
              <span>
                {showPermanentList ? 'Hide File List' : 'View All Stored Files'}
              </span>
            </button>
          }
        />

        {showPermanentList && (
          <div className="space-y-3">
            <input
              type="text"
              value={permanentFilter}
              onChange={(e) => setPermanentFilter(e.target.value)}
              placeholder="Filter permanent datasets (e.g., gridded, climate, nino34, dmi, imd)…"
              className="w-full sm:w-96 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
            />
            <div className="max-h-[300px] overflow-y-auto rounded-md border border-[var(--border-card)]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                    <th className="py-2 px-3">
                      Dataset File (/public/assets/aistudio)
                    </th>
                    <th className="py-2 px-3 text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                  {filteredPermanent.map((item) => (
                    <tr
                      key={item.name}
                      className="hover:bg-[var(--bg-surface-hover)]"
                    >
                      <td className="py-2 px-3 font-mono text-[var(--ink-primary)] break-all">
                        {item.name}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-[var(--ink-secondary)] whitespace-nowrap">
                        {formatBytes(item.sizeBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <NoticeBox variant="info">
        <strong className="block text-[var(--ink-primary)] mb-1">
          One Designated Folder Workflow Across Restarts
        </strong>
        Keep all your datasets—IMD Tmax `.csv`, gridded rainfall parts, NOAA
        climate indices, and traditional knowledge tables—inside your single
        designated Google Drive folder. Whenever a preview session restarts,
        click <strong>Sign in with Google</strong> and{' '}
        <strong>Sync Unstaged Files</strong> to repopulate{' '}
        <span className="font-mono">/{folderPath}</span> immediately, or reply{' '}
        <strong>&ldquo;Done&rdquo;</strong> in chat to commit selected datasets
        permanently into <span className="font-mono">/public/assets/aistudio</span>{' '}
        for GitHub sync.
      </NoticeBox>
    </div>
  );
}
