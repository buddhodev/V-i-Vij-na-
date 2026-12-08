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

function detectColumns(headers: string[]) {
  const norm = headers.map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
  const findCol = (patterns: RegExp[]) =>
    norm.findIndex((h) => patterns.some((p) => p.test(h)));

  const dateIdx = findCol([
    /^date$/,
    /^time$/,
    /^datetime$/,
    /^timestamp$/,
    /^obs_date$/,
    /date/,
  ]);
  const yearIdx = findCol([/^year$/, /^yr$/]);
  const monthIdx = findCol([/^month$/, /^mon$/, /^mo$/]);
  const dayIdx = findCol([/^day$/, /^dy$/]);
  const latIdx = findCol([/^lat$/, /^latitude$/, /^y$/]);
  const lonIdx = findCol([/^lon$/, /^long$/, /^longitude$/, /^x$/]);
  const rainIdx = findCol([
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
  ]);

  return { dateIdx, yearIdx, monthIdx, dayIdx, latIdx, lonIdx, rainIdx };
}

function extractYearMonth(
  parts: string[],
  cols: ReturnType<typeof detectColumns>,
): { year: number; month: number } | null {
  if (cols.yearIdx >= 0) {
    const y = Number(parts[cols.yearIdx]);
    const m = cols.monthIdx >= 0 ? Number(parts[cols.monthIdx]) : 0;
    if (Number.isInteger(y) && y >= 1800 && y <= 2100) {
      return { year: y, month: Number.isInteger(m) ? m : 0 };
    }
  }
  if (cols.dateIdx >= 0) {
    const raw = (parts[cols.dateIdx] || '').trim().replace(/^"|"$/g, '');
    // Match YYYY-MM-DD or YYYY/MM/DD
    const iso = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso) {
      return { year: Number(iso[1]), month: Number(iso[2]) };
    }
    // Match DD-MM-YYYY or DD/MM/YYYY
    const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmy) {
      return { year: Number(dmy[3]), month: Number(dmy[2]) };
    }
    // Match YYYYMMDD
    const compact = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (compact) {
      return { year: Number(compact[1]), month: Number(compact[2]) };
    }
  }
  return null;
}

