/**
 * ERA5 Pre-Monsoon EQUINOO / EQWIN (1951–2026) & IMD 1°×1° Daily Tmax (1951–2024)
 * Physical Ocean–Atmosphere–Land Thermal Contrast & Traditional Knowledge Falsification Pipeline
 *
 * Reads:
 *  - data/gridded_imd/ERA5_EQUINOO_EQWIN_1951_2026.csv (also archived verbatim in public/assets/aistudio/)
 *  - data/gridded_imd/imd_tmax/IMD_tmax_1951.csv .. IMD_tmax_2024.csv (or data/gridded_imd/IMD_tmax_*.csv)
 *  - public/assets/aistudio/climate_drivers_annual_1870_2026.csv
 *  - public/assets/aistudio/imd_gridded_regional_annual.csv
 *  - public/assets/aistudio/rainfall_clean_mm_6b4ab5ac.csv
 *  - public/assets/aistudio/astro_features_1871_2016.csv
 *
 * Outputs permanently in public/assets/aistudio/ (GitHub-safe, compact):
 *  1. ERA5_EQUINOO_EQWIN_1951_2026.csv (verbatim copy)
 *  2. era5_equinoo_annual_1951_2026.csv
 *  3. imd_tmax_regional_annual_1951_2024.csv
 *  4. imd_tmax_grid_climatology_1951_2024.csv
 *  5. equinoo_tmax_monsoon_tests.csv
 *  6. imd_tmax_equinoo_audit.json
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const RAW_DIR = path.resolve('data/gridded_imd');
const TMAX_SUBDIR = path.resolve('data/gridded_imd/imd_tmax');
const OUT_DIR = path.resolve('public/assets/aistudio');

function mean(arr: number[]): number | null {
  if (arr.length === 0) return null;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function twoSidedNormalP(z: number): number {
  return Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2)));
}

function pearsonR(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 3) return 0;
  const mx = mean(xs)!;
  const my = mean(ys)!;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const d = Math.sqrt(dx * dy);
  return d > 1e-12 ? num / d : 0;
}

function rankArray(arr: number[]): number[] {
  const indexed = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(arr.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

function spearmanRho(xs: number[], ys: number[]): number {
  if (xs.length < 3) return 0;
  return pearsonR(rankArray(xs), rankArray(ys));
}

function corrPValue(r: number, n: number): number {
  if (n <= 3) return 1;
  const clamped = Math.max(-0.999999, Math.min(0.999999, r));
  const z = 0.5 * Math.log((1 + clamped) / (1 - clamped)) * Math.sqrt(n - 3);
  return twoSidedNormalP(z);
}

function benjaminiHochberg(pValues: number[]): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  const idx = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let prev = 1;
  for (let k = m - 1; k >= 0; k--) {
    prev = Math.min(prev, Math.min(1, (idx[k].p * m) / (k + 1)));
    q[idx[k].i] = prev;
  }
  return q;
}

function mannKendallAndSen(years: number[], vals: number[]) {
  const n = vals.length;
  let S = 0;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const diff = vals[j] - vals[i];
      if (diff > 0) S += 1;
      else if (diff < 0) S -= 1;
      const dt = years[j] - years[i];
      if (dt > 0) slopes.push(diff / dt);
    }
  }
  slopes.sort((a, b) => a - b);
  const mid = Math.floor(slopes.length / 2);
  const senPerYr =
    slopes.length === 0
      ? 0
      : slopes.length % 2 === 1
        ? slopes[mid]
        : (slopes[mid - 1] + slopes[mid]) / 2;
  const varS = (n * (n - 1) * (2 * n + 5)) / 18;
  const Z =
    varS > 0
      ? S > 0
        ? (S - 1) / Math.sqrt(varS)
        : S < 0
          ? (S + 1) / Math.sqrt(varS)
          : 0
      : 0;
  return {
    senPerDecade: senPerYr * 10,
    mkZ: Z,
    mkP: twoSidedNormalP(Z),
  };
}

function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    const piv = M[col][col];
    if (Math.abs(piv) < 1e-12) continue;
    for (let c = col; c <= n; c++) M[col][c] /= piv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

function fitRidge(X: number[][], y: number[], lambda: number) {
  const n = X.length;
  const p = X[0].length;
  const means = new Array<number>(p).fill(0);
  const stds = new Array<number>(p).fill(1);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[i][j];
    means[j] = s / n;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = X[i][j] - means[j];
      v += d * d;
    }
    stds[j] = Math.sqrt(v / Math.max(1, n)) || 1;
  }
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const Z = X.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const yc = y[i] - yMean;
    for (let j = 0; j < p; j++) {
      Xty[j] += Z[i][j] * yc;
      for (let k = 0; k < p; k++) {
        XtX[j][k] += Z[i][j] * Z[i][k];
      }
    }
  }
  for (let j = 0; j < p; j++) XtX[j][j] += lambda;
  const beta = solveLinear(XtX, Xty);
  return {
    predict(xRow: number[]): number {
      let pred = yMean;
      for (let j = 0; j < p; j++) {
        pred += ((xRow[j] - means[j]) / stds[j]) * beta[j];
      }
      return pred;
    },
  };
}

function evalPredictions(actual: number[], pred: number[]) {
  const n = actual.length;
  let absSum = 0;
  let sqSum = 0;
  let climSq = 0;
  const mAct = actual.reduce((a, b) => a + b, 0) / Math.max(1, n);
  for (let i = 0; i < n; i++) {
    const e = pred[i] - actual[i];
    absSum += Math.abs(e);
    sqSum += e * e;
    climSq += (actual[i] - mAct) * (actual[i] - mAct);
  }
  return {
    mae: absSum / n,
    rmse: Math.sqrt(sqSum / n),
    msess: climSq > 1e-12 ? 1 - sqSum / climSq : 0,
    r: pearsonR(actual, pred),
  };
}

function toCsv(headers: string[], rows: Record<string, unknown>[]): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  return [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => esc(r[h])).join(',')),
  ].join('\n');
}

/**
 * Standard IMD homogeneous meteorological region classification for 1°×1° land cells
 * (matches the 0.25° gridded rainfall pipeline regions).
 */
