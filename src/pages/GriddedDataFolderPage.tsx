import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FolderOpen,
  HardDrive,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  KpiCard,
  NoticeBox,
  PageHeader,
  SectionHeading,
} from '../components/UiPrimitives';
import type { Language } from '../data/translations';

interface GriddedFileEntry {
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

interface LocalPreview {
  headers: string[];
  delimiter: string;
  sampleLines: string[];
}

interface ColumnMapping {
  dateIdx: number;
  yearIdx: number;
  monthIdx: number;
  dayIdx: number;
  latIdx: number;
  lonIdx: number;
  rainIdx: number;
}

type UploadMode = 'local_aggregate' | 'raw_chunked';

const CHUNK_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB chunks (safe under 32 MB Cloud Run limit)

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const val = bytes / Math.pow(1024, idx);
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  if (sec < 60) return `${Math.ceil(sec)}s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.ceil(sec % 60);
  if (mins < 60) return `${mins}m ${rem}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

/**
 * Safely parses JSON from fetch responses so proxy HTML pages (502/503/session recycle)
 * produce a clean diagnostic instead of "Unexpected token '<'".
 */
async function parseJsonSafe(
  res: Response,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown>; isHtml: boolean }> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  const trimmed = text.trim();
  const isHtml =
    ct.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.startsWith('<html');

  if (isHtml) {
    return {
      ok: false,
      status: res.status,
      data: {
        error: `Preview server restarted or proxy timed out (HTTP ${res.status}).`,
      },
      isHtml: true,
    };
  }
  try {
    const parsed = trimmed ? (JSON.parse(trimmed) as Record<string, unknown>) : {};
    return { ok: res.ok, status: res.status, data: parsed, isHtml: false };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: { error: `Unexpected server response (HTTP ${res.status}).` },
      isHtml: false,
    };
  }
}

function detectColumns(headers: string[]): ColumnMapping {
  const norm = headers.map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
  const findCol = (patterns: RegExp[]) =>
    norm.findIndex((h) => patterns.some((p) => p.test(h)));

  return {
    dateIdx: findCol([
      /^date$/,
      /^time$/,
      /^datetime$/,
      /^timestamp$/,
      /^obs_date$/,
      /date/,
    ]),
    yearIdx: findCol([/^year$/, /^yr$/]),
    monthIdx: findCol([/^month$/, /^mon$/, /^mo$/]),
    dayIdx: findCol([/^day$/, /^dy$/]),
    latIdx: findCol([/^lat$/, /^latitude$/, /^y$/]),
    lonIdx: findCol([/^lon$/, /^long$/, /^longitude$/, /^x$/]),
    rainIdx: findCol([
      /^rain$/,
      /^rainfall$/,
      /^rf$/,
      /^precip$/,
      /^precipitation$/,
      /^rain_mm$/,
      /^rainfall_mm$/,
      /^value$/,
      /^val$/,
      /^pr$/,
    ]),
  };
}

/** Fast zero-regex date parser for hot loop over 100M+ rows */
function parseDateFast(
  parts: string[],
  cols: ColumnMapping,
): { year: number; month: number; day: number; dateKey: string } | null {
  if (cols.yearIdx >= 0) {
    const year = Number(parts[cols.yearIdx]);
    if (year >= 1800 && year <= 2100) {
      const month = cols.monthIdx >= 0 ? Number(parts[cols.monthIdx]) : 0;
      const day = cols.dayIdx >= 0 ? Number(parts[cols.dayIdx]) : 0;
      const m = month >= 1 && month <= 12 ? month : 0;
      const d = day >= 1 && day <= 31 ? day : 0;
      const dateKey =
        m > 0 && d > 0
          ? `${year}-${m < 10 ? '0' : ''}${m}-${d < 10 ? '0' : ''}${d}`
          : `${year}`;
      return { year, month: m, day: d, dateKey };
    }
  }

  if (cols.dateIdx >= 0) {
    let raw = parts[cols.dateIdx];
    if (!raw) return null;
    if (raw.charCodeAt(0) === 34) raw = raw.slice(1, raw.length - 1);
    const len = raw.length;
    if (len >= 10) {
      const c4 = raw.charCodeAt(4);
      // YYYY-MM-DD or YYYY/MM/DD
      if (c4 === 45 || c4 === 47) {
        const y = Number(raw.slice(0, 4));
        const m = Number(raw.slice(5, 7));
        const d = Number(raw.slice(8, 10));
        if (y >= 1800 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          return {
            year: y,
            month: m,
            day: d,
            dateKey: `${y}-${m < 10 ? '0' : ''}${m}-${d < 10 ? '0' : ''}${d}`,
          };
        }
      }
      const c2 = raw.charCodeAt(2);
      // DD-MM-YYYY or DD/MM/YYYY
      if (c2 === 45 || c2 === 47) {
        const d = Number(raw.slice(0, 2));
        const m = Number(raw.slice(3, 5));
        const y = Number(raw.slice(6, 10));
        if (y >= 1800 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          return {
            year: y,
            month: m,
            day: d,
            dateKey: `${y}-${m < 10 ? '0' : ''}${m}-${d < 10 ? '0' : ''}${d}`,
          };
        }
      }
    }
    // Fallback for variable-width dates like 1901-6-1 or 1/6/1901 or 19010601
    if (len === 8) {
      const y = Number(raw.slice(0, 4));
      const m = Number(raw.slice(4, 6));
      const d = Number(raw.slice(6, 8));
      if (y >= 1800 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return {
          year: y,
          month: m,
          day: d,
          dateKey: `${y}-${m < 10 ? '0' : ''}${m}-${d < 10 ? '0' : ''}${d}`,
        };
      }
    }
    const sep = raw.includes('-') ? '-' : raw.includes('/') ? '/' : '';
    if (sep) {
      const segs = raw.split(sep);
      if (segs.length >= 3) {
        const a = Number(segs[0]);
        const b = Number(segs[1]);
        const c = Number(segs[2].slice(0, 4));
        if (a >= 1800 && a <= 2100 && b >= 1 && b <= 12) {
          const d = Math.min(31, Math.max(1, Number(segs[2].slice(0, 2)) || 1));
          return {
            year: a,
            month: b,
            day: d,
            dateKey: `${a}-${b < 10 ? '0' : ''}${b}-${d < 10 ? '0' : ''}${d}`,
          };
        }
        if (c >= 1800 && c <= 2100 && b >= 1 && b <= 12) {
          const d = Math.min(31, Math.max(1, a || 1));
          return {
            year: c,
            month: b,
            day: d,
            dateKey: `${c}-${b < 10 ? '0' : ''}${b}-${d < 10 ? '0' : ''}${d}`,
          };
        }
      }
    }
  }
  return null;
}