export function GriddedDataFolderPage({ lang }: { lang: Language }) {
  const [mode, setMode] = useState<UploadMode>('local_aggregate');
  const [files, setFiles] = useState<GriddedFileEntry[]>([]);
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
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
      if (!res.ok) {
        throw new Error(`Folder listing failed (HTTP ${res.status})`);
      }
      const data = await res.json();
      setFiles(Array.isArray(data.files) ? data.files : []);
      setFreeBytes(typeof data.freeBytes === 'number' ? data.freeBytes : null);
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Inspect failed');
      setInspectData(data);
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
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Delete failed');
      }
      if (inspectData?.name === filename) setInspectData(null);
      await refreshFolder();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  /** Mode 1: Direct Resumable 8 MB Chunked Upload to /data/gridded_imd */
  const startRawChunkedUpload = async (file: File) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setStatus('running');
    setTotalBytes(file.size);
    setRowsScanned(0);
    pauseRef.current = false;
    cancelRef.current = false;

    try {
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
      const initData = await initRes.json();
      if (!initRes.ok) {
        throw new Error(initData.error || 'Failed to initialize upload');
      }

      const uploadId: string = initData.uploadId;
      activeUploadIdRef.current = uploadId;
      let offset: number = Number(initData.receivedBytes || 0);
      setBytesProcessed(offset);
      if (initData.resumed && offset > 0) {
        setDetailLine(`Resuming from ${formatBytes(offset)}…`);
      } else {
        setDetailLine('Streaming 8 MB chunks to data/gridded_imd/…');
      }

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
        const chunkBlob = file.slice(offset, end);
        const buf = await chunkBlob.arrayBuffer();

        let uploaded = false;
        let lastErr = '';
        for (let attempt = 1; attempt <= 5; attempt++) {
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
            const chunkData = await chunkRes.json();
            if (chunkRes.status === 409 && typeof chunkData.expectedOffset === 'number') {
              offset = chunkData.expectedOffset;
              uploaded = true;
              break;
            }
            if (!chunkRes.ok) {
              throw new Error(chunkData.error || `HTTP ${chunkRes.status}`);
            }
            offset = Number(chunkData.receivedBytes);
            uploaded = true;
            break;
          } catch (e) {
            lastErr = e instanceof Error ? e.message : 'Network error';
            await new Promise((r) => setTimeout(r, 500 * attempt));
          }
        }

        if (!uploaded) {
          throw new Error(
            `Chunk upload failed at ${formatBytes(offset)} after 5 retries: ${lastErr}`,
          );
        }

        setBytesProcessed(offset);
        const elapsedSec = Math.max(0.1, (performance.now() - startedAt) / 1000);
        const bps = (offset - startOffset) / elapsedSec;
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
      const doneData = await doneRes.json();
      if (!doneRes.ok) {
        throw new Error(doneData.error || 'Failed to finalize upload');
      }

      activeUploadIdRef.current = null;
      setStatus('completed');
      setSuccessMsg(
        `Saved ${doneData.relativePath} (${formatBytes(doneData.sizeBytes)}). You can now tell me in chat to analyze it.`,
      );
      setDetailLine('Upload completed.');
      await refreshFolder();
    } catch (err) {
      setStatus('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Chunked upload encountered an error.',
      );
    }
  };

  /**
   * Mode 2: Fast Local Browser-Side Streaming Pre-Aggregator for 22 GB Gridded CSVs
   * Streams 8 MB slices locally off disk in constant RAM and saves compact summaries to /data/gridded_imd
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
    let delimiter = ',';
    let cols: ReturnType<typeof detectColumns> | null = null;
    let rowCount = 0;
    let validRainRows = 0;

    // Aggregators in compact JS Maps (constant memory even for 100M+ rows)
    const yearlyStats = new Map<
      number,
      {
        annSum: number;
        annCount: number;
        jjasSum: number;
        jjasCount: number;
        monthSums: number[];
        monthCounts: number[];
        rainyObs: number;
        heavyObs: number;
        gridDays: Set<string>;
      }
    >();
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
        const text =
          leftover + decoder.decode(sliceBuf, { stream: !isLast });
        const lines = text.split(/\r?\n/);
        leftover = isLast ? '' : lines.pop() ?? '';

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;

          if (headers.length === 0) {
            delimiter = line.includes('\t') && !line.includes(',') ? '\t' : ',';
            headers = line
              .split(delimiter)
              .map((h) => h.trim().replace(/^"|"$/g, ''));
            cols = detectColumns(headers);
            sampleRows.push(line);
            continue;
          }

          rowCount += 1;
          if (sampleRows.length < 6) sampleRows.push(line);
          if (!cols) continue;

          const parts = line.split(delimiter);
          const ym = extractYearMonth(parts, cols);
          if (!ym) continue;

          // Case A: Long-format gridded CSV (date/year, lat, lon, rain)
          if (cols.rainIdx >= 0) {
            const rainVal = Number(parts[cols.rainIdx]);
            if (
              !Number.isFinite(rainVal) ||
              rainVal < 0 ||
              rainVal >= 9000 ||
              rainVal === -999
            ) {
              continue;
            }
            validRainRows += 1;
            const { year, month } = ym;
            const isJjas = month >= 6 && month <= 9;

            let yRec = yearlyStats.get(year);
            if (!yRec) {
              yRec = {
                annSum: 0,
                annCount: 0,
                jjasSum: 0,
                jjasCount: 0,
                monthSums: new Array(12).fill(0),
                monthCounts: new Array(12).fill(0),
                rainyObs: 0,
                heavyObs: 0,
                gridDays: new Set<string>(),
              };
              yearlyStats.set(year, yRec);
            }
            yRec.annSum += rainVal;
            yRec.annCount += 1;
            if (month >= 1 && month <= 12) {
              yRec.monthSums[month - 1] += rainVal;
              yRec.monthCounts[month - 1] += 1;
            }
            if (isJjas) {
              yRec.jjasSum += rainVal;
              yRec.jjasCount += 1;
            }
            if (rainVal >= 2.5) yRec.rainyObs += 1;
            if (rainVal >= 64.5) yRec.heavyObs += 1;

            if (cols.latIdx >= 0 && cols.lonIdx >= 0) {
              const lat = Number(parts[cols.latIdx]);
              const lon = Number(parts[cols.lonIdx]);
              if (Number.isFinite(lat) && Number.isFinite(lon)) {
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
            // Case B: Wide-format CSV (date/year + many numeric grid-cell columns)
            const { year, month } = ym;
            const isJjas = month >= 6 && month <= 9;
            let rowSum = 0;
            let rowValid = 0;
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
              if (Number.isFinite(v) && v >= 0 && v < 9000) {
                rowSum += v;
                rowValid += 1;
              }
            }
            if (rowValid > 0) {
              validRainRows += 1;
              const meanDay = rowSum / rowValid;
              let yRec = yearlyStats.get(year);
              if (!yRec) {
                yRec = {
                  annSum: 0,
                  annCount: 0,
                  jjasSum: 0,
                  jjasCount: 0,
                  monthSums: new Array(12).fill(0),
                  monthCounts: new Array(12).fill(0),
                  rainyObs: 0,
                  heavyObs: 0,
                  gridDays: new Set<string>(),
                };
                yearlyStats.set(year, yRec);
              }
              yRec.annSum += meanDay;
              yRec.annCount += 1;
              if (month >= 1 && month <= 12) {
                yRec.monthSums[month - 1] += meanDay;
                yRec.monthCounts[month - 1] += 1;
              }
              if (isJjas) {
                yRec.jjasSum += meanDay;
                yRec.jjasCount += 1;
              }
              if (meanDay >= 2.5) yRec.rainyObs += 1;
              if (meanDay >= 64.5) yRec.heavyObs += 1;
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
          `Scanned ${formatBytes(offset)} / ${formatBytes(file.size)} · ${rowCount.toLocaleString()} rows · ${yearlyStats.size} yrs · ${gridStats.size.toLocaleString()} grid cells · ETA ${formatDuration(eta)}`,
        );

        // Yield to UI event loop every chunk so progress renders smoothly
        await new Promise((r) => setTimeout(r, 0));
      }

      const stem = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 80);

      // 1. Build compact annual summary CSV
      const sortedYears = Array.from(yearlyStats.keys()).sort((a, b) => a - b);
      const annualCsvLines = [
        'year,n_valid_obs,mean_daily_ann_mm,est_ann_total_mm,jjas_obs,mean_daily_jjas_mm,est_jjas_total_mm,rainy_obs_pct,heavy_obs_pct,jan_mean_mm,feb_mean_mm,mar_mean_mm,apr_mean_mm,may_mean_mm,jun_mean_mm,jul_mean_mm,aug_mean_mm,sep_mean_mm,oct_mean_mm,nov_mean_mm,dec_mean_mm',
      ];
      for (const yr of sortedYears) {
        const y = yearlyStats.get(yr)!;
        const meanAnn = y.annCount > 0 ? y.annSum / y.annCount : 0;
        const meanJjas = y.jjasCount > 0 ? y.jjasSum / y.jjasCount : 0;
        const estAnn = meanAnn * 365.25;
        const estJjas = meanJjas * 122;
        const rainyPct = y.annCount > 0 ? (y.rainyObs / y.annCount) * 100 : 0;
        const heavyPct = y.annCount > 0 ? (y.heavyObs / y.annCount) * 100 : 0;
        const mMeans = y.monthSums.map((s, idx) =>
          y.monthCounts[idx] > 0 ? (s / y.monthCounts[idx]).toFixed(4) : '',
        );
        annualCsvLines.push(
          [
            yr,
            y.annCount,
            meanAnn.toFixed(4),
            estAnn.toFixed(2),
            y.jjasCount,
            meanJjas.toFixed(4),
            estJjas.toFixed(2),
            rainyPct.toFixed(2),
            heavyPct.toFixed(4),
            ...mMeans,
          ].join(','),
        );
      }

      // Save annual summary
      const annualSave = await fetch('/api/gridded/save-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          filename: `${stem}_annual_summary.csv`,
          content: annualCsvLines.join('\n'),
        }),
      });
      if (!annualSave.ok) {
        const e = await annualSave.json().catch(() => ({}));
        throw new Error(e.error || 'Failed to save annual summary CSV');
      }

      // 2. Build & save grid cell climatology CSV if lat/lon present
      const savedNames = [`${stem}_annual_summary.csv`];
      if (gridStats.size > 0) {
        const gridCsvLines = [
          'lat,lon,n_valid_days,mean_daily_ann_mm,est_ann_mm,jjas_days,mean_daily_jjas_mm,est_jjas_mm,rainy_day_pct,heavy_day_pct,peak_day_mm',
        ];
        const sortedCells = Array.from(gridStats.values()).sort((a, b) =>
          a.lat !== b.lat ? a.lat - b.lat : a.lon - b.lon,
        );
        for (const g of sortedCells) {
          const meanAnn = g.annCount > 0 ? g.annSum / g.annCount : 0;
          const meanJjas = g.jjasCount > 0 ? g.jjasSum / g.jjasCount : 0;
          gridCsvLines.push(
            [
              g.lat.toFixed(3),
              g.lon.toFixed(3),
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
        const gridSave = await fetch('/api/gridded/save-summary', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            filename: `${stem}_grid_climatology.csv`,
            content: gridCsvLines.join('\n'),
          }),
        });
        if (gridSave.ok) savedNames.push(`${stem}_grid_climatology.csv`);
      }

      // 3. Save audit metadata JSON
      const auditPayload = {
        source_filename: file.name,
        source_size_bytes: file.size,
        processed_at: new Date().toISOString(),
        headers,
        detected_columns: cols,
        total_rows_scanned: rowCount,
        valid_rainfall_rows: validRainRows,
        years_detected: sortedYears.length,
        year_min: sortedYears[0] ?? null,
        year_max: sortedYears[sortedYears.length - 1] ?? null,
        unique_grid_cells: gridStats.size,
        sample_lines: sampleRows,
      };
      const auditSave = await fetch('/api/gridded/save-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          filename: `${stem}_audit.json`,
          content: JSON.stringify(auditPayload, null, 2),
        }),
      });
      if (auditSave.ok) savedNames.push(`${stem}_audit.json`);

      setStatus('completed');
      setSuccessMsg(
        `Streamed ${formatBytes(file.size)} (${rowCount.toLocaleString()} rows, ${sortedYears.length} yrs, ${gridStats.size.toLocaleString()} grid cells) locally and saved ${savedNames.join(', ')} into data/gridded_imd/.`,
      );
      setDetailLine('Local streaming aggregation complete.');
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
        description="Upload large multi-gigabyte IMD gridded CSV files directly into the workspace folder data/gridded_imd/ without attaching them to the chat prompt."
        metaItems={[
          'Folder: data/gridded_imd/',
          '8 MB Resumable Chunks',
          'Local Browser 22 GB Pre-Aggregator',
        ]}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 mb-6">
        <KpiCard
          label="Workspace Drop Folder"
          value="data/gridded_imd"
          footnote="Directly readable by analysis scripts"
          tone="teal"
        />
        <KpiCard
          label="Available Disk Space"
          value={freeBytes !== null ? formatBytes(freeBytes) : '—'}
          footnote="Supports 22+ GB raw CSV storage"
          tone="blue"
        />
        <KpiCard
          label="Files in Folder"
          value={String(files.length)}
          unit={files.length === 1 ? 'file' : 'files'}
          footnote={
            files.length > 0
              ? `Total: ${formatBytes(files.reduce((a, f) => a + f.sizeBytes, 0))}`
              : 'Ready for your upload'
          }
          tone="teal"
        />
        <KpiCard
          label="Chunk Transfer Unit"
          value="8 MB"
          footnote="Bypasses 32 MB proxy limit · Auto-retry"
          tone="amber"
        />
      </div>

      {/* Mode Selection & Uploader */}
      <section className="mb-7">
        <SectionHeading
          title="1. Choose How to Ingest Your 22 GB CSV into data/gridded_imd/"
          subtitle="Pick Fast Local Pre-Aggregation (~1–2 min, zero multi-hour upload) or Full Raw Chunked Upload (stores the entire 22 GB file on server disk)"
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
                Fast Local Browser Stream &amp; Save Summary
              </span>
              <span className="px-2 py-0.5 rounded text-[10.5px] font-mono bg-[#0072BC] text-white">
                Recommended for 22 GB
              </span>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Streams your 22 GB CSV locally off your computer in 8 MB slices
              (~1–2 min), computes annual/monthly JJAS series + lat/lon grid
              climatology + schema audit, and saves compact CSVs directly into{' '}
              <code className="font-mono">data/gridded_imd/</code>.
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
                Full Raw Resumable Chunked Upload
              </span>
              <span className="px-2 py-0.5 rounded text-[10.5px] font-mono bg-[var(--bg-inset)] text-[var(--ink-secondary)] border border-[var(--border-card)]">
                8 MB Chunks · Resumable
              </span>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Uploads the complete raw CSV (any size, including 22 GB) directly
              to <code className="font-mono">data/gridded_imd/</code> in 8 MB
              chunks with pause/resume and automatic retry if your connection
              blips.
            </p>
          </button>
        </div>

        {/* File Picker & Progress Card */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <label
                htmlFor="gridded-file-input"
                className="block text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-1"
              >
                Select Gridded CSV / TSV / GZ File
              </label>
              <input
                ref={fileInputRef}
                id="gridded-file-input"
                type="file"
                accept=".csv,.tsv,.txt,.json,.gz"
                disabled={status === 'running'}
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setSelectedFile(f);
                  setStatus('idle');
                  setBytesProcessed(0);
                  setTotalBytes(f?.size ?? 0);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className="block w-full text-xs text-[var(--ink-secondary)] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[var(--border-strong)] file:text-xs file:font-medium file:bg-[var(--bg-inset)] file:text-[var(--ink-primary)] hover:file:bg-sky-50"
              />
              {selectedFile && (
                <p className="mt-1.5 text-xs font-mono text-[var(--ink-muted)]">
                  Selected: <strong className="text-[var(--ink-primary)]">{selectedFile.name}</strong> ({formatBytes(selectedFile.size)})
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
                    ? 'Stream Locally & Save to Folder'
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
                Select your 22 GB gridded CSV above to stream-aggregate or
                upload directly into this folder without attaching it in the
                chat prompt.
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
        <strong>Next step after upload:</strong> Once your file (either the fast
        local summary CSVs or the full raw 22 GB CSV) appears in{' '}
        <code className="font-mono">data/gridded_imd/</code> above, simply tell
        me in chat:{' '}
        <em>&ldquo;Analyze and integrate the file in data/gridded_imd&rdquo;</em>
        . I will stream-process it directly from workspace disk without needing
        any prompt upload.
      </NoticeBox>
    </div>
  );
}