function classifyImdRegion(lat: number, lon: number): string {
  if (lat <= 18.5 && lon <= 76.5) return 'West Coast & Ghats';
  if (lat <= 18.5) return 'South Peninsula';
  if (lon >= 84.5 && lat >= 18.5) return 'East & Northeast India';
  if (lat >= 25.5 && lon <= 80.5) return 'Northwest India';
  return 'Central India';
}

function round(v: number | null, d = 3): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  const p = 10 ** d;
  return Math.round(v * p) / p;
}

function main() {
  // 1. Locate & archive ERA5_EQUINOO_EQWIN_1951_2026.csv verbatim into public/assets/aistudio/
  const rawEraPath = path.join(RAW_DIR, 'ERA5_EQUINOO_EQWIN_1951_2026.csv');
  const outEraPath = path.join(OUT_DIR, 'ERA5_EQUINOO_EQWIN_1951_2026.csv');
  if (fs.existsSync(rawEraPath)) {
    fs.copyFileSync(rawEraPath, outEraPath);
  }
  if (!fs.existsSync(outEraPath)) {
    throw new Error('ERA5_EQUINOO_EQWIN_1951_2026.csv not found.');
  }

  // Parse ERA5 monthly records (filter out blank 06:00:00 rows)
  const eraLines = fs
    .readFileSync(outEraPath, 'utf8')
    .trim()
    .split(/\r?\n/)
    .slice(1);
  const eraByYear = new Map<
    number,
    Map<number, { u10: number; eqwin: number }>
  >();
  let eraValidRows = 0;
  let eraDroppedEmptyRows = 0;

  for (const line of eraLines) {
    const parts = line.split(',');
    if (parts.length < 5) continue;
    const yr = Number(parts[1]);
    const mo = Number(parts[2]);
    const u10Raw = parts[3].trim();
    const eqRaw = parts[4].trim();
    if (!u10Raw || !eqRaw) {
      eraDroppedEmptyRows += 1;
      continue;
    }
    const u10 = Number(u10Raw);
    const eqwin = Number(eqRaw);
    if (!Number.isFinite(yr) || !Number.isFinite(mo) || !Number.isFinite(u10) || !Number.isFinite(eqwin)) {
      eraDroppedEmptyRows += 1;
      continue;
    }
    if (!eraByYear.has(yr)) eraByYear.set(yr, new Map());
    eraByYear.get(yr)!.set(mo, { u10, eqwin });
    eraValidRows += 1;
  }

  // 2. Scan all IMD_tmax_YYYY.csv files (check both data/gridded_imd/imd_tmax/ and data/gridded_imd/)
  const tmaxFiles: Array<{ year: number; filePath: string }> = [];
  for (const dir of [TMAX_SUBDIR, RAW_DIR]) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      const m = entry.match(/^IMD_tmax_(\d{4})\.csv$/i);
      if (!m) continue;
      const yr = Number(m[1]);
      if (!tmaxFiles.some((t) => t.year === yr)) {
        tmaxFiles.push({ year: yr, filePath: path.join(dir, entry) });
      }
    }
  }
  tmaxFiles.sort((a, b) => a.year - b.year);
  if (tmaxFiles.length === 0) {
    throw new Error('No IMD_tmax_YYYY.csv files found in data/gridded_imd/.');
  }

  interface RegionYearAcc {
    annSum: number;
    annCnt: number;
    jfSum: number;
    jfCnt: number;
    mamSum: number;
    mamCnt: number;
    marAprSum: number;
    marAprCnt: number;
    maySum: number;
    mayCnt: number;
    jjasSum: number;
    jjasCnt: number;
    ondSum: number;
    ondCnt: number;
    monthSum: Float64Array;
    monthCnt: Int32Array;
    ge40Cnt: number;
    ge42Cnt: number;
    mamGe40Cnt: number;
    maxTmax: number;
    maxDate: string;
  }

  const createRegionAcc = (): RegionYearAcc => ({
    annSum: 0,
    annCnt: 0,
    jfSum: 0,
    jfCnt: 0,
    mamSum: 0,
    mamCnt: 0,
    marAprSum: 0,
    marAprCnt: 0,
    maySum: 0,
    mayCnt: 0,
    jjasSum: 0,
    jjasCnt: 0,
    ondSum: 0,
    ondCnt: 0,
    monthSum: new Float64Array(12),
    monthCnt: new Int32Array(12),
    ge40Cnt: 0,
    ge42Cnt: 0,
    mamGe40Cnt: 0,
    maxTmax: -999,
    maxDate: '',
  });

  const REGIONS = [
    'All India',
    'Northwest India',
    'Central India',
    'East & Northeast India',
    'South Peninsula',
    'West Coast & Ghats',
  ];

  // Grid-cell accumulators across 1951–2024
  interface CellAcc {
    lat: number;
    lon: number;
    region: string;
    annSum: number;
    annCnt: number;
    mamSum: number;
    mamCnt: number;
    jjasSum: number;
    jjasCnt: number;
    earlyAnnSum: number;
    earlyAnnCnt: number;
    lateAnnSum: number;
    lateAnnCnt: number;
    earlyMamSum: number;
    earlyMamCnt: number;
    lateMamSum: number;
    lateMamCnt: number;
    ge40Days: number;
    ge42Days: number;
    peakTmax: number;
    annualByYear: Map<number, { sum: number; cnt: number }>;
    mamByYear: Map<number, { sum: number; cnt: number }>;
  }

  const cells = new Map<string, CellAcc>();
  const regYearData = new Map<string, Map<number, RegionYearAcc>>();
  for (const reg of REGIONS) regYearData.set(reg, new Map());

  let totalTmaxRows = 0;
  let globalPeak = { tmax: -999, date: '', lat: 0, lon: 0, region: '' };

  for (const { year, filePath } of tmaxFiles) {
    const yearAccs = new Map<string, RegionYearAcc>();
    for (const reg of REGIONS) {
      const acc = createRegionAcc();
      yearAccs.set(reg, acc);
      regYearData.get(reg)!.set(year, acc);
    }

    const raw = fs.readFileSync(filePath, 'utf8');
    const lines = raw.split(/\r?\n/);
    const isEarly = year <= 1987;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const c1 = line.indexOf(',');
      const c2 = line.indexOf(',', c1 + 1);
      const c3 = line.indexOf(',', c2 + 1);
      if (c1 < 0 || c2 < 0 || c3 < 0) continue;

      const dateStr = line.slice(0, c1);
      const month = Number(dateStr.slice(5, 7));
      const lat = Number(line.slice(c1 + 1, c2));
      const lon = Number(line.slice(c2 + 1, c3));
      const tmax = Number(line.slice(c3 + 1));

      if (
        !Number.isFinite(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isFinite(tmax) ||
        tmax < -50 ||
        tmax > 60
      ) {
        continue;
      }

      totalTmaxRows += 1;
      const region = classifyImdRegion(lat, lon);
      const cellKey = `${lat.toFixed(1)},${lon.toFixed(1)}`;

      let cell = cells.get(cellKey);
      if (!cell) {
        cell = {
          lat,
          lon,
          region,
          annSum: 0,
          annCnt: 0,
          mamSum: 0,
          mamCnt: 0,
          jjasSum: 0,
          jjasCnt: 0,
          earlyAnnSum: 0,
          earlyAnnCnt: 0,
          lateAnnSum: 0,
          lateAnnCnt: 0,
          earlyMamSum: 0,
          earlyMamCnt: 0,
          lateMamSum: 0,
          lateMamCnt: 0,
          ge40Days: 0,
          ge42Days: 0,
          peakTmax: -999,
          annualByYear: new Map(),
          mamByYear: new Map(),
        };
        cells.set(cellKey, cell);
      }

      cell.annSum += tmax;
      cell.annCnt += 1;
      if (isEarly) {
        cell.earlyAnnSum += tmax;
        cell.earlyAnnCnt += 1;
      } else {
        cell.lateAnnSum += tmax;
        cell.lateAnnCnt += 1;
      }

      const cy = cell.annualByYear.get(year);
      if (cy) {
        cy.sum += tmax;
        cy.cnt += 1;
      } else {
        cell.annualByYear.set(year, { sum: tmax, cnt: 1 });
      }

      if (month >= 3 && month <= 5) {
        cell.mamSum += tmax;
        cell.mamCnt += 1;
        if (isEarly) {
          cell.earlyMamSum += tmax;
          cell.earlyMamCnt += 1;
        } else {
          cell.lateMamSum += tmax;
          cell.lateMamCnt += 1;
        }
        const cm = cell.mamByYear.get(year);
        if (cm) {
          cm.sum += tmax;
          cm.cnt += 1;
        } else {
          cell.mamByYear.set(year, { sum: tmax, cnt: 1 });
        }
      } else if (month >= 6 && month <= 9) {
        cell.jjasSum += tmax;
        cell.jjasCnt += 1;
      }

      if (tmax >= 40) cell.ge40Days += 1;
      if (tmax >= 42) cell.ge42Days += 1;
      if (tmax > cell.peakTmax) cell.peakTmax = tmax;

      if (tmax > globalPeak.tmax) {
        globalPeak = { tmax, date: dateStr, lat, lon, region };
      }

      // Accumulate into both All India and specific region
      for (const targetReg of ['All India', region]) {
        const acc = yearAccs.get(targetReg)!;
        acc.annSum += tmax;
        acc.annCnt += 1;
        acc.monthSum[month - 1] += tmax;
        acc.monthCnt[month - 1] += 1;

        if (month === 1 || month === 2) {
          acc.jfSum += tmax;
          acc.jfCnt += 1;
        } else if (month >= 3 && month <= 5) {
          acc.mamSum += tmax;
          acc.mamCnt += 1;
          if (month === 3 || month === 4) {
            acc.marAprSum += tmax;
            acc.marAprCnt += 1;
          }
          if (month === 5) {
            acc.maySum += tmax;
            acc.mayCnt += 1;
          }
          if (tmax >= 40) acc.mamGe40Cnt += 1;
        } else if (month >= 6 && month <= 9) {
          acc.jjasSum += tmax;
          acc.jjasCnt += 1;
        } else {
          acc.ondSum += tmax;
          acc.ondCnt += 1;
        }

        if (tmax >= 40) acc.ge40Cnt += 1;
        if (tmax >= 42) acc.ge42Cnt += 1;
        if (tmax > acc.maxTmax) {
          acc.maxTmax = tmax;
          acc.maxDate = dateStr;
        }
      }
    }
  }

  const tmaxYears = tmaxFiles.map((t) => t.year);
  const minTmaxYear = tmaxYears[0];
  const maxTmaxYear = tmaxYears[tmaxYears.length - 1];

  // 3. Build imd_tmax_regional_annual_1951_2024.csv + regional warming trends
  const regionalRows: Record<string, unknown>[] = [];
  const regionalTrends: Record<string, unknown>[] = [];
  const allIndiaTmaxByYear = new Map<
    number,
    {
      ann: number;
      mam: number;
      marApr: number;
      may: number;
      jjas: number;
      mamAnom: number;
      annAnom: number;
      mamGe40Pct: number;
    }
  >();
  const nwIndiaMamByYear = new Map<number, number>();
  const centralIndiaMamByYear = new Map<number, number>();

  for (const reg of REGIONS) {
    const ym = regYearData.get(reg)!;
    // 1961-1990 WMO baseline reference
    const baseAnnVals: number[] = [];
    const baseMamVals: number[] = [];
    const baseJjasVals: number[] = [];
    for (let yr = 1961; yr <= 1990; yr++) {
      const a = ym.get(yr);
      if (!a || a.annCnt === 0) continue;
      baseAnnVals.push(a.annSum / a.annCnt);
      if (a.mamCnt > 0) baseMamVals.push(a.mamSum / a.mamCnt);
      if (a.jjasCnt > 0) baseJjasVals.push(a.jjasSum / a.jjasCnt);
    }
    const refAnn = mean(baseAnnVals) ?? 0;
    const refMam = mean(baseMamVals) ?? 0;
    const refJjas = mean(baseJjasVals) ?? 0;

    const annSeries: number[] = [];
    const mamSeries: number[] = [];
    const jjasSeries: number[] = [];
    const ge40Series: number[] = [];

    for (const yr of tmaxYears) {
      const a = ym.get(yr)!;
      const ann = a.annCnt > 0 ? a.annSum / a.annCnt : 0;
      const jf = a.jfCnt > 0 ? a.jfSum / a.jfCnt : 0;
      const mam = a.mamCnt > 0 ? a.mamSum / a.mamCnt : 0;
      const marApr = a.marAprCnt > 0 ? a.marAprSum / a.marAprCnt : 0;
      const may = a.mayCnt > 0 ? a.maySum / a.mayCnt : 0;
      const jjas = a.jjasCnt > 0 ? a.jjasSum / a.jjasCnt : 0;
      const ond = a.ondCnt > 0 ? a.ondSum / a.ondCnt : 0;
      const ge40Pct = a.annCnt > 0 ? (a.ge40Cnt / a.annCnt) * 100 : 0;
      const ge42Pct = a.annCnt > 0 ? (a.ge42Cnt / a.annCnt) * 100 : 0;
      const mamGe40Pct = a.mamCnt > 0 ? (a.mamGe40Cnt / a.mamCnt) * 100 : 0;

      annSeries.push(ann);
      mamSeries.push(mam);
      jjasSeries.push(jjas);
      ge40Series.push(mamGe40Pct);

      if (reg === 'All India') {
        allIndiaTmaxByYear.set(yr, {
          ann,
          mam,
          marApr,
          may,
          jjas,
          mamAnom: mam - refMam,
          annAnom: ann - refAnn,
          mamGe40Pct,
        });
      } else if (reg === 'Northwest India') {
        nwIndiaMamByYear.set(yr, mam - refMam);
      } else if (reg === 'Central India') {
        centralIndiaMamByYear.set(yr, mam - refMam);
      }

      const mNames = [
        'jan', 'feb', 'mar', 'apr', 'may', 'jun',
        'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
      ];
      const monthObj: Record<string, number | null> = {};
      for (let m = 0; m < 12; m++) {
        monthObj[`${mNames[m]}_tmax_c`] =
          a.monthCnt[m] > 0 ? round(a.monthSum[m] / a.monthCnt[m], 2) : null;
      }

      regionalRows.push({
        region: reg,
        year: yr,
        n_obs: a.annCnt,
        annual_tmax_c: round(ann, 3),
        annual_anom_c: round(ann - refAnn, 3),
        jf_tmax_c: round(jf, 3),
        mam_tmax_c: round(mam, 3),
        mam_anom_c: round(mam - refMam, 3),
        may_tmax_c: round(may, 3),
        jjas_tmax_c: round(jjas, 3),
        jjas_anom_c: round(jjas - refJjas, 3),
        ond_tmax_c: round(ond, 3),
        ge40_pct_annual: round(ge40Pct, 3),
        ge42_pct_annual: round(ge42Pct, 3),
        ge40_pct_mam: round(mamGe40Pct, 3),
        peak_grid_tmax_c: round(a.maxTmax, 2),
        peak_date: a.maxDate,
        ...monthObj,
      });
    }

    const mkAnn = mannKendallAndSen(tmaxYears, annSeries);
    const mkMam = mannKendallAndSen(tmaxYears, mamSeries);
    const mkJjas = mannKendallAndSen(tmaxYears, jjasSeries);
    const mkHeat = mannKendallAndSen(tmaxYears, ge40Series);

    regionalTrends.push({
      region: reg,
      n_years: tmaxYears.length,
      ref_1961_1990_ann_c: round(refAnn, 2),
      ref_1961_1990_mam_c: round(refMam, 2),
      ref_1961_1990_jjas_c: round(refJjas, 2),
      ann_sen_c_per_decade: round(mkAnn.senPerDecade, 4),
      ann_mk_z: round(mkAnn.mkZ, 3),
      ann_mk_p: round(mkAnn.mkP, 6),
      mam_sen_c_per_decade: round(mkMam.senPerDecade, 4),
      mam_mk_z: round(mkMam.mkZ, 3),
      mam_mk_p: round(mkMam.mkP, 6),
      jjas_sen_c_per_decade: round(mkJjas.senPerDecade, 4),
      jjas_mk_p: round(mkJjas.mkP, 6),
      mam_ge40_sen_pct_per_decade: round(mkHeat.senPerDecade, 3),
      mam_ge40_mk_p: round(mkHeat.mkP, 6),
    });
  }

  // 4. Build imd_tmax_grid_climatology_1951_2024.csv (1°×1° cell climatology & warming trends)
  const gridClimRows: Record<string, unknown>[] = [];
  for (const cell of cells.values()) {
    const yrs = [...cell.annualByYear.keys()].sort((a, b) => a - b);
    const annVals = yrs.map((y) => {
      const s = cell.annualByYear.get(y)!;
      return s.sum / s.cnt;
    });
    const mamYrs = [...cell.mamByYear.keys()].sort((a, b) => a - b);
    const mamVals = mamYrs.map((y) => {
      const s = cell.mamByYear.get(y)!;
      return s.sum / s.cnt;
    });
    const mkAnn = mannKendallAndSen(yrs, annVals);
    const mkMam = mannKendallAndSen(mamYrs, mamVals);

    const earlyAnn =
      cell.earlyAnnCnt > 0 ? cell.earlyAnnSum / cell.earlyAnnCnt : null;
    const lateAnn =
      cell.lateAnnCnt > 0 ? cell.lateAnnSum / cell.lateAnnCnt : null;
    const earlyMam =
      cell.earlyMamCnt > 0 ? cell.earlyMamSum / cell.earlyMamCnt : null;
    const lateMam =
      cell.lateMamCnt > 0 ? cell.lateMamSum / cell.lateMamCnt : null;

    gridClimRows.push({
      lat: cell.lat,
      lon: cell.lon,
      region: cell.region,
      n_years: yrs.length,
      mean_ann_tmax_c: round(cell.annSum / cell.annCnt, 2),
      mean_mam_tmax_c:
        cell.mamCnt > 0 ? round(cell.mamSum / cell.mamCnt, 2) : null,
      mean_jjas_tmax_c:
        cell.jjasCnt > 0 ? round(cell.jjasSum / cell.jjasCnt, 2) : null,
      shift_ann_late_minus_early_c:
        earlyAnn !== null && lateAnn !== null
          ? round(lateAnn - earlyAnn, 3)
          : null,
      shift_mam_late_minus_early_c:
        earlyMam !== null && lateMam !== null
          ? round(lateMam - earlyMam, 3)
          : null,
      ann_sen_c_per_decade: round(mkAnn.senPerDecade, 4),
      ann_mk_p: round(mkAnn.mkP, 5),
      mam_sen_c_per_decade: round(mkMam.senPerDecade, 4),
      mam_mk_p: round(mkMam.mkP, 5),
      mean_ge40_days_per_yr: round(cell.ge40Days / Math.max(1, yrs.length), 2),
      mean_ge42_days_per_yr: round(cell.ge42Days / Math.max(1, yrs.length), 2),
      peak_tmax_c: round(cell.peakTmax, 2),
    });
  }
  gridClimRows.sort(
    (a, b) => Number(a.lat) - Number(b.lat) || Number(a.lon) - Number(b.lon),
  );

  // 5. Load existing Climate Drivers (ENSO + IOD + IITM + Gridded + Onset) & Astro Features
  const driversRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(OUT_DIR, 'climate_drivers_annual_1870_2026.csv'),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;
  const driverByYear = new Map<number, Record<string, string>>();
  for (const r of driversRaw) {
    const yr = Number(r.year);
    if (Number.isFinite(yr)) driverByYear.set(yr, r);
  }

  const gridRegRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(OUT_DIR, 'imd_gridded_regional_annual.csv'),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;
  const gridRainByRegion = new Map<string, Map<number, number>>();
  for (const r of gridRegRaw) {
    const reg = (r.region ?? '').trim();
    const yr = Number(r.year);
    const anom = Number(r.anomaly_pct);
    if (!reg || !Number.isFinite(yr) || !Number.isFinite(anom)) continue;
    if (!gridRainByRegion.has(reg)) gridRainByRegion.set(reg, new Map());
    gridRainByRegion.get(reg)!.set(yr, anom);
  }

  const astroRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(OUT_DIR, 'astro_features_1871_2016.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
  const ASTRO_COLS = [
    'caitra_benefic_score',
    'mesa_time_score',
    'mesa_weekday_benefic',
    'samudra_cakra_score',
    'makara_weekday_benefic',
    'saptanadi_water_balance',
    'mars_ahead_of_sun',
    'jupiter_sidereal_sin',
    'jupiter_sidereal_cos',
    'saturn_mars_dry_naks',
    'venus_jupiter_sep_cos',
    'phalguna_rohini_yoga',
    'gs_karttika_purnima_score',
    'gs_jyestha_pratipada_score',
  ];
  const astroByYear = new Map<number, number[]>();
  for (const r of astroRaw) {
    const yr = Number(r.year);
    if (!Number.isFinite(yr)) continue;
    astroByYear.set(
      yr,
      ASTRO_COLS.map((c) => Number(r[c] ?? 0)),
    );
  }

  // 6. Build era5_equinoo_annual_1951_2026.csv
  interface EquinooAnnualRow {
    year: number;
    u10_djf_ms: number | null;
    u10_mam_ms: number | null;
    u10_may_ms: number | null;
    eqwin_djf: number | null;
    eqwin_mam: number | null;
    eqwin_apr_may: number | null;
    eqwin_may: number | null;
    eqwin_tendency_mam_minus_djf: number | null;
    eqwin_premonsoon_phase: string;
    all_india_mam_tmax_c: number | null;
    all_india_mam_tmax_anom_c: number | null;
    nw_india_mam_tmax_anom_c: number | null;
    all_india_mam_ge40_pct: number | null;
    nino34_mam: number | null;
    dmi_mam: number | null;
    gridded_all_india_jjas_anom_pct: number | null;
    iitm_all_india_jjas_anom_pct: number | null;
    kerala_onset_days_june1: number | null;
  }

  const equinooAnnual: EquinooAnnualRow[] = [];
  const eqByYear = new Map<number, EquinooAnnualRow>();

  const getEraSeason = (
    yr: number,
    months: Array<[number, number]>,
    field: 'u10' | 'eqwin',
  ): number | null => {
    const vals: number[] = [];
    for (const [dy, mo] of months) {
      const v = eraByYear.get(yr + dy)?.get(mo)?.[field];
      if (v !== undefined) vals.push(v);
    }
    return vals.length >= Math.min(2, months.length) ? mean(vals) : null;
  };

  for (let yr = 1951; yr <= 2026; yr++) {
    const u10Djf = getEraSeason(
      yr,
      [
        [-1, 12],
        [0, 1],
        [0, 2],
      ],
      'u10',
    );
    const u10Mam = getEraSeason(
      yr,
      [
        [0, 3],
        [0, 4],
        [0, 5],
      ],
      'u10',
    );
    const u10May = eraByYear.get(yr)?.get(5)?.u10 ?? null;

    const eqDjf = getEraSeason(
      yr,
      [
        [-1, 12],
        [0, 1],
        [0, 2],
      ],
      'eqwin',
    );
    const eqMam = getEraSeason(
      yr,
      [
        [0, 3],
        [0, 4],
        [0, 5],
      ],
      'eqwin',
    );
    const eqAprMay = getEraSeason(
      yr,
      [
        [0, 4],
        [0, 5],
      ],
      'eqwin',
    );
    const eqMay = eraByYear.get(yr)?.get(5)?.eqwin ?? null;
    const eqTend =
      eqMam !== null && eqDjf !== null ? eqMam - eqDjf : null;

    const eqPhase =
      eqMam === null
        ? 'Missing'
        : eqMam >= 0.5
          ? 'Positive EQUINOO'
          : eqMam <= -0.5
            ? 'Negative EQUINOO'
            : 'Neutral';

    const tm = allIndiaTmaxByYear.get(yr);
    const drv = driverByYear.get(yr);
    const parseOpt = (s?: string) => {
      if (!s || !s.trim()) return null;
      const v = Number(s);
      return Number.isFinite(v) ? v : null;
    };

    const row: EquinooAnnualRow = {
      year: yr,
      u10_djf_ms: round(u10Djf, 4),
      u10_mam_ms: round(u10Mam, 4),
      u10_may_ms: round(u10May, 4),
      eqwin_djf: round(eqDjf, 4),
      eqwin_mam: round(eqMam, 4),
      eqwin_apr_may: round(eqAprMay, 4),
      eqwin_may: round(eqMay, 4),
      eqwin_tendency_mam_minus_djf: round(eqTend, 4),
      eqwin_premonsoon_phase: eqPhase,
      all_india_mam_tmax_c: tm ? round(tm.mam, 3) : null,
      all_india_mam_tmax_anom_c: tm ? round(tm.mamAnom, 3) : null,
      nw_india_mam_tmax_anom_c:
        nwIndiaMamByYear.get(yr) !== undefined
          ? round(nwIndiaMamByYear.get(yr)!, 3)
          : null,
      all_india_mam_ge40_pct: tm ? round(tm.mamGe40Pct, 3) : null,
      nino34_mam: parseOpt(drv?.nino34_mam),
      dmi_mam: parseOpt(drv?.dmi_mam),
      gridded_all_india_jjas_anom_pct:
        gridRainByRegion.get('All India')?.get(yr) ?? null,
      iitm_all_india_jjas_anom_pct: parseOpt(drv?.iitm_all_india_anom_pct),
      kerala_onset_days_june1: parseOpt(drv?.kerala_onset_days_june1),
    };
    equinooAnnual.push(row);
    eqByYear.set(yr, row);
  }

  // 7. Correlation & Physical + Folklore Hypothesis Tests (1951–2024/2026)
  interface RawTestRow {
    test_group: string;
    predictor: string;
    target: string;
    span: string;
    n_years: number;
    pearson_r: number;
    spearman_rho: number;
    r_squared_pct: number;
    p_value: number;
    p_raw: number;
    notes: string;
  }

  const rawTests: RawTestRow[] = [];
  const addPairTest = (
    test_group: string,
    predictor: string,
    target: string,
    span: string,
    pairs: Array<[number, number]>,
    notes: string,
  ) => {
    const xs = pairs.map((p) => p[0]);
    const ys = pairs.map((p) => p[1]);
    const r = pearsonR(xs, ys);
    const rho = spearmanRho(xs, ys);
    const p = corrPValue(r, pairs.length);
    rawTests.push({
      test_group,
      predictor,
      target,
      span,
      n_years: pairs.length,
      pearson_r: Number(r.toFixed(4)),
      spearman_rho: Number(rho.toFixed(4)),
      r_squared_pct: Number((r * r * 100).toFixed(2)),
      p_value: Number(p.toFixed(6)),
      p_raw: p,
      notes,
    });
  };

  const predSpecs: Array<{
    group: string;
    label: string;
    getter: (r: EquinooAnnualRow) => number | null;
    note: string;
  }> = [
    {
      group: 'ERA5 EQUINOO (Pre-Monsoon)',
      label: 'EQWIN (MAM Mean)',
      getter: (r) => r.eqwin_mam,
      note: 'Pre-monsoon Central Equatorial Indian Ocean zonal wind index',
    },
    {
      group: 'ERA5 EQUINOO (Pre-Monsoon)',
      label: 'EQWIN (May)',
      getter: (r) => r.eqwin_may,
      note: 'Immediate pre-onset equatorial Indian Ocean convection trigger',
    },
    {
      group: 'ERA5 EQUINOO (Pre-Monsoon)',
      label: 'EQWIN (Apr–May)',
      getter: (r) => r.eqwin_apr_may,
      note: 'Late pre-monsoon EQWIN build-up',
    },
    {
      group: 'ERA5 EQUINOO (Pre-Monsoon)',
      label: 'EQWIN (MAM−DJF Tendency)',
      getter: (r) => r.eqwin_tendency_mam_minus_djf,
      note: 'Spring EQUINOO transition from winter baseline',
    },
    {
      group: 'IMD 1°×1° Tmax (Pre-Monsoon)',
      label: 'All-India MAM Tmax Anomaly (°C)',
      getter: (r) => r.all_india_mam_tmax_anom_c,
      note: 'Tests pre-monsoon land heating / folklore heat-monsoon claim',
    },
    {
      group: 'IMD 1°×1° Tmax (Pre-Monsoon)',
      label: 'Northwest India MAM Tmax Anomaly (°C)',
      getter: (r) => r.nw_india_mam_tmax_anom_c,
      note: 'Heat-low region pre-monsoon thermal contrast',
    },
    {
      group: 'IMD 1°×1° Tmax (Pre-Monsoon)',
      label: 'All-India MAM Heatwave Extent (≥40°C %)',
      getter: (r) => r.all_india_mam_ge40_pct,
      note: 'Tests classical/folk claim that intense pre-monsoon heat brings abundant rain',
    },
    {
      group: 'IMD 1°×1° Tmax (Pre-Monsoon)',
      label: 'All-India May Tmax (°C)',
      getter: (r) => allIndiaTmaxByYear.get(r.year)?.may ?? null,
      note: 'Jyeṣṭha / May peak heat prior to monsoon onset',
    },
    {
      group: 'IMD 1°×1° Tmax (Pre-Monsoon)',
      label: 'Central India MAM Tmax Anomaly (°C)',
      getter: (r) => centralIndiaMamByYear.get(r.year) ?? null,
      note: 'Core monsoon zone pre-monsoon surface warming',
    },
  ];

  // Targets: IMD 0.25° Gridded All-India & Regional JJAS, IITM All-India JJAS, Kerala Onset
  for (const ps of predSpecs) {
    const pGridAll: Array<[number, number]> = [];
    const pIitmAll: Array<[number, number]> = [];
    const pOnset: Array<[number, number]> = [];
    for (const r of equinooAnnual) {
      const xv = ps.getter(r);
      if (xv === null) continue;
      if (r.gridded_all_india_jjas_anom_pct !== null) {
        pGridAll.push([xv, r.gridded_all_india_jjas_anom_pct]);
      }
      if (r.iitm_all_india_jjas_anom_pct !== null) {
        pIitmAll.push([xv, r.iitm_all_india_jjas_anom_pct]);
      }
      if (r.kerala_onset_days_june1 !== null) {
        pOnset.push([xv, r.kerala_onset_days_june1]);
      }
    }
    addPairTest(
      ps.group,
      ps.label,
      'IMD 0.25° Gridded All-India JJAS (%)',
      '1951–2024',
      pGridAll,
      ps.note,
    );
    addPairTest(
      ps.group,
      ps.label,
      'IITM All-India JJAS (%)',
      '1951–2016',
      pIitmAll,
      ps.note,
    );
    addPairTest(
      ps.group,
      ps.label,
      'IMD Kerala Monsoon Onset (days from 1 Jun)',
      '1951–2026',
      pOnset,
      ps.note,
    );
  }

  // Also test All-India JJAS Tmax vs JJAS Rainfall (concurrent land-surface cloud-cooling coupling!)
  const jjasCouplingPairs: Array<[number, number]> = [];
  for (const yr of tmaxYears) {
    const tm = allIndiaTmaxByYear.get(yr);
    const rf = gridRainByRegion.get('All India')?.get(yr);
    if (tm && rf !== undefined) jjasCouplingPairs.push([tm.jjas, rf]);
  }
  addPairTest(
    'IMD 1°×1° Tmax (Concurrent JJAS)',
    'All-India JJAS Tmax (°C)',
    'IMD 0.25° Gridded All-India JJAS (%)',
    '1951–2024',
    jjasCouplingPairs,
    'Physical cloud-cover & soil-moisture evaporative cooling during wet monsoons',
  );

  // Regional Gridded JJAS vs NW/Central/All-India MAM Tmax and EQWIN May
  for (const reg of [
    'Northwest India',
    'Central India',
    'East & Northeast India',
    'South Peninsula',
  ]) {
    const gMap = gridRainByRegion.get(reg);
    if (!gMap) continue;
    const eqMayPairs: Array<[number, number]> = [];
    const tmaxMamPairs: Array<[number, number]> = [];
    for (const r of equinooAnnual) {
      const yv = gMap.get(r.year);
      if (yv === undefined) continue;
      if (r.eqwin_may !== null) eqMayPairs.push([r.eqwin_may, yv]);
      if (r.all_india_mam_tmax_anom_c !== null) {
        tmaxMamPairs.push([r.all_india_mam_tmax_anom_c, yv]);
      }
    }
    addPairTest(
      'ERA5 EQUINOO (Regional)',
      'EQWIN (May)',
      `IMD 0.25° Gridded ${reg} JJAS (%)`,
      '1951–2024',
      eqMayPairs,
      'Regional monsoon rainfall sensitivity to May EQWIN',
    );
    addPairTest(
      'IMD 1°×1° Tmax (Regional)',
      'All-India MAM Tmax Anomaly (°C)',
      `IMD 0.25° Gridded ${reg} JJAS (%)`,
      '1951–2024',
      tmaxMamPairs,
      'Regional monsoon rainfall sensitivity to pre-monsoon Tmax',
    );
  }

  const qValues = benjaminiHochberg(rawTests.map((t) => t.p_raw));
  const testsOut = rawTests.map((t, i) => {
    const { p_raw: _drop, ...rest } = t;
    const q = qValues[i];
    return {
      ...rest,
      bh_fdr_q: Number(q.toFixed(5)),
      significant_fdr_005: q < 0.05 ? 'Yes' : 'No',
    };
  });

  // 8. Expanding-Origin Cross-Validation (1975–2016 & 1996–2016):
  //    ENSO+IOD vs +EQUINOO vs +IMD Tmax vs +14 Traditional Knowledge Rules
  interface CvRow {
    year: number;
    y: number;
    ensoIod: number[];
    eqwin: number[];
    tmax: number[];
    astro: number[];
  }
  const cvRows: CvRow[] = [];
  for (let yr = 1952; yr <= 2016; yr++) {
    const drv = driverByYear.get(yr);
    const eq = eqByYear.get(yr);
    const tm = allIndiaTmaxByYear.get(yr);
    const nw = nwIndiaMamByYear.get(yr);
    const ce = centralIndiaMamByYear.get(yr);
    const ast = astroByYear.get(yr);
    const y = gridRainByRegion.get('All India')?.get(yr);
    if (
      !drv ||
      !eq ||
      !tm ||
      nw === undefined ||
      ce === undefined ||
      !ast ||
      y === undefined ||
      eq.eqwin_djf === null ||
      eq.eqwin_mam === null ||
      eq.eqwin_may === null ||
      eq.eqwin_tendency_mam_minus_djf === null
    ) {
      continue;
    }
    const nDjf = Number(drv.nino34_djf);
    const nMam = Number(drv.nino34_mam);
    const nMay = Number(drv.nino34_may);
    const nTend = Number(drv.nino34_tendency);
    const dDjf = Number(drv.dmi_djf);
    const dMam = Number(drv.dmi_mam);
    const dMay = Number(drv.dmi_may);
    const dTend = Number(drv.dmi_tendency);
    if (
      ![nDjf, nMam, nMay, nTend, dDjf, dMam, dMay, dTend].every(Number.isFinite)
    ) {
      continue;
    }

    cvRows.push({
      year: yr,
      y,
      ensoIod: [nDjf, nMam, nMay, nTend, dDjf, dMam, dMay, dTend],
      eqwin: [
        eq.eqwin_djf,
        eq.eqwin_mam,
        eq.eqwin_may,
        eq.eqwin_tendency_mam_minus_djf,
      ],
      tmax: [tm.mamAnom, tm.may, tm.mamGe40Pct, nw, ce],
      astro: ast,
    });
  }

  const ablationSummary: Record<string, unknown>[] = [];
  const cvSpecs: Array<{
    id: string;
    label: string;
    lambda: number;
    getX: (r: CvRow) => number[];
  }> = [
    { id: 'CLIM', label: 'Climatology Baseline', lambda: 1, getX: () => [] },
    {
      id: 'ASTRO-ONLY',
      label: 'Traditional Knowledge Only (14 Rules)',
      lambda: 40,
      getX: (r) => r.astro,
    },
    {
      id: 'PHYS-ENSO-IOD',
      label: 'Pre-31-May ENSO + IOD',
      lambda: 25,
      getX: (r) => r.ensoIod,
    },
    {
      id: 'PHYS-ENSO-IOD-EQWIN',
      label: 'Pre-31-May ENSO + IOD + ERA5 EQUINOO',
      lambda: 30,
      getX: (r) => [...r.ensoIod, ...r.eqwin],
    },
    {
      id: 'PHYS-FULL-OCEAN-LAND',
      label: 'Pre-31-May ENSO + IOD + EQUINOO + IMD Tmax',
      lambda: 35,
      getX: (r) => [...r.ensoIod, ...r.eqwin, ...r.tmax],
    },
    {
      id: 'PHYS-FULL-PLUS-TK',
      label: 'Full Physical (ENSO+IOD+EQUINOO+Tmax) + 14 TK Rules',
      lambda: 45,
      getX: (r) => [...r.ensoIod, ...r.eqwin, ...r.tmax, ...r.astro],
    },
  ];

  for (const win of [
    { label: 'Expanding CV (1975–2016)', start: 1975, end: 2016 },
    { label: 'Holdout (1996–2016)', start: 1996, end: 2016 },
  ]) {
    const testRows = cvRows.filter(
      (r) => r.year >= win.start && r.year <= win.end,
    );
    const actual = testRows.map((r) => r.y);
    for (const sp of cvSpecs) {
      const preds: number[] = [];
      for (const tr of testRows) {
        const train = cvRows.filter((r) => r.year < tr.year);
        if (sp.id === 'CLIM') {
          preds.push(mean(train.map((r) => r.y)) ?? 0);
        } else {
          const fitted = fitRidge(
            train.map((r) => sp.getX(r)),
            train.map((r) => r.y),
            sp.lambda,
          );
          preds.push(fitted.predict(sp.getX(tr)));
        }
      }
      const ev = evalPredictions(actual, preds);
      ablationSummary.push({
        window: win.label,
        model_id: sp.id,
        model_label: sp.label,
        n_test_years: actual.length,
        mae_pct: Number(ev.mae.toFixed(2)),
        rmse_pct: Number(ev.rmse.toFixed(2)),
        pearson_r: Number(ev.r.toFixed(3)),
        msess_vs_clim: Number(ev.msess.toFixed(3)),
      });
    }
  }

  // 9. Write all permanent outputs into public/assets/aistudio/
  fs.writeFileSync(
    path.join(OUT_DIR, 'era5_equinoo_annual_1951_2026.csv'),
    toCsv(
      Object.keys(equinooAnnual[0]),
      equinooAnnual.map((r) => ({ ...r })),
    ),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_tmax_regional_annual_1951_2024.csv'),
    toCsv(Object.keys(regionalRows[0]), regionalRows),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_tmax_grid_climatology_1951_2024.csv'),
    toCsv(Object.keys(gridClimRows[0]), gridClimRows),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'equinoo_tmax_monsoon_tests.csv'),
    toCsv(Object.keys(testsOut[0]), testsOut),
  );

  // Hottest All-India year & MAM year
  const allIndiaRows = regionalRows.filter((r) => r.region === 'All India');
  const hottestAnn = [...allIndiaRows].sort(
    (a, b) => Number(b.annual_tmax_c) - Number(a.annual_tmax_c),
  )[0];
  const hottestMam = [...allIndiaRows].sort(
    (a, b) => Number(b.mam_tmax_c) - Number(a.mam_tmax_c),
  )[0];

  const audit = {
    generated_at: new Date().toISOString(),
    era5_equinoo: {
      source_file: 'ERA5_EQUINOO_EQWIN_1951_2026.csv',
      year_span: '1951–2026',
      n_years: equinooAnnual.length,
      valid_monthly_rows: eraValidRows,
      dropped_empty_rows: eraDroppedEmptyRows,
      months_covered: ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May'],
      timing: '100% Causal Pre-Monsoon (DJF + MAM + May)',
    },
    imd_tmax: {
      source_files_count: tmaxFiles.length,
      year_span: `${minTmaxYear}–${maxTmaxYear}`,
      total_daily_grid_observations: totalTmaxRows,
      unique_1deg_grid_cells: cells.size,
      peak_grid_tmax: globalPeak,
      hottest_all_india_annual_year: hottestAnn?.year ?? null,
      hottest_all_india_annual_tmax_c: hottestAnn?.annual_tmax_c ?? null,
      hottest_all_india_mam_year: hottestMam?.year ?? null,
      hottest_all_india_mam_tmax_c: hottestMam?.mam_tmax_c ?? null,
      regional_trends: regionalTrends,
    },
    ablation_summary: ablationSummary,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_tmax_equinoo_audit.json'),
    JSON.stringify(audit, null, 2),
  );

  console.log('=== ERA5 EQUINOO (1951–2026) & IMD 1°×1° Tmax (1951–2024) Pipeline Complete ===');
  console.log(`Scanned ${tmaxFiles.length} Tmax files (${totalTmaxRows.toLocaleString()} daily grid obs across ${cells.size} 1°×1° cells)`);
  console.log(`ERA5 EQUINOO: ${eraValidRows} valid monthly rows (dropped ${eraDroppedEmptyRows} blank rows)`);
  console.log('\n--- IMD 1°×1° Tmax Regional Warming Trends (1951–2024) ---');
  console.table(regionalTrends);
  console.log('\n--- Key Physical & Folklore Correlations (BH-FDR Adjusted) ---');
  console.table(
    testsOut.filter(
      (t) =>
        String(t.target).includes('All-India JJAS') ||
        String(t.target).includes('Kerala') ||
        t.significant_fdr_005 === 'Yes',
    ),
  );
  console.log('\n--- Expanding-Origin Ablation (ENSO+IOD vs +EQUINOO vs +Tmax vs +14 TK Rules) ---');
  console.table(ablationSummary);
}

main();