/** Standard IMD homogeneous region lookup from lat/lon */
function classifyImdRegion(lat: number, lon: number): string {
  if (lat < 17.5) return 'South Peninsula';
  if (lon >= 85.0 && lat >= 21.0) return 'East & Northeast India';
  if (lat >= 25.0 && lon < 81.5) return 'Northwest India';
  if (lat >= 17.5 && lat < 25.0 && lon < 85.0) return 'Central India';
  return 'Other India';
}

export function GriddedDataFolderPage({ lang }: { lang: Language }) {
  const [mode, setMode] = useState<UploadMode>('local_aggregate');
  const [files, setFiles] = useState<GriddedFileEntry[]>([]);
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<LocalPreview | null>(null);
  const [colMapping, setColMapping] = useState<ColumnMapping | null>(null);
  const [inspectData, setInspectData] = useState<InspectResult | null>(null);
  const [inspectingName, setInspectingName] = useState<string | null>(null);

  // Active transfer / streaming state
  const [status, setStatus] = useState<
    'idle' | 'running' | 'paused' | 'completed' | 'error'
  >('idle');
  const [bytesProcessed, setBytesProcessed] = useState<number>(0);
  const [totalBytes, setTotalBytes] = useState<number>(0);
  const [speedBps, setSpeedBps] = useState<number>(0);
  const [rowsScanned, setRowsScanned] = useState<number>(0);
  const [detailLine, setDetailLine] = useState<string>('');

  const pauseRef = useRef<boolean>(false);
  const cancelRef = useRef<boolean>(false);
  const activeUploadIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshFolder = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch('/api/gridded/files', {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) {
        throw new Error(
          String(parsed.data.error || `Folder listing failed (HTTP ${res.status})`),
        );
      }
      setFiles(
        Array.isArray(parsed.data.files)
          ? (parsed.data.files as GriddedFileEntry[])
          : [],
      );
      setFreeBytes(
        typeof parsed.data.freeBytes === 'number'
          ? parsed.data.freeBytes
          : null,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not reach gridded folder backend.',
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    refreshFolder();
  }, [refreshFolder]);

  /** Instant 16 KB local preview when user selects their 22 GB CSV */
  const handleSelectFile = async (f: File | null) => {
    setSelectedFile(f);
    setStatus('idle');
    setBytesProcessed(0);
    setTotalBytes(f?.size ?? 0);
    setErrorMsg(null);
    setSuccessMsg(null);
    setLocalPreview(null);
    setColMapping(null);

    if (!f) return;
    try {
      const headBuf = await f.slice(0, 16384).arrayBuffer();
      const text = new TextDecoder('utf-8').decode(headBuf);
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      const firstLine = lines[0] ?? '';
      const delimiter =
        firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
      const headers = firstLine
        ? firstLine.split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ''))
        : [];
      setLocalPreview({
        headers,
        delimiter,
        sampleLines: lines.slice(0, 5),
      });
      setColMapping(detectColumns(headers));
    } catch {
      // ignore preview error for binary/gz files
    }
  };

  const handleInspect = async (filename: string) => {
    setInspectingName(filename);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/gridded/inspect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ filename }),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) {
        throw new Error(String(parsed.data.error || 'Inspect failed'));
      }
      setInspectData(parsed.data as unknown as InspectResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Inspect failed');
    } finally {
      setInspectingName(null);
    }
  };

  const handleDelete = async (filename: string) => {
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/gridded/files/${encodeURIComponent(filename)}`,
        {
          method: 'DELETE',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        },
      );
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) {
        throw new Error(String(parsed.data.error || 'Delete failed'));
      }
      if (inspectData?.name === filename) setInspectData(null);
      await refreshFolder();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  /** Mode 2: Direct Resumable 8 MB Chunked Upload with session recovery */
  const startRawChunkedUpload = async (file: File) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setStatus('running');
    setTotalBytes(file.size);
    setRowsScanned(0);
    pauseRef.current = false;
    cancelRef.current = false;

    const initSession = async (): Promise<{
      uploadId: string;
      receivedBytes: number;
      resumed: boolean;
    }> => {
      const initRes = await fetch('/api/gridded/upload-init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          filename: file.name,
          totalBytes: file.size,
          overwrite: false,
        }),
      });
      const parsed = await parseJsonSafe(initRes);
      if (!parsed.ok) {
        throw new Error(
          String(parsed.data.error || 'Failed to initialize upload'),
        );
      }
      return {
        uploadId: String(parsed.data.uploadId),
        receivedBytes: Number(parsed.data.receivedBytes || 0),
        resumed: Boolean(parsed.data.resumed),
      };
    };

    try {
      let { uploadId, receivedBytes: offset, resumed } = await initSession();
      activeUploadIdRef.current = uploadId;
      setBytesProcessed(offset);
      setDetailLine(
        resumed && offset > 0
          ? `Resuming from ${formatBytes(offset)}…`
          : 'Streaming 8 MB chunks to data/gridded_imd/…',
      );

      const startedAt = performance.now();
      const startOffset = offset;

      while (offset < file.size) {
        if (cancelRef.current) {
          await fetch('/api/gridded/upload-abort', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({ uploadId }),
          });
          activeUploadIdRef.current = null;
          setStatus('idle');
          setDetailLine('Upload canceled and partial file cleaned up.');
          return;
        }

        if (pauseRef.current) {
          setStatus('paused');
          setDetailLine(
            `Paused at ${formatBytes(offset)} / ${formatBytes(file.size)}. Click Resume to continue.`,
          );
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        if (status === 'paused') setStatus('running');

        const end = Math.min(offset + CHUNK_SIZE_BYTES, file.size);
        const buf = await file.slice(offset, end).arrayBuffer();

        let uploaded = false;
        let lastErr = '';
        for (let attempt = 1; attempt <= 6; attempt++) {
          try {
            const chunkRes = await fetch('/api/gridded/upload-chunk', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Upload-Id': uploadId,
                'X-Chunk-Offset': String(offset),
                'X-Requested-With': 'XMLHttpRequest',
              },
              body: buf,
            });
            const parsed = await parseJsonSafe(chunkRes);

            // If container restarted (404 session missing or HTML gateway error), try re-initializing
            if (chunkRes.status === 404 || parsed.isHtml) {
              await new Promise((r) => setTimeout(r, 1500 * attempt));
              try {
                const reInit = await initSession();
                uploadId = reInit.uploadId;
                activeUploadIdRef.current = uploadId;
                offset = reInit.receivedBytes;
                setBytesProcessed(offset);
                uploaded = true;
                break;
              } catch (reErr) {
                lastErr =
                  reErr instanceof Error
                    ? reErr.message
                    : String(parsed.data.error);
                continue;
              }
            }

            if (
              chunkRes.status === 409 &&
              typeof parsed.data.expectedOffset === 'number'
            ) {
              offset = parsed.data.expectedOffset;
              uploaded = true;
              break;
            }
            if (!parsed.ok) {
              throw new Error(
                String(parsed.data.error || `HTTP ${chunkRes.status}`),
              );
            }
            offset = Number(parsed.data.receivedBytes);
            uploaded = true;
            break;
          } catch (e) {
            lastErr = e instanceof Error ? e.message : 'Network error';
            await new Promise((r) => setTimeout(r, 1000 * attempt));
          }
        }

        if (!uploaded) {
          throw new Error(
            `Upload interrupted at ${formatBytes(offset)} (${lastErr}). Tip: For 22 GB files, switch to "Fast Local Browser Stream" above—it finishes in ~2 minutes without hitting Cloud Run's 60-min timeout.`,
          );
        }

        setBytesProcessed(offset);
        const elapsedSec = Math.max(0.1, (performance.now() - startedAt) / 1000);
        const bps = Math.max(0, (offset - startOffset) / elapsedSec);
        setSpeedBps(bps);
        const eta = bps > 0 ? (file.size - offset) / bps : 0;
        setDetailLine(
          `Uploaded ${formatBytes(offset)} / ${formatBytes(file.size)} · ${formatBytes(bps)}/s · ETA ${formatDuration(eta)}`,
        );
      }

      const doneRes = await fetch('/api/gridded/upload-complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ uploadId }),
      });
      const doneParsed = await parseJsonSafe(doneRes);
      if (!doneParsed.ok) {
        throw new Error(
          String(doneParsed.data.error || 'Failed to finalize upload'),
        );
      }

      activeUploadIdRef.current = null;
      setStatus('completed');
      setSuccessMsg(
        `Saved ${String(doneParsed.data.relativePath)} (${formatBytes(Number(doneParsed.data.sizeBytes))}). Tell me in chat to analyze it.`,
      );
      setDetailLine('Upload completed.');
      await refreshFolder();
    } catch (err) {
      setStatus('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Chunked upload encountered an error.',
      );
    }
  };

  /**
   * Mode 1 (Recommended for 22 GB): Fast Local Browser Streaming Scientific Extractor
   * Produces 4 compact science-ready files directly into data/gridded_imd/:
   *   1. <stem>_all_india_daily.csv (full daily All-India spatial-mean series)
   *   2. <stem>_regional_annual.csv (All India + IMD homogeneous regions annual/monthly)
   *   3. <stem>_grid_climatology.csv (0.25° lat/lon grid cell climatology)
   *   4. <stem>_audit.json (exact metadata, column detection, lat/lon bounds)
   */
  const startLocalStreamingAggregation = async (file: File) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setStatus('running');
    setTotalBytes(file.size);
    setBytesProcessed(0);
    setRowsScanned(0);
    pauseRef.current = false;
    cancelRef.current = false;

    const decoder = new TextDecoder('utf-8');
    let offset = 0;
    let leftover = '';
    let headers: string[] = [];
    let delimiter = localPreview?.delimiter || ',';
    let cols: ColumnMapping | null = colMapping ? { ...colMapping } : null;
    let rowCount = 0;
    let validRainRows = 0;
    let latMin = Infinity;
    let latMax = -Infinity;
    let lonMin = Infinity;
    let lonMax = -Infinity;

    // 1. Daily All-India spatial-mean map (key: YYYY-MM-DD -> ~45,000 entries max = tiny RAM!)
    const dailyStats = new Map<
      string,
      {
        year: number;
        month: number;
        day: number;
        sum: number;
        count: number;
        maxVal: number;
        rainy: number;
        heavy: number;
      }
    >();

    // 2. Regional + All-India annual/monthly map (key: `${region}|${year}`)
    const regionalYearly = new Map<
      string,
      {
        region: string;
        year: number;
        annSum: number;
        annCount: number;
        jjasSum: number;
        jjasCount: number;
        monthSums: number[];
        monthCounts: number[];
        rainyObs: number;
        heavyObs: number;
      }
    >();

    // 3. Grid-cell climatology map (key: `lat,lon` -> ~5,000 cells max for 0.25° India = tiny RAM!)
    const gridStats = new Map<
      string,
      {
        lat: number;
        lon: number;
        annSum: number;
        annCount: number;
        jjasSum: number;
        jjasCount: number;
        rainyDays: number;
        heavyDays: number;
        maxDay: number;
      }
    >();

    const recordRegYear = (
      region: string,
      year: number,
      month: number,
      rainVal: number,
    ) => {
      const k = `${region}|${year}`;
      let r = regionalYearly.get(k);
      if (!r) {
        r = {
          region,
          year,
          annSum: 0,
          annCount: 0,
          jjasSum: 0,
          jjasCount: 0,
          monthSums: new Array(12).fill(0),
          monthCounts: new Array(12).fill(0),
          rainyObs: 0,
          heavyObs: 0,
        };
        regionalYearly.set(k, r);
      }
      r.annSum += rainVal;
      r.annCount += 1;
      if (month >= 1 && month <= 12) {
        r.monthSums[month - 1] += rainVal;
        r.monthCounts[month - 1] += 1;
        if (month >= 6 && month <= 9) {
          r.jjasSum += rainVal;
          r.jjasCount += 1;
        }
      }
      if (rainVal >= 2.5) r.rainyObs += 1;
      if (rainVal >= 64.5) r.heavyObs += 1;
    };

    const startedAt = performance.now();
    const sampleRows: string[] = [];

    try {
      while (offset < file.size) {
        if (cancelRef.current) {
          setStatus('idle');
          setDetailLine('Local stream scan canceled.');
          return;
        }
        while (pauseRef.current && !cancelRef.current) {
          setStatus('paused');
          await new Promise((r) => setTimeout(r, 200));
        }
        if (cancelRef.current) {
          setStatus('idle');
          return;
        }
        setStatus('running');

        const end = Math.min(offset + CHUNK_SIZE_BYTES, file.size);
        const sliceBuf = await file.slice(offset, end).arrayBuffer();
        const isLast = end >= file.size;
        const text = leftover + decoder.decode(sliceBuf, { stream: !isLast });

        let lineStart = 0;
        const textLen = text.length;

        while (lineStart < textLen) {
          let nlIdx = text.indexOf('\n', lineStart);
          if (nlIdx === -1) {
            if (!isLast) {
              leftover = text.slice(lineStart);
              break;
            }
            nlIdx = textLen;
            leftover = '';
          }

          let lineEnd = nlIdx;
          if (lineEnd > lineStart && text.charCodeAt(lineEnd - 1) === 13) {
            lineEnd -= 1;
          }
          const line = text.slice(lineStart, lineEnd);
          lineStart = nlIdx + 1;

          if (line.length === 0) continue;

          if (headers.length === 0) {
            delimiter = line.includes('\t') && !line.includes(',') ? '\t' : ',';
            headers = line
              .split(delimiter)
              .map((h) => h.trim().replace(/^"|"$/g, ''));
            if (!cols) cols = detectColumns(headers);
            sampleRows.push(line);
            continue;
          }

          rowCount += 1;
          if (sampleRows.length < 6) sampleRows.push(line);
          if (!cols) continue;

          const parts = line.split(delimiter);
          const dt = parseDateFast(parts, cols);
          if (!dt) continue;

          const { year, month, day, dateKey } = dt;
          const isJjas = month >= 6 && month <= 9;

          if (cols.rainIdx >= 0) {
            const rainVal = Number(parts[cols.rainIdx]);
            if (
              !(rainVal >= 0 && rainVal < 9000) // filters NaN, negative, -999, 9999
            ) {
              continue;
            }
            validRainRows += 1;

            // Update Daily All-India spatial mean
            let dRec = dailyStats.get(dateKey);
            if (!dRec) {
              dRec = {
                year,
                month,
                day,
                sum: 0,
                count: 0,
                maxVal: 0,
                rainy: 0,
                heavy: 0,
              };
              dailyStats.set(dateKey, dRec);
            }
            dRec.sum += rainVal;
            dRec.count += 1;
            if (rainVal > dRec.maxVal) dRec.maxVal = rainVal;
            if (rainVal >= 2.5) dRec.rainy += 1;
            if (rainVal >= 64.5) dRec.heavy += 1;

            // Update All-India annual/monthly
            recordRegYear('All India', year, month, rainVal);

            // Update Grid Cell & Regional
            if (cols.latIdx >= 0 && cols.lonIdx >= 0) {
              const lat = Number(parts[cols.latIdx]);
              const lon = Number(parts[cols.lonIdx]);
              if (Number.isFinite(lat) && Number.isFinite(lon)) {
                if (lat < latMin) latMin = lat;
                if (lat > latMax) latMax = lat;
                if (lon < lonMin) lonMin = lon;
                if (lon > lonMax) lonMax = lon;

                const reg = classifyImdRegion(lat, lon);
                recordRegYear(reg, year, month, rainVal);

                const gKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
                let gRec = gridStats.get(gKey);
                if (!gRec) {
                  gRec = {
                    lat,
                    lon,
                    annSum: 0,
                    annCount: 0,
                    jjasSum: 0,
                    jjasCount: 0,
                    rainyDays: 0,
                    heavyDays: 0,
                    maxDay: 0,
                  };
                  gridStats.set(gKey, gRec);
                }
                gRec.annSum += rainVal;
                gRec.annCount += 1;
                if (isJjas) {
                  gRec.jjasSum += rainVal;
                  gRec.jjasCount += 1;
                }
                if (rainVal >= 2.5) gRec.rainyDays += 1;
                if (rainVal >= 64.5) gRec.heavyDays += 1;
                if (rainVal > gRec.maxDay) gRec.maxDay = rainVal;
              }
            }
          } else {
            // Wide CSV format: date + many grid columns
            let rowSum = 0;
            let rowValid = 0;
            let rowMax = 0;
            let rowRainy = 0;
            let rowHeavy = 0;
            for (let c = 0; c < parts.length; c++) {
              if (
                c === cols.dateIdx ||
                c === cols.yearIdx ||
                c === cols.monthIdx ||
                c === cols.dayIdx
              ) {
                continue;
              }
              const v = Number(parts[c]);
              if (v >= 0 && v < 9000) {
                rowSum += v;
                rowValid += 1;
                if (v > rowMax) rowMax = v;
                if (v >= 2.5) rowRainy += 1;
                if (v >= 64.5) rowHeavy += 1;
              }
            }
            if (rowValid > 0) {
              validRainRows += 1;
              const meanDay = rowSum / rowValid;
              let dRec = dailyStats.get(dateKey);
              if (!dRec) {
                dRec = {
                  year,
                  month,
                  day,
                  sum: 0,
                  count: 0,
                  maxVal: 0,
                  rainy: 0,
                  heavy: 0,
                };
                dailyStats.set(dateKey, dRec);
              }
              dRec.sum += rowSum;
              dRec.count += rowValid;
              if (rowMax > dRec.maxVal) dRec.maxVal = rowMax;
              dRec.rainy += rowRainy;
              dRec.heavy += rowHeavy;
              recordRegYear('All India', year, month, meanDay);
            }
          }
        }

        offset = end;
        setBytesProcessed(offset);
        setRowsScanned(rowCount);
        const elapsedSec = Math.max(0.1, (performance.now() - startedAt) / 1000);
        const bps = offset / elapsedSec;
        setSpeedBps(bps);
        const eta = bps > 0 ? (file.size - offset) / bps : 0;
        setDetailLine(
          `Scanned ${formatBytes(offset)} / ${formatBytes(file.size)} · ${rowCount.toLocaleString()} rows · ${dailyStats.size.toLocaleString()} days · ${gridStats.size.toLocaleString()} cells · ETA ${formatDuration(eta)}`,
        );

        await new Promise((r) => setTimeout(r, 0));
      }

      if (validRainRows === 0) {
        throw new Error(
          'Scanned file but found 0 valid rainfall rows. Check the Column Mapping dropdowns below the file picker to match your CSV headers.',
        );
      }

      const stem = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 72);

      const savedNames: string[] = [];

      const saveSummaryFile = async (filename: string, content: string) => {
        const res = await fetch('/api/gridded/save-summary', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ filename, content }),
        });
        const parsed = await parseJsonSafe(res);
        if (!parsed.ok) {
          throw new Error(
            String(parsed.data.error || `Failed to save ${filename}`),
          );
        }
        savedNames.push(filename);
      };

      // 1. Save complete Daily All-India spatial-mean time series
      const sortedDates = Array.from(dailyStats.keys()).sort();
      const dailyLines = [
        'date,year,month,day,active_cells,mean_rain_mm,max_cell_mm,pct_cells_rainy_ge2_5mm,pct_cells_heavy_ge64_5mm',
      ];
      for (const dk of sortedDates) {
        const d = dailyStats.get(dk)!;
        const mean = d.count > 0 ? d.sum / d.count : 0;
        const rPct = d.count > 0 ? (d.rainy / d.count) * 100 : 0;
        const hPct = d.count > 0 ? (d.heavy / d.count) * 100 : 0;
        dailyLines.push(
          `${dk},${d.year},${d.month},${d.day},${d.count},${mean.toFixed(4)},${d.maxVal.toFixed(2)},${rPct.toFixed(2)},${hPct.toFixed(4)}`,
        );
      }
      await saveSummaryFile(`${stem}_all_india_daily.csv`, dailyLines.join('\n'));

      // 2. Save Regional + All-India Annual & Monthly Summary CSV
      const sortedRegRows = Array.from(regionalYearly.values()).sort((a, b) =>
        a.region !== b.region
          ? a.region.localeCompare(b.region)
          : a.year - b.year,
      );
      const regLines = [
        'region,year,n_valid_obs,mean_daily_ann_mm,est_ann_total_mm,jjas_obs,mean_daily_jjas_mm,est_jjas_total_mm,rainy_obs_pct,heavy_obs_pct,jan_mean_mm,feb_mean_mm,mar_mean_mm,apr_mean_mm,may_mean_mm,jun_mean_mm,jul_mean_mm,aug_mean_mm,sep_mean_mm,oct_mean_mm,nov_mean_mm,dec_mean_mm',
      ];
      const allYearsSet = new Set<number>();
      for (const r of sortedRegRows) {
        allYearsSet.add(r.year);
        const meanAnn = r.annCount > 0 ? r.annSum / r.annCount : 0;
        const meanJjas = r.jjasCount > 0 ? r.jjasSum / r.jjasCount : 0;
        const mMeans = r.monthSums.map((s, idx) =>
          r.monthCounts[idx] > 0 ? (s / r.monthCounts[idx]).toFixed(4) : '',
        );
        regLines.push(
          [
            r.region,
            r.year,
            r.annCount,
            meanAnn.toFixed(4),
            (meanAnn * 365.25).toFixed(2),
            r.jjasCount,
            meanJjas.toFixed(4),
            (meanJjas * 122).toFixed(2),
            (r.annCount > 0 ? (r.rainyObs / r.annCount) * 100 : 0).toFixed(2),
            (r.annCount > 0 ? (r.heavyObs / r.annCount) * 100 : 0).toFixed(4),
            ...mMeans,
          ].join(','),
        );
      }
      await saveSummaryFile(
        `${stem}_regional_annual.csv`,
        regLines.join('\n'),
      );

      // 3. Save Lat/Lon 0.25° Grid Climatology CSV
      if (gridStats.size > 0) {
        const gridLines = [
          'lat,lon,region,n_valid_days,mean_daily_ann_mm,est_ann_mm,jjas_days,mean_daily_jjas_mm,est_jjas_mm,rainy_day_pct,heavy_day_pct,peak_day_mm',
        ];
        const sortedCells = Array.from(gridStats.values()).sort((a, b) =>
          a.lat !== b.lat ? a.lat - b.lat : a.lon - b.lon,
        );
        for (const g of sortedCells) {
          const meanAnn = g.annCount > 0 ? g.annSum / g.annCount : 0;
          const meanJjas = g.jjasCount > 0 ? g.jjasSum / g.jjasCount : 0;
          gridLines.push(
            [
              g.lat.toFixed(3),
              g.lon.toFixed(3),
              classifyImdRegion(g.lat, g.lon),
              g.annCount,
              meanAnn.toFixed(4),
              (meanAnn * 365.25).toFixed(2),
              g.jjasCount,
              meanJjas.toFixed(4),
              (meanJjas * 122).toFixed(2),
              (g.annCount > 0 ? (g.rainyDays / g.annCount) * 100 : 0).toFixed(2),
              (g.annCount > 0 ? (g.heavyDays / g.annCount) * 100 : 0).toFixed(4),
              g.maxDay.toFixed(2),
            ].join(','),
          );
        }
        await saveSummaryFile(
          `${stem}_grid_climatology.csv`,
          gridLines.join('\n'),
        );
      }

      // 4. Save Audit JSON
      const sortedYears = Array.from(allYearsSet).sort((a, b) => a - b);
      const auditPayload = {
        source_filename: file.name,
        source_size_bytes: file.size,
        processed_at: new Date().toISOString(),
        headers,
        detected_columns: cols,
        total_rows_scanned: rowCount,
        valid_rainfall_rows: validRainRows,
        unique_days: dailyStats.size,
        years_detected: sortedYears.length,
        year_min: sortedYears[0] ?? null,
        year_max: sortedYears[sortedYears.length - 1] ?? null,
        unique_grid_cells: gridStats.size,
        lat_bounds: Number.isFinite(latMin) ? [latMin, latMax] : null,
        lon_bounds: Number.isFinite(lonMin) ? [lonMin, lonMax] : null,
        sample_lines: sampleRows,
      };
      await saveSummaryFile(
        `${stem}_audit.json`,
        JSON.stringify(auditPayload, null, 2),
      );

      setStatus('completed');
      setSuccessMsg(
        `Scanned ${formatBytes(file.size)} locally (${rowCount.toLocaleString()} rows · ${dailyStats.size.toLocaleString()} days · ${sortedYears.length} yrs · ${gridStats.size.toLocaleString()} grid cells) and saved ${savedNames.length} compact files into data/gridded_imd/: ${savedNames.join(', ')}.`,
      );
      setDetailLine('Complete! All scientific summaries saved to data/gridded_imd/.');
      await refreshFolder();
    } catch (err) {
      setStatus('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed during local streaming scan.',
      );
    }
  };

  const handleStart = () => {
    if (!selectedFile) return;
    if (mode === 'local_aggregate') {
      void startLocalStreamingAggregation(selectedFile);
    } else {
      void startRawChunkedUpload(selectedFile);
    }
  };

  const pct =
    totalBytes > 0 ? Math.min(100, (bytesProcessed / totalBytes) * 100) : 0;

  return (
    <div>
      <PageHeader
        title={
          lang === 'hi'
            ? 'ग्रिडेड डेटा फ़ोल्डर (data/gridded_imd)'
            : lang === 'sa'
              ? 'ग्रिड्-दत्तांश-कोशः (data/gridded_imd)'
              : 'Gridded Data Drop Folder'
        }
        description="Process your 22 GB IMD gridded CSV directly into data/gridded_imd/ without attaching it in chat — local browser streaming extracts complete daily, regional, and 0.25° grid-cell series in ~1–3 minutes."
        metaItems={[
          'Folder: data/gridded_imd/',
          'Local 22 GB Stream Extractor (~2 min)',
          'Daily + Regional + 0.25° Grid Climatology',
        ]}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 mb-6">
        <KpiCard
          label="Workspace Drop Folder"
          value="data/gridded_imd"
          footnote="Persisted & readable by analysis scripts"
          tone="teal"
        />
        <KpiCard
          label="Available Disk Space"
          value={freeBytes !== null ? formatBytes(freeBytes) : '—'}
          footnote="Local streaming outputs < 5 MB"
          tone="blue"
        />
        <KpiCard
          label="Files in Folder"
          value={String(files.length)}
          unit={files.length === 1 ? 'file' : 'files'}
          footnote={
            files.length > 0
              ? `Total: ${formatBytes(files.reduce((a, f) => a + f.sizeBytes, 0))}`
              : 'Ready for your file'
          }
          tone="teal"
        />
        <KpiCard
          label="Recommended for 22 GB"
          value="Local Stream"
          footnote="Avoids Cloud Run 60-min upload timeout"
          tone="amber"
        />
      </div>

      {/* Mode Selection & Uploader */}
      <section className="mb-7">
        <SectionHeading
          title="1. Choose How to Ingest Your 22 GB CSV into data/gridded_imd/"
          subtitle="Use Fast Local Stream (recommended for 22 GB — finishes in ~1–3 minutes without hitting Cloud Run's ~60-minute container recycle)"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mb-4">
          <button
            type="button"
            disabled={status === 'running'}
            onClick={() => setMode('local_aggregate')}
            className={`text-left rounded-lg p-4 border transition-colors ${
              mode === 'local_aggregate'
                ? 'bg-sky-50/70 border-[#0072BC] ring-1 ring-[#0072BC]/30'
                : 'bg-[var(--bg-surface)] border-[var(--border-card)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-sm text-[var(--ink-primary)]">
                <Zap className="w-4 h-4 text-[#0072BC]" />
                Fast Local Browser Stream &amp; Extract
              </span>
              <span className="px-2 py-0.5 rounded text-[10.5px] font-mono bg-[#0072BC] text-white">
                Best for 22 GB (~2 min)
              </span>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Reads your 22 GB CSV directly off your SSD in 8 MB slices (zero
              22 GB network upload!) and saves <strong>4 complete datasets</strong>{' '}
              into <code className="font-mono">data/gridded_imd/</code>: daily
              All-India time series, regional annual/monthly totals, 0.25°
              lat/lon grid climatology, and full schema audit.
            </p>
          </button>

          <button
            type="button"
            disabled={status === 'running'}
            onClick={() => setMode('raw_chunked')}
            className={`text-left rounded-lg p-4 border transition-colors ${
              mode === 'raw_chunked'
                ? 'bg-sky-50/70 border-[#0072BC] ring-1 ring-[#0072BC]/30'
                : 'bg-[var(--bg-surface)] border-[var(--border-card)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-sm text-[var(--ink-primary)]">
                <HardDrive className="w-4 h-4 text-[#0072BC]" />
                Raw Resumable Chunked Upload
              </span>
              <span className="px-2 py-0.5 rounded text-[10.5px] font-mono bg-amber-50 text-[#B45309] border border-amber-200">
                Best for &lt; 2 GB files
              </span>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Uploads the raw CSV over HTTP in 8 MB chunks. Note: AI Studio
              preview containers recycle every ~60 minutes, so multi-hour raw
              uploads (&gt; 3 GB) can be cut off—use{' '}
              <strong>Fast Local Browser Stream</strong> for 22 GB files.
            </p>
          </button>
        </div>

        {/* File Picker, Auto Column Verification & Progress Card */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <label
                htmlFor="gridded-file-input"
                className="block text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-1"
              >
                Select Gridded CSV / TSV File
              </label>
              <input
                ref={fileInputRef}
                id="gridded-file-input"
                type="file"
                accept=".csv,.tsv,.txt,.json,.gz"
                disabled={status === 'running'}
                onChange={(e) => {
                  void handleSelectFile(e.target.files?.[0] ?? null);
                }}
                className="block w-full text-xs text-[var(--ink-secondary)] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[var(--border-strong)] file:text-xs file:font-medium file:bg-[var(--bg-inset)] file:text-[var(--ink-primary)] hover:file:bg-sky-50"
              />
              {selectedFile && (
                <p className="mt-1.5 text-xs font-mono text-[var(--ink-muted)]">
                  Selected:{' '}
                  <strong className="text-[var(--ink-primary)]">
                    {selectedFile.name}
                  </strong>{' '}
                  ({formatBytes(selectedFile.size)})
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {status !== 'running' && status !== 'paused' ? (
                <button
                  type="button"
                  disabled={!selectedFile}
                  onClick={handleStart}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] disabled:opacity-45 px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  {mode === 'local_aggregate'
                    ? 'Stream Locally & Save Summaries'
                    : 'Upload Raw File to Folder'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      pauseRef.current = !pauseRef.current;
                      setStatus(pauseRef.current ? 'paused' : 'running');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)]"
                  >
                    {status === 'paused' ? (
                      <>
                        <Play className="w-3.5 h-3.5" /> Resume
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5" /> Pause
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      cancelRef.current = true;
                      pauseRef.current = false;
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-red-50 hover:bg-red-100 border border-red-200 px-3.5 py-2 text-xs font-medium text-[#B91C1C]"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancel
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Instant 16 KB Column Preview & Override (for Mode 1) */}
          {localPreview && colMapping && mode === 'local_aggregate' && (
            <div className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-3.5 space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Instant Header Preview ({localPreview.headers.length} columns
                detected) — Verify Before Streaming
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                {(
                  [
                    ['dateIdx', 'Date Column'],
                    ['yearIdx', 'Year (if separate)'],
                    ['latIdx', 'Latitude'],
                    ['lonIdx', 'Longitude'],
                    ['rainIdx', 'Rainfall (mm)'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block space-y-1">
                    <span className="text-[10.5px] font-mono text-[var(--ink-muted)]">
                      {label}
                    </span>
                    <select
                      value={colMapping[key]}
                      disabled={status === 'running'}
                      onChange={(e) =>
                        setColMapping((prev) =>
                          prev ? { ...prev, [key]: Number(e.target.value) } : prev,
                        )
                      }
                      className="w-full rounded bg-[var(--bg-surface)] border border-[var(--border-card)] px-2 py-1 text-xs font-mono text-[var(--ink-primary)]"
                    >
                      <option value={-1}>— None / Wide —</option>
                      {localPreview.headers.slice(0, 60).map((h, i) => (
                        <option key={`${h}-${i}`} value={i}>
                          [{i}] {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <pre className="text-[10.5px] font-mono bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded p-2 overflow-x-auto text-[var(--ink-secondary)]">
                {localPreview.sampleLines.join('\n')}
              </pre>
            </div>
          )}

          {(status === 'running' ||
            status === 'paused' ||
            status === 'completed') && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[var(--ink-secondary)]">
                  {detailLine || 'Processing…'}
                </span>
                <span className="font-semibold text-[#0072BC]">
                  {pct.toFixed(1)}%
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[var(--bg-inset)] overflow-hidden border border-[var(--border-subtle)]">
                <div
                  className="h-full bg-[#0072BC] transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {speedBps > 0 && (
                <div className="flex justify-between text-[11px] font-mono text-[var(--ink-muted)]">
                  <span>
                    Processed: {formatBytes(bytesProcessed)} /{' '}
                    {formatBytes(totalBytes)}
                  </span>
                  <span>
                    Speed: {formatBytes(speedBps)}/s
                    {rowsScanned > 0
                      ? ` · ${rowsScanned.toLocaleString()} rows`
                      : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-md bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="rounded-md bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-[#0C4A6E] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0072BC] shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>
      </section>

      {/* Folder Contents & Stream Header Inspector */}
      <section className="space-y-4 mb-6">
        <div className="flex items-end justify-between gap-3">
          <SectionHeading
            title="2. Current Files in data/gridded_imd/"
            subtitle="Any file shown here is saved on workspace disk and ready for me to read directly when you message me in chat"
          />
          <button
            type="button"
            onClick={refreshFolder}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-surface)] border border-[var(--border-card)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)]"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          {files.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-[var(--ink-subtle)] mx-auto" />
              <div className="text-sm font-medium text-[var(--ink-primary)]">
                data/gridded_imd/ is currently empty
              </div>
              <p className="text-xs text-[var(--ink-muted)] max-w-md mx-auto">
                Select your 22 GB gridded CSV above with{' '}
                <strong>Fast Local Browser Stream &amp; Extract</strong> — it
                reads directly from your computer in ~2 minutes and saves
                complete daily, regional, and 0.25° grid summaries into this
                folder.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)] bg-[var(--bg-inset)]">
                    <th className="text-left py-2.5 px-3">File Name</th>
                    <th className="text-left py-2.5 px-2.5">Workspace Path</th>
                    <th className="text-right py-2.5 px-2.5">Size</th>
                    <th className="text-left py-2.5 px-2.5">Modified</th>
                    <th className="text-right py-2.5 px-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                  {files.map((f) => (
                    <tr
                      key={f.name}
                      className="hover:bg-[var(--bg-surface-hover)]"
                    >
                      <td className="py-2.5 px-3 font-semibold text-[var(--ink-primary)]">
                        {f.name}
                      </td>
                      <td className="py-2.5 px-2.5 text-[var(--ink-muted)]">
                        {f.relativePath}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap text-[#0072BC] font-semibold">
                        {formatBytes(f.sizeBytes)}
                      </td>
                      <td className="py-2.5 px-2.5 text-[var(--ink-muted)] whitespace-nowrap">
                        {new Date(f.modifiedAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleInspect(f.name)}
                            disabled={inspectingName === f.name}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-card)] bg-[var(--bg-inset)] hover:border-[var(--border-strong)] text-[11px] text-[var(--ink-primary)]"
                          >
                            <Eye className="w-3 h-3" />
                            Peek
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(f.name)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] text-[#B91C1C]"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Instant 16 KB Header Peek Preview */}
        {inspectData && (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                Stream Header Preview: {inspectData.name} (
                {formatBytes(inspectData.sizeBytes)}) ·{' '}
                {inspectData.header.length} columns
              </div>
              <button
                type="button"
                onClick={() => setInspectData(null)}
                className="text-xs font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                Close
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {inspectData.header.slice(0, 24).map((col, idx) => (
                <span
                  key={`${col}-${idx}`}
                  className="px-2 py-0.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-secondary)]"
                >
                  {col}
                </span>
              ))}
              {inspectData.header.length > 24 && (
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                  +{inspectData.header.length - 24} more columns
                </span>
              )}
            </div>
            <pre className="text-[11px] font-mono bg-[var(--bg-inset)] border border-[var(--border-subtle)] rounded p-2.5 overflow-x-auto text-[var(--ink-secondary)] leading-relaxed">
              {inspectData.sampleLines.join('\n')}
            </pre>
          </div>
        )}
      </section>

      <NoticeBox variant="info">
        <strong>Next step after extraction:</strong> Once the extracted summary
        files (daily All-India series, regional annual/monthly series, and
        0.25° grid climatology) appear in{' '}
        <code className="font-mono">data/gridded_imd/</code> above, simply tell
        me in chat:{' '}
        <em>&ldquo;Analyze and integrate the files in data/gridded_imd&rdquo;</em>
        .
      </NoticeBox>
    </div>
  );
}
