/**
 * Integrated IMD 1°×1° Daily Tmin & Paired Tmax/DTR (1951–2024)
 * + High-Precision Sidereal Ephemeris Annual & Daily Features (1901–2026)
 *
 * Reads:
 *  - data/gridded_imd/imd_tmin_1deg_1951.csv .. imd_tmin_1deg_2024.csv (74 files)
 *  - data/gridded_imd/imd_tmax/IMD_tmax_1951.csv .. IMD_tmax_2024.csv (74 files, paired for DTR & Tmean)
 *  - data/gridded_imd/astro_features_annual_1901_2026.csv (126 years)
 *  - data/gridded_imd/astro_features_daily_1901_2026.csv (46,021 days)
 *  - public/assets/aistudio/imd_gridded_regional_annual.csv (1901–2024 All-India & 5 regions JJAS)
 *  - public/assets/aistudio/imd_kerala_onset_1870_2026.csv (1870–2026 IMD Kerala Onset)
 *  - public/assets/aistudio/physical_indices_snow_annual_1951_2026.csv (ENSO, SOI, IOD, EQUINOO, Snow)
 *  - public/assets/aistudio/imd_indore_daily_composite.csv (2020–2026 Daily Indore 8-Station Rain)
 *
 * Outputs permanently in public/assets/aistudio/:
 *  1. imd_tmin_dtr_regional_annual_1951_2024.csv
 *  2. imd_tmin_dtr_grid_climatology_1951_2024.csv
 *  3. imd_tmin_dtr_monsoon_tests.csv
 *  4. astro_1901_2026_integrated_tests.csv
 *  5. astro_1901_2026_rashi_samvatsara_profile.csv
 *  6. tmin_dtr_astro_ablation_1952_2024.csv
 *  7. tmin_dtr_astro_1901_2026_audit.json
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const RAW_DIR = path.resolve('data/gridded_imd');
const TMAX_SUBDIR = path.resolve('data/gridded_imd/imd_tmax');
const OUT_DIR = path.resolve('public/assets/aistudio');

const DEG2RAD = Math.PI / 180;

const REGIONS = [
  'All India',
  'Northwest India',
  'Central India',
  'East & Northeast India',
  'South Peninsula',
  'West Coast & Ghats',
] as const;

const RASHI_NAMES = [
  'Meṣa (Aries)',
  'Vṛṣabha (Taurus)',
  'Mithuna (Gemini)',
  'Karkaṭa (Cancer)',
  'Siṃha (Leo)',
  'Kanyā (Virgo)',
  'Tulā (Libra)',
  'Vṛścika (Scorpio)',
  'Dhanu (Sagittarius)',
  'Makara (Capricorn)',
  'Kumbha (Aquarius)',
  'Mīna (Pisces)',
] as const;

// 1-indexed nakshatra sets matching astro_features_daily_1901_2026.csv (1=Ashwini .. 27=Revati)
const WATERY_NAKS_1IDX = new Set([7, 8, 9, 10, 11, 12, 21, 22, 23, 24, 25]); // Punarvasu, Pushya, Ashlesha, Magha, P.Phalguni, U.Phalguni, U.Ashadha, Shravana, Dhanishtha, Shatabhisha, P.Bhadrapada (Saptanadi watery)
const FIERY_DRY_NAKS_1IDX = new Set([1, 2, 3, 4, 5, 14, 15, 16, 17, 18, 19, 27]); // Saptanadi dry/wind/fire
const CLASSIC_DRY_NAKS_1IDX = new Set([4, 6, 10, 15, 19, 23]); // Rohini, Ardra, Magha, Svati, Mula, Dhanishtha (KP/BS dry/malefic)
const WATERY_RASHIS = new Set([4, 8, 12]); // Cancer, Scorpio, Pisces
const FIERY_RASHIS = new Set([1, 5, 9]); // Aries, Leo, Sagittarius

function classifyImdRegion(lat: number, lon: number): string {
  if (lat <= 18.5 && lon <= 76.5) return 'West Coast & Ghats';
  if (lat <= 18.5) return 'South Peninsula';
  if (lon >= 84.5 && lat >= 18.5) return 'East & Northeast India';
  if (lat >= 25.5 && lon <= 80.5) return 'Northwest India';
  return 'Central India';
}

function norm360(deg: number): number {
  const x = deg % 360;
  return x < 0 ? x + 360 : x;
}

function angDist(a: number, b: number): number {
  const d = Math.abs(norm360(a - b));
  return d > 180 ? 360 - d : d;
}

function naks1Idx(deg: number): number {
  return (Math.floor(norm360(deg) / (360 / 27)) % 27) + 1;
}

function mean(arr: number[]): number | null {
  if (arr.length === 0) return null;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

function std(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr)!;
  let s = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - m;
    s += d * d;
  }
  return Math.sqrt(s / (arr.length - 1));
}

function round(v: number | null, d = 3): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  const p = 10 ** d;
  return Math.round(v * p) / p;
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

function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zz = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (zz + i);
  const t = zz + g + 0.5;
  return (
    0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x)
  );
}

function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-12;
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function betainc(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function tTestPValue(tAbs: number, df: number): number {
  if (df <= 0 || !Number.isFinite(tAbs)) return 1;
  const x = df / (df + tAbs * tAbs);
  return Math.min(1, Math.max(0, betainc(df / 2, 0.5, x)));
}

function fTestPValue(fStat: number, df1: number, df2: number): number {
  if (df1 <= 0 || df2 <= 0 || !Number.isFinite(fStat) || fStat <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  return Math.min(1, Math.max(0, betainc(df2 / 2, df1 / 2, x)));
}

function pearson(xs: number[], ys: number[]): { r: number; p: number; n: number } {
  const n = xs.length;
  if (n < 4) return { r: 0, p: 1, n };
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
  const denom = Math.sqrt(dx * dy);
  if (denom < 1e-12) return { r: 0, p: 1, n };
  const r = Math.max(-1, Math.min(1, num / denom));
  if (Math.abs(r) >= 0.999999) return { r, p: 0, n };
  const t = Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r));
  return { r, p: tTestPValue(t, n - 2), n };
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

function spearman(xs: number[], ys: number[]): number {
  if (xs.length < 4) return 0;
  return pearson(rankArray(xs), rankArray(ys)).r;
}

function oneWayAnova(groups: number[][]): { fStat: number; pVal: number; etaSq: number } {
  const nonEmpty = groups.filter((g) => g.length > 0);
  const k = nonEmpty.length;
  const all = nonEmpty.flat();
  const N = all.length;
  if (k < 2 || N <= k) return { fStat: 0, pVal: 1, etaSq: 0 };
  const grandMean = mean(all)!;
  let ssBetween = 0;
  let ssWithin = 0;
  for (const g of nonEmpty) {
    const gm = mean(g)!;
    ssBetween += g.length * (gm - grandMean) ** 2;
    for (const v of g) ssWithin += (v - gm) ** 2;
  }
  const ssTotal = ssBetween + ssWithin;
  if (ssWithin < 1e-12) return { fStat: 0, pVal: 1, etaSq: 0 };
  const df1 = k - 1;
  const df2 = N - k;
  const fStat = (ssBetween / df1) / (ssWithin / df2);
  return {
    fStat,
    pVal: fTestPValue(fStat, df1, df2),
    etaSq: ssTotal > 1e-12 ? ssBetween / ssTotal : 0,
  };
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
  if (n < 5) return { senPerDecade: 0, mkZ: 0, mkP: 1 };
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

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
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

function ridgePredict(
  Xtrain: number[][],
  ytrain: number[],
  xtest: number[],
  lambda: number,
): number {
  const n = Xtrain.length;
  const p = Xtrain[0]?.length ?? 0;
  const yMean = mean(ytrain) ?? 0;
  if (p === 0 || n < 5) return yMean;
  const colMeans = Array.from({ length: p }, (_, j) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Xtrain[i][j];
    return s / n;
  });
  const colStds = Array.from({ length: p }, (_, j) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = Xtrain[i][j] - colMeans[j];
      v += d * d;
    }
    const s = Math.sqrt(v / Math.max(1, n));
    return s > 1e-9 ? s : 1;
  });

  const Z = Xtrain.map((row) =>
    row.map((v, j) => (v - colMeans[j]) / colStds[j]),
  );
  const zTest = xtest.map((v, j) => (v - colMeans[j]) / colStds[j]);

  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const yc = ytrain[i] - yMean;
    for (let j = 0; j < p; j++) {
      Xty[j] += Z[i][j] * yc;
      for (let k = j; k < p; k++) XtX[j][k] += Z[i][j] * Z[i][k];
    }
  }
  for (let j = 0; j < p; j++) {
    XtX[j][j] += lambda;
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
  }
  const beta = solveLinear(XtX, Xty);
  let pred = yMean;
  for (let j = 0; j < p; j++) pred += beta[j] * zTest[j];
  return pred;
}

function evalPredictions(actual: number[], pred: number[]) {
  const n = actual.length;
  let absSum = 0;
  let sqSum = 0;
  let climSq = 0;
  const mAct = mean(actual) ?? 0;
  for (let i = 0; i < n; i++) {
    const e = pred[i] - actual[i];
    absSum += Math.abs(e);
    sqSum += e * e;
    climSq += (actual[i] - mAct) * (actual[i] - mAct);
  }
  return {
    mae: absSum / Math.max(1, n),
    rmse: Math.sqrt(sqSum / Math.max(1, n)),
    msess: climSq > 1e-12 ? 1 - sqSum / climSq : 0,
    r: pearson(actual, pred).r,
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

function evalMaskDiff(mask: Int8Array, values: Float64Array, shift = 0) {
  const n = values.length;
  let s1 = 0;
  let c1 = 0;
  let s0 = 0;
  let c0 = 0;
  for (let i = 0; i < n; i++) {
    const m = mask[(i + shift) % n];
    if (m === 1) {
      s1 += values[i];
      c1 += 1;
    } else if (m === 0) {
      s0 += values[i];
      c0 += 1;
    }
  }
  const m1 = c1 > 0 ? s1 / c1 : 0;
  const m0 = c0 > 0 ? s0 / c0 : 0;
  return { m1, m0, diff: m1 - m0, c1, c0 };
}

function runCircularBlockTest(
  mask: Int8Array,
  values: Float64Array,
  blockL: number,
  nPerm: number,
  nBoot: number,
  minShift: number,
  rng: () => number,
) {
  const n = values.length;
  const obs = evalMaskDiff(mask, values, 0);
  if (obs.c1 < 5 || obs.c0 < 5 || n <= minShift * 2 + 2) {
    return {
      ...obs,
      ciLo: 0,
      ciHi: 0,
      permP: 1,
    };
  }
  let geCount = 0;
  const span = Math.max(1, n - 2 * minShift);
  for (let p = 0; p < nPerm; p++) {
    const shift = minShift + Math.floor(rng() * span);
    const perm = evalMaskDiff(mask, values, shift);
    if (Math.abs(perm.diff) >= Math.abs(obs.diff) - 1e-12) geCount += 1;
  }
  const permP = (geCount + 1) / (nPerm + 1);

  const nBlocks = Math.ceil(n / blockL);
  const bootDiffs: number[] = [];
  for (let b = 0; b < nBoot; b++) {
    let s1 = 0;
    let c1 = 0;
    let s0 = 0;
    let c0 = 0;
    for (let bk = 0; bk < nBlocks; bk++) {
      const st = Math.floor(rng() * n);
      for (let k = 0; k < blockL; k++) {
        const idx = (st + k) % n;
        const m = mask[idx];
        if (m === 1) {
          s1 += values[idx];
          c1 += 1;
        } else if (m === 0) {
          s0 += values[idx];
          c0 += 1;
        }
      }
    }
    bootDiffs.push((c1 > 0 ? s1 / c1 : 0) - (c0 > 0 ? s0 / c0 : 0));
  }
  bootDiffs.sort((a, b) => a - b);
  return {
    ...obs,
    ciLo: bootDiffs[Math.floor(nBoot * 0.025)],
    ciHi: bootDiffs[Math.floor(nBoot * 0.975)],
    permP,
  };
}

function dayOfYearFromDate(year: number, month: number, day: number): number {
  const d0 = Date.UTC(year, 0, 1);
  const d1 = Date.UTC(year, month - 1, day);
  return Math.floor((d1 - d0) / 86400000) + 1;
}

function main() {
  console.log('=== Step 1: Scanning IMD 1°×1° Daily Tmin (1951–2024) + Paired Tmax (DTR/Tmean) ===');

  // Discover all imd_tmin_1deg_YYYY.csv files
  const tminFiles: Array<{ year: number; tminPath: string; tmaxPath: string | null }> = [];
  for (const entry of fs.readdirSync(RAW_DIR)) {
    const m = entry.match(/^imd_tmin_1deg_(\d{4})\.csv$/i);
    if (!m) continue;
    const year = Number(m[1]);
    const tmaxCandidate1 = path.join(TMAX_SUBDIR, `IMD_tmax_${year}.csv`);
    const tmaxCandidate2 = path.join(RAW_DIR, `IMD_tmax_${year}.csv`);
    const tmaxPath = fs.existsSync(tmaxCandidate1)
      ? tmaxCandidate1
      : fs.existsSync(tmaxCandidate2)
        ? tmaxCandidate2
        : null;
    tminFiles.push({ year, tminPath: path.join(RAW_DIR, entry), tmaxPath });
  }
  tminFiles.sort((a, b) => a.year - b.year);
  if (tminFiles.length === 0) {
    throw new Error('No imd_tmin_1deg_YYYY.csv files found in data/gridded_imd/.');
  }

  interface RegionYearThermal {
    tminAnnSum: number;
    tminAnnCnt: number;
    tminJfSum: number;
    tminJfCnt: number;
    tminMamSum: number;
    tminMamCnt: number;
    tminMaySum: number;
    tminMayCnt: number;
    tminJjasSum: number;
    tminJjasCnt: number;
    tminOndSum: number;
    tminOndCnt: number;
    tmeanAnnSum: number;
    tmeanAnnCnt: number;
    tmeanMamSum: number;
    tmeanMamCnt: number;
    tmeanJjasSum: number;
    tmeanJjasCnt: number;
    dtrAnnSum: number;
    dtrAnnCnt: number;
    dtrJfSum: number;
    dtrJfCnt: number;
    dtrMamSum: number;
    dtrMamCnt: number;
    dtrMaySum: number;
    dtrMayCnt: number;
    dtrJjasSum: number;
    dtrJjasCnt: number;
    dtrOndSum: number;
    dtrOndCnt: number;
    warmNight25Ann: number;
    warmNight25Mam: number;
    warmNight25Jjas: number;
    tropNight28Mam: number;
    coldNight10Jf: number;
    minTmin: number;
    minDate: string;
    maxTmin: number;
    maxTminDate: string;
  }

  const createRegThermal = (): RegionYearThermal => ({
    tminAnnSum: 0,
    tminAnnCnt: 0,
    tminJfSum: 0,
    tminJfCnt: 0,
    tminMamSum: 0,
    tminMamCnt: 0,
    tminMaySum: 0,
    tminMayCnt: 0,
    tminJjasSum: 0,
    tminJjasCnt: 0,
    tminOndSum: 0,
    tminOndCnt: 0,
    tmeanAnnSum: 0,
    tmeanAnnCnt: 0,
    tmeanMamSum: 0,
    tmeanMamCnt: 0,
    tmeanJjasSum: 0,
    tmeanJjasCnt: 0,
    dtrAnnSum: 0,
    dtrAnnCnt: 0,
    dtrJfSum: 0,
    dtrJfCnt: 0,
    dtrMamSum: 0,
    dtrMamCnt: 0,
    dtrMaySum: 0,
    dtrMayCnt: 0,
    dtrJjasSum: 0,
    dtrJjasCnt: 0,
    dtrOndSum: 0,
    dtrOndCnt: 0,
    warmNight25Ann: 0,
    warmNight25Mam: 0,
    warmNight25Jjas: 0,
    tropNight28Mam: 0,
    coldNight10Jf: 0,
    minTmin: 999,
    minDate: '',
    maxTmin: -999,
    maxTminDate: '',
  });

  interface CellThermal {
    lat: number;
    lon: number;
    region: string;
    tminAnnSum: number;
    tminAnnCnt: number;
    tminMamSum: number;
    tminMamCnt: number;
    tminJjasSum: number;
    tminJjasCnt: number;
    dtrAnnSum: number;
    dtrAnnCnt: number;
    dtrMamSum: number;
    dtrMamCnt: number;
    dtrJjasSum: number;
    dtrJjasCnt: number;
    tmeanAnnSum: number;
    tmeanAnnCnt: number;
    warmNight25Days: number;
    coldNight10Days: number;
    tminByYear: Map<number, { sum: number; cnt: number }>;
    dtrByYear: Map<number, { sum: number; cnt: number }>;
  }

  interface DailyAllIndiaThermal {
    date: string;
    year: number;
    month: number;
    day: number;
    doy: number;
    tmin: number;
    tmax: number | null;
    tmean: number | null;
    dtr: number | null;
    warmNight25Pct: number;
  }

  const cells = new Map<string, CellThermal>();
  const regYearMap = new Map<string, Map<number, RegionYearThermal>>();
  for (const reg of REGIONS) regYearMap.set(reg, new Map());
  const dailyAllIndia = new Map<string, DailyAllIndiaThermal>();

  let totalTminRows = 0;
  let totalPairedDtrRows = 0;
  let globalLowestTmin = { tmin: 999, date: '', lat: 0, lon: 0, region: '' };
  let globalHighestTmin = { tmin: -999, date: '', lat: 0, lon: 0, region: '' };

  for (const { year, tminPath, tmaxPath } of tminFiles) {
    const yearAccs = new Map<string, RegionYearThermal>();
    for (const reg of REGIONS) {
      const acc = createRegThermal();
      yearAccs.set(reg, acc);
      regYearMap.get(reg)!.set(year, acc);
    }

    // Load paired Tmax for this year into a fast Map<string, number> keyed by "YYYY-MM-DD|lat|lon"
    const tmaxLookup = new Map<string, number>();
    if (tmaxPath) {
      const rawTmax = fs.readFileSync(tmaxPath, 'utf8');
      const tmaxLines = rawTmax.split(/\r?\n/);
      for (let i = 1; i < tmaxLines.length; i++) {
        const line = tmaxLines[i];
        if (!line) continue;
        const c1 = line.indexOf(',');
        const c2 = line.indexOf(',', c1 + 1);
        const c3 = line.indexOf(',', c2 + 1);
        if (c1 < 0 || c2 < 0 || c3 < 0) continue;
        const tmax = Number(line.slice(c3 + 1));
        if (!Number.isFinite(tmax) || tmax < -50 || tmax > 60) continue;
        tmaxLookup.set(line.slice(0, c3), tmax);
      }
    }

    const dayAcc = new Map<
      string,
      {
        month: number;
        day: number;
        tminSum: number;
        tminCnt: number;
        tmaxSum: number;
        tmaxCnt: number;
        dtrSum: number;
        dtrCnt: number;
        warm25: number;
      }
    >();

    const rawTmin = fs.readFileSync(tminPath, 'utf8');
    const lines = rawTmin.split(/\r?\n/);

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const c1 = line.indexOf(',');
      const c2 = line.indexOf(',', c1 + 1);
      const c3 = line.indexOf(',', c2 + 1);
      if (c1 < 0 || c2 < 0 || c3 < 0) continue;

      const dateStr = line.slice(0, c1);
      const month = Number(dateStr.slice(5, 7));
      const day = Number(dateStr.slice(8, 10));
      const lat = Number(line.slice(c1 + 1, c2));
      const lon = Number(line.slice(c2 + 1, c3));
      const tmin = Number(line.slice(c3 + 1));

      if (
        !Number.isFinite(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isFinite(tmin) ||
        tmin < -50 ||
        tmin > 50
      ) {
        continue;
      }

      totalTminRows += 1;
      const keyPrefix = line.slice(0, c3);
      const tmaxVal = tmaxLookup.get(keyPrefix);
      const hasPair =
        tmaxVal !== undefined && tmaxVal >= tmin && tmaxVal - tmin <= 45;
      const dtrVal = hasPair ? tmaxVal! - tmin : null;
      const tmeanVal = hasPair ? 0.5 * (tmaxVal! + tmin) : null;
      if (hasPair) totalPairedDtrRows += 1;

      const region = classifyImdRegion(lat, lon);
      const cellKey = `${lat.toFixed(1)},${lon.toFixed(1)}`;
      let cell = cells.get(cellKey);
      if (!cell) {
        cell = {
          lat,
          lon,
          region,
          tminAnnSum: 0,
          tminAnnCnt: 0,
          tminMamSum: 0,
          tminMamCnt: 0,
          tminJjasSum: 0,
          tminJjasCnt: 0,
          dtrAnnSum: 0,
          dtrAnnCnt: 0,
          dtrMamSum: 0,
          dtrMamCnt: 0,
          dtrJjasSum: 0,
          dtrJjasCnt: 0,
          tmeanAnnSum: 0,
          tmeanAnnCnt: 0,
          warmNight25Days: 0,
          coldNight10Days: 0,
          tminByYear: new Map(),
          dtrByYear: new Map(),
        };
        cells.set(cellKey, cell);
      }

      cell.tminAnnSum += tmin;
      cell.tminAnnCnt += 1;
      const cy = cell.tminByYear.get(year);
      if (cy) {
        cy.sum += tmin;
        cy.cnt += 1;
      } else {
        cell.tminByYear.set(year, { sum: tmin, cnt: 1 });
      }

      if (hasPair) {
        cell.dtrAnnSum += dtrVal!;
        cell.dtrAnnCnt += 1;
        cell.tmeanAnnSum += tmeanVal!;
        cell.tmeanAnnCnt += 1;
        const cd = cell.dtrByYear.get(year);
        if (cd) {
          cd.sum += dtrVal!;
          cd.cnt += 1;
        } else {
          cell.dtrByYear.set(year, { sum: dtrVal!, cnt: 1 });
        }
      }

      if (month >= 3 && month <= 5) {
        cell.tminMamSum += tmin;
        cell.tminMamCnt += 1;
        if (hasPair) {
          cell.dtrMamSum += dtrVal!;
          cell.dtrMamCnt += 1;
        }
      } else if (month >= 6 && month <= 9) {
        cell.tminJjasSum += tmin;
        cell.tminJjasCnt += 1;
        if (hasPair) {
          cell.dtrJjasSum += dtrVal!;
          cell.dtrJjasCnt += 1;
        }
      }

      if (tmin >= 25) cell.warmNight25Days += 1;
      if (tmin <= 10) cell.coldNight10Days += 1;

      if (tmin < globalLowestTmin.tmin) {
        globalLowestTmin = { tmin, date: dateStr, lat, lon, region };
      }
      if (tmin > globalHighestTmin.tmin) {
        globalHighestTmin = { tmin, date: dateStr, lat, lon, region };
      }

      // Daily All-India accumulator
      let da = dayAcc.get(dateStr);
      if (!da) {
        da = {
          month,
          day,
          tminSum: 0,
          tminCnt: 0,
          tmaxSum: 0,
          tmaxCnt: 0,
          dtrSum: 0,
          dtrCnt: 0,
          warm25: 0,
        };
        dayAcc.set(dateStr, da);
      }
      da.tminSum += tmin;
      da.tminCnt += 1;
      if (tmin >= 25) da.warm25 += 1;
      if (hasPair) {
        da.tmaxSum += tmaxVal!;
        da.tmaxCnt += 1;
        da.dtrSum += dtrVal!;
        da.dtrCnt += 1;
      }

      for (const targetReg of ['All India', region]) {
        const acc = yearAccs.get(targetReg)!;
        acc.tminAnnSum += tmin;
        acc.tminAnnCnt += 1;
        if (tmin >= 25) acc.warmNight25Ann += 1;
        if (tmin < acc.minTmin) {
          acc.minTmin = tmin;
          acc.minDate = dateStr;
        }
        if (tmin > acc.maxTmin) {
          acc.maxTmin = tmin;
          acc.maxTminDate = dateStr;
        }

        if (hasPair) {
          acc.tmeanAnnSum += tmeanVal!;
          acc.tmeanAnnCnt += 1;
          acc.dtrAnnSum += dtrVal!;
          acc.dtrAnnCnt += 1;
        }

        if (month === 1 || month === 2) {
          acc.tminJfSum += tmin;
          acc.tminJfCnt += 1;
          if (tmin <= 10) acc.coldNight10Jf += 1;
          if (hasPair) {
            acc.dtrJfSum += dtrVal!;
            acc.dtrJfCnt += 1;
          }
        } else if (month >= 3 && month <= 5) {
          acc.tminMamSum += tmin;
          acc.tminMamCnt += 1;
          if (tmin >= 25) acc.warmNight25Mam += 1;
          if (tmin >= 28) acc.tropNight28Mam += 1;
          if (month === 5) {
            acc.tminMaySum += tmin;
            acc.tminMayCnt += 1;
          }
          if (hasPair) {
            acc.tmeanMamSum += tmeanVal!;
            acc.tmeanMamCnt += 1;
            acc.dtrMamSum += dtrVal!;
            acc.dtrMamCnt += 1;
            if (month === 5) {
              acc.dtrMaySum += dtrVal!;
              acc.dtrMayCnt += 1;
            }
          }
        } else if (month >= 6 && month <= 9) {
          acc.tminJjasSum += tmin;
          acc.tminJjasCnt += 1;
          if (tmin >= 25) acc.warmNight25Jjas += 1;
          if (hasPair) {
            acc.tmeanJjasSum += tmeanVal!;
            acc.tmeanJjasCnt += 1;
            acc.dtrJjasSum += dtrVal!;
            acc.dtrJjasCnt += 1;
          }
        } else {
          acc.tminOndSum += tmin;
          acc.tminOndCnt += 1;
          if (hasPair) {
            acc.dtrOndSum += dtrVal!;
            acc.dtrOndCnt += 1;
          }
        }
      }
    }

    for (const [dateStr, da] of dayAcc.entries()) {
      const tminMean = da.tminSum / da.tminCnt;
      const tmaxMean = da.tmaxCnt > 0 ? da.tmaxSum / da.tmaxCnt : null;
      const dtrMean = da.dtrCnt > 0 ? da.dtrSum / da.dtrCnt : null;
      const tmean = tmaxMean !== null ? 0.5 * (tmaxMean + tminMean) : null;
      dailyAllIndia.set(dateStr, {
        date: dateStr,
        year,
        month: da.month,
        day: da.day,
        doy: dayOfYearFromDate(year, da.month, da.day),
        tmin: tminMean,
        tmax: tmaxMean,
        tmean,
        dtr: dtrMean,
        warmNight25Pct: (da.warm25 / da.tminCnt) * 100,
      });
    }
  }

  const tminYears = tminFiles.map((f) => f.year);
  console.log(
    `Scanned ${tminFiles.length} Tmin files: ${totalTminRows.toLocaleString()} Tmin obs, ${totalPairedDtrRows.toLocaleString()} paired Tmax-Tmin DTR obs across ${cells.size} 1°×1° cells & ${dailyAllIndia.size.toLocaleString()} days.`,
  );

  // Build regional annual CSV + trends
  const regionalRows: Record<string, unknown>[] = [];
  const regionalTrends: Record<string, unknown>[] = [];

  interface AllIndiaThermalYear {
    tminAnn: number;
    tminAnnAnom: number;
    tminJf: number;
    tminMam: number;
    tminMamAnom: number;
    tminMay: number;
    tminJjas: number;
    tminJjasAnom: number;
    tmeanAnn: number;
    tmeanMam: number;
    tmeanJjas: number;
    dtrAnn: number;
    dtrAnnAnom: number;
    dtrMam: number;
    dtrMamAnom: number;
    dtrMay: number;
    dtrJjas: number;
    dtrJjasAnom: number;
    warmNight25MamPct: number;
    warmNight25JjasPct: number;
    coldNight10JfPct: number;
  }

  const allIndiaThermal = new Map<number, AllIndiaThermalYear>();
  const nwMamTminAnom = new Map<number, number>();
  const nwMamDtrAnom = new Map<number, number>();
  const centralMamTminAnom = new Map<number, number>();

  for (const reg of REGIONS) {
    const ym = regYearMap.get(reg)!;
    // 1961-1990 WMO baseline
    const baseTminAnn: number[] = [];
    const baseTminMam: number[] = [];
    const baseTminJjas: number[] = [];
    const baseDtrAnn: number[] = [];
    const baseDtrMam: number[] = [];
    const baseDtrJjas: number[] = [];
    const baseTmeanAnn: number[] = [];

    for (let yr = 1961; yr <= 1990; yr++) {
      const a = ym.get(yr);
      if (!a || a.tminAnnCnt === 0) continue;
      baseTminAnn.push(a.tminAnnSum / a.tminAnnCnt);
      if (a.tminMamCnt > 0) baseTminMam.push(a.tminMamSum / a.tminMamCnt);
      if (a.tminJjasCnt > 0) baseTminJjas.push(a.tminJjasSum / a.tminJjasCnt);
      if (a.dtrAnnCnt > 0) baseDtrAnn.push(a.dtrAnnSum / a.dtrAnnCnt);
      if (a.dtrMamCnt > 0) baseDtrMam.push(a.dtrMamSum / a.dtrMamCnt);
      if (a.dtrJjasCnt > 0) baseDtrJjas.push(a.dtrJjasSum / a.dtrJjasCnt);
      if (a.tmeanAnnCnt > 0) baseTmeanAnn.push(a.tmeanAnnSum / a.tmeanAnnCnt);
    }

    const refTminAnn = mean(baseTminAnn) ?? 0;
    const refTminMam = mean(baseTminMam) ?? 0;
    const refTminJjas = mean(baseTminJjas) ?? 0;
    const refDtrAnn = mean(baseDtrAnn) ?? 0;
    const refDtrMam = mean(baseDtrMam) ?? 0;
    const refDtrJjas = mean(baseDtrJjas) ?? 0;
    const refTmeanAnn = mean(baseTmeanAnn) ?? 0;

    const tminAnnSeries: number[] = [];
    const tminMamSeries: number[] = [];
    const tminJjasSeries: number[] = [];
    const tmeanAnnSeries: number[] = [];
    const dtrAnnSeries: number[] = [];
    const dtrMamSeries: number[] = [];
    const warm25MamSeries: number[] = [];
    const cold10JfSeries: number[] = [];

    for (const yr of tminYears) {
      const a = ym.get(yr)!;
      const tminAnn = a.tminAnnSum / Math.max(1, a.tminAnnCnt);
      const tminJf = a.tminJfSum / Math.max(1, a.tminJfCnt);
      const tminMam = a.tminMamSum / Math.max(1, a.tminMamCnt);
      const tminMay = a.tminMaySum / Math.max(1, a.tminMayCnt);
      const tminJjas = a.tminJjasSum / Math.max(1, a.tminJjasCnt);
      const tminOnd = a.tminOndSum / Math.max(1, a.tminOndCnt);
      const tmeanAnn = a.tmeanAnnSum / Math.max(1, a.tmeanAnnCnt);
      const tmeanMam = a.tmeanMamSum / Math.max(1, a.tmeanMamCnt);
      const tmeanJjas = a.tmeanJjasSum / Math.max(1, a.tmeanJjasCnt);
      const dtrAnn = a.dtrAnnSum / Math.max(1, a.dtrAnnCnt);
      const dtrJf = a.dtrJfSum / Math.max(1, a.dtrJfCnt);
      const dtrMam = a.dtrMamSum / Math.max(1, a.dtrMamCnt);
      const dtrMay = a.dtrMaySum / Math.max(1, a.dtrMayCnt);
      const dtrJjas = a.dtrJjasSum / Math.max(1, a.dtrJjasCnt);
      const dtrOnd = a.dtrOndSum / Math.max(1, a.dtrOndCnt);
      const warm25AnnPct = (a.warmNight25Ann / Math.max(1, a.tminAnnCnt)) * 100;
      const warm25MamPct = (a.warmNight25Mam / Math.max(1, a.tminMamCnt)) * 100;
      const warm25JjasPct = (a.warmNight25Jjas / Math.max(1, a.tminJjasCnt)) * 100;
      const trop28MamPct = (a.tropNight28Mam / Math.max(1, a.tminMamCnt)) * 100;
      const cold10JfPct = (a.coldNight10Jf / Math.max(1, a.tminJfCnt)) * 100;

      tminAnnSeries.push(tminAnn);
      tminMamSeries.push(tminMam);
      tminJjasSeries.push(tminJjas);
      tmeanAnnSeries.push(tmeanAnn);
      dtrAnnSeries.push(dtrAnn);
      dtrMamSeries.push(dtrMam);
      warm25MamSeries.push(warm25MamPct);
      cold10JfSeries.push(cold10JfPct);

      if (reg === 'All India') {
        allIndiaThermal.set(yr, {
          tminAnn,
          tminAnnAnom: tminAnn - refTminAnn,
          tminJf,
          tminMam,
          tminMamAnom: tminMam - refTminMam,
          tminMay,
          tminJjas,
          tminJjasAnom: tminJjas - refTminJjas,
          tmeanAnn,
          tmeanMam,
          tmeanJjas,
          dtrAnn,
          dtrAnnAnom: dtrAnn - refDtrAnn,
          dtrMam,
          dtrMamAnom: dtrMam - refDtrMam,
          dtrMay,
          dtrJjas,
          dtrJjasAnom: dtrJjas - refDtrJjas,
          warmNight25MamPct: warm25MamPct,
          warmNight25JjasPct: warm25JjasPct,
          coldNight10JfPct: cold10JfPct,
        });
      } else if (reg === 'Northwest India') {
        nwMamTminAnom.set(yr, tminMam - refTminMam);
        nwMamDtrAnom.set(yr, dtrMam - refDtrMam);
      } else if (reg === 'Central India') {
        centralMamTminAnom.set(yr, tminMam - refTminMam);
      }

      regionalRows.push({
        region: reg,
        year: yr,
        n_obs: a.tminAnnCnt,
        annual_tmin_c: round(tminAnn, 3),
        annual_tmin_anom_c: round(tminAnn - refTminAnn, 3),
        jf_tmin_c: round(tminJf, 3),
        mam_tmin_c: round(tminMam, 3),
        mam_tmin_anom_c: round(tminMam - refTminMam, 3),
        may_tmin_c: round(tminMay, 3),
        jjas_tmin_c: round(tminJjas, 3),
        jjas_tmin_anom_c: round(tminJjas - refTminJjas, 3),
        ond_tmin_c: round(tminOnd, 3),
        annual_tmean_c: round(tmeanAnn, 3),
        annual_tmean_anom_c: round(tmeanAnn - refTmeanAnn, 3),
        mam_tmean_c: round(tmeanMam, 3),
        jjas_tmean_c: round(tmeanJjas, 3),
        annual_dtr_c: round(dtrAnn, 3),
        annual_dtr_anom_c: round(dtrAnn - refDtrAnn, 3),
        jf_dtr_c: round(dtrJf, 3),
        mam_dtr_c: round(dtrMam, 3),
        mam_dtr_anom_c: round(dtrMam - refDtrMam, 3),
        may_dtr_c: round(dtrMay, 3),
        jjas_dtr_c: round(dtrJjas, 3),
        jjas_dtr_anom_c: round(dtrJjas - refDtrJjas, 3),
        ond_dtr_c: round(dtrOnd, 3),
        warm_night_ge25_pct_ann: round(warm25AnnPct, 3),
        warm_night_ge25_pct_mam: round(warm25MamPct, 3),
        warm_night_ge25_pct_jjas: round(warm25JjasPct, 3),
        trop_night_ge28_pct_mam: round(trop28MamPct, 3),
        cold_night_le10_pct_jf: round(cold10JfPct, 3),
        lowest_grid_tmin_c: round(a.minTmin, 2),
        lowest_tmin_date: a.minDate,
      });
    }

    const mkTminAnn = mannKendallAndSen(tminYears, tminAnnSeries);
    const mkTminMam = mannKendallAndSen(tminYears, tminMamSeries);
    const mkTminJjas = mannKendallAndSen(tminYears, tminJjasSeries);
    const mkTmeanAnn = mannKendallAndSen(tminYears, tmeanAnnSeries);
    const mkDtrAnn = mannKendallAndSen(tminYears, dtrAnnSeries);
    const mkDtrMam = mannKendallAndSen(tminYears, dtrMamSeries);
    const mkWarm25 = mannKendallAndSen(tminYears, warm25MamSeries);
    const mkCold10 = mannKendallAndSen(tminYears, cold10JfSeries);

    regionalTrends.push({
      region: reg,
      n_years: tminYears.length,
      ref_1961_1990_tmin_ann_c: round(refTminAnn, 2),
      ref_1961_1990_dtr_ann_c: round(refDtrAnn, 2),
      tmin_ann_sen_c_per_decade: round(mkTminAnn.senPerDecade, 4),
      tmin_ann_mk_z: round(mkTminAnn.mkZ, 3),
      tmin_ann_mk_p: round(mkTminAnn.mkP, 6),
      tmin_mam_sen_c_per_decade: round(mkTminMam.senPerDecade, 4),
      tmin_mam_mk_p: round(mkTminMam.mkP, 6),
      tmin_jjas_sen_c_per_decade: round(mkTminJjas.senPerDecade, 4),
      tmin_jjas_mk_p: round(mkTminJjas.mkP, 6),
      tmean_ann_sen_c_per_decade: round(mkTmeanAnn.senPerDecade, 4),
      tmean_ann_mk_p: round(mkTmeanAnn.mkP, 6),
      dtr_ann_sen_c_per_decade: round(mkDtrAnn.senPerDecade, 4),
      dtr_ann_mk_z: round(mkDtrAnn.mkZ, 3),
      dtr_ann_mk_p: round(mkDtrAnn.mkP, 6),
      dtr_mam_sen_c_per_decade: round(mkDtrMam.senPerDecade, 4),
      dtr_mam_mk_p: round(mkDtrMam.mkP, 6),
      warm25_mam_sen_pct_per_decade: round(mkWarm25.senPerDecade, 3),
      warm25_mam_mk_p: round(mkWarm25.mkP, 6),
      cold10_jf_sen_pct_per_decade: round(mkCold10.senPerDecade, 3),
      cold10_jf_mk_p: round(mkCold10.mkP, 6),
    });
  }

  // Grid climatology (362 cells)
  const gridClimRows: Record<string, unknown>[] = [];
  for (const cell of cells.values()) {
    const yrs = [...cell.tminByYear.keys()].sort((a, b) => a - b);
    const tminVals = yrs.map((y) => {
      const s = cell.tminByYear.get(y)!;
      return s.sum / s.cnt;
    });
    const dtrYrs = [...cell.dtrByYear.keys()].sort((a, b) => a - b);
    const dtrVals = dtrYrs.map((y) => {
      const s = cell.dtrByYear.get(y)!;
      return s.sum / s.cnt;
    });
    const mkTmin = mannKendallAndSen(yrs, tminVals);
    const mkDtr = mannKendallAndSen(dtrYrs, dtrVals);

    gridClimRows.push({
      lat: cell.lat,
      lon: cell.lon,
      region: cell.region,
      n_years: yrs.length,
      mean_ann_tmin_c: round(cell.tminAnnSum / cell.tminAnnCnt, 2),
      mean_mam_tmin_c:
        cell.tminMamCnt > 0 ? round(cell.tminMamSum / cell.tminMamCnt, 2) : null,
      mean_jjas_tmin_c:
        cell.tminJjasCnt > 0 ? round(cell.tminJjasSum / cell.tminJjasCnt, 2) : null,
      mean_ann_tmean_c:
        cell.tmeanAnnCnt > 0 ? round(cell.tmeanAnnSum / cell.tmeanAnnCnt, 2) : null,
      mean_ann_dtr_c:
        cell.dtrAnnCnt > 0 ? round(cell.dtrAnnSum / cell.dtrAnnCnt, 2) : null,
      mean_mam_dtr_c:
        cell.dtrMamCnt > 0 ? round(cell.dtrMamSum / cell.dtrMamCnt, 2) : null,
      mean_jjas_dtr_c:
        cell.dtrJjasCnt > 0 ? round(cell.dtrJjasSum / cell.dtrJjasCnt, 2) : null,
      tmin_ann_sen_c_per_decade: round(mkTmin.senPerDecade, 4),
      tmin_ann_mk_p: round(mkTmin.mkP, 5),
      dtr_ann_sen_c_per_decade: round(mkDtr.senPerDecade, 4),
      dtr_ann_mk_p: round(mkDtr.mkP, 5),
      mean_warm_nights_ge25_per_yr: round(
        cell.warmNight25Days / Math.max(1, yrs.length),
        2,
      ),
      mean_cold_nights_le10_per_yr: round(
        cell.coldNight10Days / Math.max(1, yrs.length),
        2,
      ),
    });
  }
  gridClimRows.sort(
    (a, b) => Number(a.lat) - Number(b.lat) || Number(a.lon) - Number(b.lon),
  );

  // =========================================================================
  // Step 2: Load Existing Monsoon, Onset, Physical & Indore Reference Tables
  // =========================================================================
  const gridRegRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(OUT_DIR, 'imd_gridded_regional_annual.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
  const gridRainByReg = new Map<string, Map<number, number>>();
  for (const r of gridRegRaw) {
    const reg = (r.region ?? '').trim();
    const yr = Number(r.year);
    const anom = Number(r.anomaly_pct);
    if (!reg || !Number.isFinite(yr) || !Number.isFinite(anom)) continue;
    if (!gridRainByReg.has(reg)) gridRainByReg.set(reg, new Map());
    gridRainByReg.get(reg)!.set(yr, anom);
  }

  const onsetRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(OUT_DIR, 'imd_kerala_onset_1870_2026.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
  const onsetByYear = new Map<number, number>();
  for (const r of onsetRaw) {
    const yr = Number(r.year);
    const d = Number(r.days_from_june1);
    if (Number.isFinite(yr) && Number.isFinite(d)) onsetByYear.set(yr, d);
  }

  const physRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(OUT_DIR, 'physical_indices_snow_annual_1951_2026.csv'),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;
  const physByYear = new Map<number, Record<string, string>>();
  for (const r of physRaw) {
    const yr = Number(r.year);
    if (Number.isFinite(yr)) physByYear.set(yr, r);
  }

  const tmaxRegRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(OUT_DIR, 'imd_tmax_regional_annual_1951_2024.csv'),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;
  const tmaxAllIndiaByYear = new Map<
    number,
    { mamAnom: number; may: number; ge40Mam: number }
  >();
  for (const r of tmaxRegRaw) {
    if ((r.region ?? '').trim() !== 'All India') continue;
    const yr = Number(r.year);
    if (!Number.isFinite(yr)) continue;
    tmaxAllIndiaByYear.set(yr, {
      mamAnom: Number(r.mam_anom_c),
      may: Number(r.may_tmax_c),
      ge40Mam: Number(r.ge40_pct_mam),
    });
  }

  // =========================================================================
  // Step 3: IMD 1°×1° Tmin & DTR vs Monsoon & Onset Physical Tests (BH-FDR)
  // =========================================================================
  interface TminTestRow {
    test_group: string;
    timing: 'Causal (Pre-31-May)' | 'Concurrent (JJAS)';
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

  const tminTestsRaw: TminTestRow[] = [];
  const pushTminTest = (
    test_group: string,
    timing: 'Causal (Pre-31-May)' | 'Concurrent (JJAS)',
    predictor: string,
    target: string,
    pairs: Array<[number, number, number]>,
    notes: string,
  ) => {
    const xs = pairs.map((p) => p[1]);
    const ys = pairs.map((p) => p[2]);
    const yrs = pairs.map((p) => p[0]);
    const st = pearson(xs, ys);
    const rho = spearman(xs, ys);
    tminTestsRaw.push({
      test_group,
      timing,
      predictor,
      target,
      span: yrs.length ? `${yrs[0]}–${yrs[yrs.length - 1]}` : '',
      n_years: st.n,
      pearson_r: Number(st.r.toFixed(4)),
      spearman_rho: Number(rho.toFixed(4)),
      r_squared_pct: Number((st.r * st.r * 100).toFixed(2)),
      p_value: Number(st.p.toFixed(6)),
      p_raw: st.p,
      notes,
    });
  };

  const tminPredSpecs: Array<{
    group: string;
    timing: 'Causal (Pre-31-May)' | 'Concurrent (JJAS)';
    label: string;
    getter: (y: number, t: AllIndiaThermalYear) => number | null;
    note: string;
  }> = [
    {
      group: 'IMD 1°×1° Tmin (Pre-Monsoon)',
      timing: 'Causal (Pre-31-May)',
      label: 'All-India MAM Tmin Anomaly (°C)',
      getter: (_y, t) => t.tminMamAnom,
      note: 'Pre-monsoon nocturnal thermal anomaly across 362 India 1° cells',
    },
    {
      group: 'IMD 1°×1° Tmin (Pre-Monsoon)',
      timing: 'Causal (Pre-31-May)',
      label: 'All-India May Tmin (°C)',
      getter: (_y, t) => t.tminMay,
      note: 'Immediate pre-onset nighttime heat / boundary-layer moisture retention',
    },
    {
      group: 'IMD 1°×1° Tmin (Pre-Monsoon)',
      timing: 'Causal (Pre-31-May)',
      label: 'All-India JF Winter Tmin (°C)',
      getter: (_y, t) => t.tminJf,
      note: 'Winter nocturnal cooling baseline (Jan–Feb)',
    },
    {
      group: 'IMD 1°×1° Tmin (Pre-Monsoon)',
      timing: 'Causal (Pre-31-May)',
      label: 'All-India MAM Warm Nights (Tmin ≥25°C %)',
      getter: (_y, t) => t.warmNight25MamPct,
      note: 'Pre-monsoon tropical-night areal extent (humidity + nocturnal warming)',
    },
    {
      group: 'IMD 1°×1° Tmin (Pre-Monsoon)',
      timing: 'Causal (Pre-31-May)',
      label: 'Northwest India MAM Tmin Anomaly (°C)',
      getter: (y) => nwMamTminAnom.get(y) ?? null,
      note: 'NW India heat-low nocturnal temperature anomaly',
    },
    {
      group: 'IMD 1°×1° DTR (Tmax − Tmin)',
      timing: 'Causal (Pre-31-May)',
      label: 'All-India MAM DTR Anomaly (°C)',
      getter: (_y, t) => t.dtrMamAnom,
      note: 'Pre-monsoon Diurnal Temperature Range (cloud/moisture/clear-sky contrast)',
    },
    {
      group: 'IMD 1°×1° DTR (Tmax − Tmin)',
      timing: 'Causal (Pre-31-May)',
      label: 'All-India May DTR (°C)',
      getter: (_y, t) => t.dtrMay,
      note: 'Immediate pre-onset May diurnal range (drops when pre-monsoon clouds/moisture surge)',
    },
    {
      group: 'IMD 1°×1° DTR (Tmax − Tmin)',
      timing: 'Causal (Pre-31-May)',
      label: 'Northwest India MAM DTR Anomaly (°C)',
      getter: (y) => nwMamDtrAnom.get(y) ?? null,
      note: 'NW India arid-zone pre-monsoon diurnal range',
    },
    {
      group: 'IMD 1°×1° Tmean (Pre-Monsoon)',
      timing: 'Causal (Pre-31-May)',
      label: 'All-India MAM Tmean (°C)',
      getter: (_y, t) => t.tmeanMam,
      note: 'Pre-monsoon daily mean surface air temperature (Tmax+Tmin)/2',
    },
    {
      group: 'IMD 1°×1° Concurrent JJAS',
      timing: 'Concurrent (JJAS)',
      label: 'All-India JJAS Tmin Anomaly (°C)',
      getter: (_y, t) => t.tminJjasAnom,
      note: 'Concurrent monsoon nighttime temperature (cloud longwave trapping vs rain cooling)',
    },
    {
      group: 'IMD 1°×1° Concurrent JJAS',
      timing: 'Concurrent (JJAS)',
      label: 'All-India JJAS DTR Anomaly (°C)',
      getter: (_y, t) => t.dtrJjasAnom,
      note: 'Concurrent monsoon DTR collapse: wet monsoons suppress daytime Tmax far more than Tmin',
    },
    {
      group: 'IMD 1°×1° Concurrent JJAS',
      timing: 'Concurrent (JJAS)',
      label: 'All-India JJAS Tmean (°C)',
      getter: (_y, t) => t.tmeanJjas,
      note: 'Concurrent monsoon daily mean surface temperature',
    },
  ];

  const allIndiaGridRain = gridRainByReg.get('All India')!;
  const nwGridRain = gridRainByReg.get('Northwest India')!;
  const centralGridRain = gridRainByReg.get('Central India')!;

  for (const ps of tminPredSpecs) {
    const pAll: Array<[number, number, number]> = [];
    const pOnset: Array<[number, number, number]> = [];
    const pNw: Array<[number, number, number]> = [];
    const pCen: Array<[number, number, number]> = [];

    for (const yr of tminYears) {
      const th = allIndiaThermal.get(yr);
      if (!th) continue;
      const xv = ps.getter(yr, th);
      if (xv === null || !Number.isFinite(xv)) continue;
      const yAll = allIndiaGridRain.get(yr);
      const yOnset = onsetByYear.get(yr);
      const yNw = nwGridRain.get(yr);
      const yCen = centralGridRain.get(yr);
      if (yAll !== undefined) pAll.push([yr, xv, yAll]);
      if (yOnset !== undefined && ps.timing === 'Causal (Pre-31-May)') {
        pOnset.push([yr, xv, yOnset]);
      }
      if (yNw !== undefined) pNw.push([yr, xv, yNw]);
      if (yCen !== undefined) pCen.push([yr, xv, yCen]);
    }

    pushTminTest(
      ps.group,
      ps.timing,
      ps.label,
      'IMD 0.25° Gridded All-India JJAS (%)',
      pAll,
      ps.note,
    );
    if (pOnset.length >= 20) {
      pushTminTest(
        ps.group,
        ps.timing,
        ps.label,
        'IMD Kerala Monsoon Onset (days from 1 Jun)',
        pOnset,
        ps.note,
      );
    }
    pushTminTest(
      ps.group,
      ps.timing,
      ps.label,
      'IMD 0.25° Gridded Northwest India JJAS (%)',
      pNw,
      ps.note,
    );
    pushTminTest(
      ps.group,
      ps.timing,
      ps.label,
      'IMD 0.25° Gridded Central India JJAS (%)',
      pCen,
      ps.note,
    );
  }

  const tminQVals = benjaminiHochberg(tminTestsRaw.map((r) => r.p_raw));
  const tminTestsOut = tminTestsRaw.map((r, idx) => {
    const { p_raw: _drop, ...rest } = r;
    const q = tminQVals[idx];
    return {
      ...rest,
      bh_fdr_q: Number(q.toFixed(5)),
      significant_fdr_005: q < 0.05 ? 'Yes' : 'No',
    };
  });

  // =========================================================================
  // Step 4: Load & Process astro_features_annual_1901_2026 & daily_1901_2026
  // =========================================================================
  console.log('=== Step 2: Integrating astro_features_annual_1901_2026 & astro_features_daily_1901_2026 ===');

  const astroAnnPath = path.join(RAW_DIR, 'astro_features_annual_1901_2026.csv');
  const astroDailyPath = path.join(RAW_DIR, 'astro_features_daily_1901_2026.csv');

  interface AstroAnnRow {
    year: number;
    jupDeg: number;
    satDeg: number;
    marsDeg: number;
    rahuDeg: number;
    samvatsara60: number;
    jupRashi: number;
    satRashi: number;
  }

  const astroAnnParsed = Papa.parse<Record<string, string>>(
    fs.readFileSync(astroAnnPath, 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
  const astroAnnByYear = new Map<number, AstroAnnRow>();
  for (const r of astroAnnParsed) {
    const yr = Number(r.Year);
    if (!Number.isFinite(yr)) continue;
    astroAnnByYear.set(yr, {
      year: yr,
      jupDeg: Number(r.JJAS_Jupiter_Mean_Deg),
      satDeg: Number(r.JJAS_Saturn_Mean_Deg),
      marsDeg: Number(r.JJAS_Mars_Mean_Deg),
      rahuDeg: Number(r.JJAS_Rahu_Mean_Deg),
      samvatsara60: Number(r.Samvatsara_Cycle_60),
      jupRashi: Number(r.Jupiter_Rashi_1_to_12),
      satRashi: Number(r.Saturn_Rashi_1_to_12),
    });
  }

  interface AstroDailyRow {
    date: string;
    year: number;
    month: number;
    day: number;
    sunDeg: number;
    moonDeg: number;
    marsDeg: number;
    mercDeg: number;
    jupDeg: number;
    venDeg: number;
    satDeg: number;
    rahuDeg: number;
    sunNaksIdx: number;
    sunNaks: string;
    moonNaksIdx: number;
    moonNaks: string;
    tithi: number;
    isAntecedent: number;
    isMonsoon: number;
  }

  const dailyAstroRaw = fs.readFileSync(astroDailyPath, 'utf8').split(/\r?\n/);
  const dailyAstroByDate = new Map<string, AstroDailyRow>();
  const dailyAstroList: AstroDailyRow[] = [];

  // Derive strictly causal pre-31-May annual features from astro_features_daily_1901_2026.csv!
  interface CausalPreMayAstro {
    year: number;
    may31_sun: number;
    may31_moon: number;
    may31_mars: number;
    may31_merc: number;
    may31_jup: number;
    may31_ven: number;
    may31_sat: number;
    may31_rahu: number;
    may31_mars_ahead_sun: number;
    may31_sat_mars_conj30: number;
    may31_jup_sat_sep_cos: number;
    may31_ven_merc_sep_cos: number;
    may31_jup_water_naks: number;
    may31_sat_dry_naks: number;
    may31_rahu_water_naks: number;
    may31_rahu_dry_naks: number;
    may31_saptanadi_balance: number;
    ant_mars_ahead_frac: number;
    ant_ven_combust_frac: number;
    ant_sat_mars_close_frac: number;
    ant_watery_planets_mean: number;
    mesa_sankranti_wd: number; // 0=Sun..6=Sat
    mesa_benefic_wd: number;
    ardra_entry_doy: number;
    ardra_moon_watery: number;
  }

  const antAccByYear = new Map<
    number,
    {
      n: number;
      marsAhead: number;
      venCombust: number;
      satMarsClose: number;
      wateryScoreSum: number;
      mesaWd: number | null;
      ardraDoy: number | null;
      ardraMoonWatery: number | null;
      may31: AstroDailyRow | null;
    }
  >();

  const getAntAcc = (yr: number) => {
    let a = antAccByYear.get(yr);
    if (!a) {
      a = {
        n: 0,
        marsAhead: 0,
        venCombust: 0,
        satMarsClose: 0,
        wateryScoreSum: 0,
        mesaWd: null,
        ardraDoy: null,
        ardraMoonWatery: null,
        may31: null,
      };
      antAccByYear.set(yr, a);
    }
    return a;
  };

  let prevSunNaks = -1;
  for (let i = 1; i < dailyAstroRaw.length; i++) {
    const line = dailyAstroRaw[i].trim();
    if (!line) continue;
    const p = line.split(',');
    if (p.length < 19) continue;

    const row: AstroDailyRow = {
      date: p[0],
      year: Number(p[1]),
      month: Number(p[2]),
      day: Number(p[3]),
      sunDeg: Number(p[4]),
      moonDeg: Number(p[5]),
      marsDeg: Number(p[6]),
      mercDeg: Number(p[7]),
      jupDeg: Number(p[8]),
      venDeg: Number(p[9]),
      satDeg: Number(p[10]),
      rahuDeg: Number(p[11]),
      sunNaksIdx: Number(p[12]),
      sunNaks: p[13],
      moonNaksIdx: Number(p[14]),
      moonNaks: p[15],
      tithi: Number(p[16]),
      isAntecedent: Number(p[17]),
      isMonsoon: Number(p[18]),
    };

    dailyAstroByDate.set(row.date, row);
    dailyAstroList.push(row);

    // Antecedent window in Dec belongs to targetYear = year + 1; Jan–May belongs to targetYear = year
    if (row.isAntecedent === 1) {
      const targetYear = row.month === 12 ? row.year + 1 : row.year;
      const acc = getAntAcc(targetYear);
      acc.n += 1;
      const marsMinusSun = norm360(row.marsDeg - row.sunDeg);
      if (marsMinusSun > 0 && marsMinusSun <= 90) acc.marsAhead += 1;
      if (angDist(row.venDeg, row.sunDeg) < 10) acc.venCombust += 1;
      if (angDist(row.satDeg, row.marsDeg) < 30) acc.satMarsClose += 1;
      const planetNaks = [
        row.sunNaksIdx,
        row.moonNaksIdx,
        naks1Idx(row.marsDeg),
        naks1Idx(row.mercDeg),
        naks1Idx(row.jupDeg),
        naks1Idx(row.venDeg),
        naks1Idx(row.satDeg),
      ];
      let wScore = 0;
      for (const nk of planetNaks) {
        if (WATERY_NAKS_1IDX.has(nk)) wScore += 1;
        else if (FIERY_DRY_NAKS_1IDX.has(nk)) wScore -= 1;
      }
      acc.wateryScoreSum += wScore / 7;
    }

    // Detect Meṣa Saṅkrānti (Sun enters Nakshatra 1 Ashwini in April) & Ārdrā Praveśa (Sun enters Nakshatra 6 Ardra in June)
    if (prevSunNaks === 27 && row.sunNaksIdx === 1 && row.month === 4) {
      const wd = new Date(Date.UTC(row.year, row.month - 1, row.day)).getUTCDay();
      getAntAcc(row.year).mesaWd = wd;
    }
    if (prevSunNaks === 5 && row.sunNaksIdx === 6 && row.month === 6) {
      const acc = getAntAcc(row.year);
      acc.ardraDoy = dayOfYearFromDate(row.year, row.month, row.day);
      acc.ardraMoonWatery = WATERY_NAKS_1IDX.has(row.moonNaksIdx) ? 1 : 0;
    }

    if (row.month === 5 && row.day === 31) {
      getAntAcc(row.year).may31 = row;
    }

    prevSunNaks = row.sunNaksIdx;
  }

  const causalAstroByYear = new Map<number, CausalPreMayAstro>();
  const beneficWdSet = new Set([1, 3, 4, 5]);

  for (let yr = 1901; yr <= 2026; yr++) {
    const acc = antAccByYear.get(yr);
    const m31 = acc?.may31;
    if (!acc || !m31) continue;
    const marsMinusSun = norm360(m31.marsDeg - m31.sunDeg);
    const jupNaks = naks1Idx(m31.jupDeg);
    const satNaks = naks1Idx(m31.satDeg);
    const rahuNaks = naks1Idx(m31.rahuDeg);
    const p7 = [
      m31.sunNaksIdx,
      m31.moonNaksIdx,
      naks1Idx(m31.marsDeg),
      naks1Idx(m31.mercDeg),
      jupNaks,
      naks1Idx(m31.venDeg),
      satNaks,
    ];
    let sScore = 0;
    for (const nk of p7) {
      if (WATERY_NAKS_1IDX.has(nk)) sScore += 1;
      else if (FIERY_DRY_NAKS_1IDX.has(nk)) sScore -= 1;
    }

    const mesaWd = acc.mesaWd ?? 0;
    causalAstroByYear.set(yr, {
      year: yr,
      may31_sun: m31.sunDeg,
      may31_moon: m31.moonDeg,
      may31_mars: m31.marsDeg,
      may31_merc: m31.mercDeg,
      may31_jup: m31.jupDeg,
      may31_ven: m31.venDeg,
      may31_sat: m31.satDeg,
      may31_rahu: m31.rahuDeg,
      may31_mars_ahead_sun: marsMinusSun > 0 && marsMinusSun <= 90 ? 1 : 0,
      may31_sat_mars_conj30: angDist(m31.satDeg, m31.marsDeg) <= 30 ? 1 : 0,
      may31_jup_sat_sep_cos: Math.cos(angDist(m31.jupDeg, m31.satDeg) * DEG2RAD),
      may31_ven_merc_sep_cos: Math.cos(angDist(m31.venDeg, m31.mercDeg) * DEG2RAD),
      may31_jup_water_naks: WATERY_NAKS_1IDX.has(jupNaks) ? 1 : 0,
      may31_sat_dry_naks: CLASSIC_DRY_NAKS_1IDX.has(satNaks) ? 1 : 0,
      may31_rahu_water_naks: WATERY_NAKS_1IDX.has(rahuNaks) ? 1 : 0,
      may31_rahu_dry_naks: CLASSIC_DRY_NAKS_1IDX.has(rahuNaks) ? 1 : 0,
      may31_saptanadi_balance: sScore / 7,
      ant_mars_ahead_frac: acc.n > 0 ? acc.marsAhead / acc.n : 0,
      ant_ven_combust_frac: acc.n > 0 ? acc.venCombust / acc.n : 0,
      ant_sat_mars_close_frac: acc.n > 0 ? acc.satMarsClose / acc.n : 0,
      ant_watery_planets_mean: acc.n > 0 ? acc.wateryScoreSum / acc.n : 0,
      mesa_sankranti_wd: mesaWd,
      mesa_benefic_wd: beneficWdSet.has(mesaWd) ? 1 : 0,
      ardra_entry_doy: acc.ardraDoy ?? 173,
      ardra_moon_watery: acc.ardraMoonWatery ?? 0,
    });
  }

  console.log(
    `Loaded astro_features_annual (${astroAnnByYear.size} yrs) & astro_features_daily (${dailyAstroList.length.toLocaleString()} days; ${causalAstroByYear.size} causal pre-31-May summaries).`,
  );

  // =========================================================================
  // Step 5: Integrated Multi-Scale Falsification Tests (Annual + Daily)
  // =========================================================================
  const rng = mulberry32(20261210);

  interface IntegratedAstroTest {
    test_id: string;
    dataset_source: string;
    scale: string;
    target_metric: string;
    hypothesis: string;
    classical_basis: string;
    test_type: 'Binary Diff (Block-Boot + Circ-Perm)' | 'Correlation (Pearson r)' | 'Multi-Group ANOVA (F)';
    n_obs: number;
    n_active: number;
    effect_value: number;
    effect_units: string;
    ci_95_lo: number | null;
    ci_95_hi: number | null;
    p_value: number;
    p_raw: number;
  }

  const integratedTestsRaw: IntegratedAstroTest[] = [];

  // --- 5A. Annual 124-yr (1901–2024) Gridded All-India JJAS & 126-yr (1901–2026) Kerala Onset ---
  const yearsRain = Array.from({ length: 124 }, (_, i) => 1901 + i).filter(
    (y) => allIndiaGridRain.has(y) && astroAnnByYear.has(y) && causalAstroByYear.has(y),
  );
  const rainArr = Float64Array.from(yearsRain, (y) => allIndiaGridRain.get(y)!);

  const yearsOnset = Array.from({ length: 126 }, (_, i) => 1901 + i).filter(
    (y) => onsetByYear.has(y) && astroAnnByYear.has(y) && causalAstroByYear.has(y),
  );
  const onsetArr = Float64Array.from(yearsOnset, (y) => onsetByYear.get(y)!);

  const addAnnualBinaryTest = (
    test_id: string,
    dataset_source: string,
    target_metric: string,
    years: number[],
    vals: Float64Array,
    hypothesis: string,
    classical_basis: string,
    units: string,
    maskFn: (y: number) => -1 | 0 | 1,
  ) => {
    const mask = Int8Array.from(years, maskFn);
    const res = runCircularBlockTest(mask, vals, 5, 2000, 1000, 1, rng);
    integratedTestsRaw.push({
      test_id,
      dataset_source,
      scale: `Annual (${years[0]}–${years[years.length - 1]})`,
      target_metric,
      hypothesis,
      classical_basis,
      test_type: 'Binary Diff (Block-Boot + Circ-Perm)',
      n_obs: res.c1 + res.c0,
      n_active: res.c1,
      effect_value: Number(res.diff.toFixed(3)),
      effect_units: units,
      ci_95_lo: Number(res.ciLo.toFixed(3)),
      ci_95_hi: Number(res.ciHi.toFixed(3)),
      p_value: Number(res.permP.toFixed(4)),
      p_raw: res.permP,
    });
  };

  // Annual features from astro_features_annual_1901_2026.csv
  addAnnualBinaryTest(
    'AST-A01-JUP-RASHI-RAIN',
    'astro_features_annual_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Jupiter in Watery Rāśis (Cancer/Scorpio/Pisces) vs Fiery (Aries/Leo/Sagittarius)',
    'Bṛhat Saṃhitā Ch. 8 · Bṛhaspati Cāra',
    'Δ% JJAS',
    (y) => {
      const r = astroAnnByYear.get(y)!.jupRashi;
      return WATERY_RASHIS.has(r) ? 1 : FIERY_RASHIS.has(r) ? 0 : -1;
    },
  );
  addAnnualBinaryTest(
    'AST-A02-SAT-RASHI-RAIN',
    'astro_features_annual_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Saturn in Watery Rāśis (4/8/12) vs Fiery Rāśis (1/5/9)',
    'Bṛhat Saṃhitā Ch. 10 · Śani Cāra',
    'Δ% JJAS',
    (y) => {
      const r = astroAnnByYear.get(y)!.satRashi;
      return WATERY_RASHIS.has(r) ? 1 : FIERY_RASHIS.has(r) ? 0 : -1;
    },
  );
  addAnnualBinaryTest(
    'AST-A03-RAHU-WATER-RAIN',
    'astro_features_daily_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Rāhu in Watery vs Dry Nakṣatras on 31 May (18.6-yr Lunar Node Cycle)',
    'Bṛhat Saṃhitā Ch. 5 · Meghamālā Rāhu Rules',
    'Δ% JJAS',
    (y) => {
      const c = causalAstroByYear.get(y)!;
      return c.may31_rahu_water_naks === 1
        ? 1
        : c.may31_rahu_dry_naks === 1
          ? 0
          : -1;
    },
  );
  addAnnualBinaryTest(
    'AST-A04-MARS-SUN-MAY31',
    'astro_features_daily_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Mars Ahead of Sun (0°–90° Sidereal) on 31 May',
    'Kṛṣi Parāśara 75–78 · Narapati SN 33',
    'Δ% JJAS',
    (y) => (causalAstroByYear.get(y)!.may31_mars_ahead_sun ? 1 : 0),
  );
  addAnnualBinaryTest(
    'AST-A05-SAT-MARS-CONJ',
    'astro_features_daily_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Saturn–Mars Angular Conjunction (≤30°) on 31 May',
    'Bṛhat Saṃhitā Ch. 6/10 · Nāradīya Mayūracitra Ch. 2',
    'Δ% JJAS',
    (y) => (causalAstroByYear.get(y)!.may31_sat_mars_conj30 ? 1 : 0),
  );
  addAnnualBinaryTest(
    'AST-A06-SAPTANADI-MAY31',
    'astro_features_daily_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Saptanāḍī 7-Planet Water Balance > 0 on 31 May',
    'Narapati Jayacaryā Saptanāḍī 11–28',
    'Δ% JJAS',
    (y) => (causalAstroByYear.get(y)!.may31_saptanadi_balance > 0 ? 1 : 0),
  );
  addAnnualBinaryTest(
    'AST-A07-MESA-BENEFIC',
    'astro_features_daily_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Meṣa Saṅkrānti (Sun Entering Ashwini) on Benefic Weekday',
    'Kṛṣi Parāśara 19–22 · Bṛhat Saṃhitā 21',
    'Δ% JJAS',
    (y) => (causalAstroByYear.get(y)!.mesa_benefic_wd ? 1 : 0),
  );
  addAnnualBinaryTest(
    'AST-A08-ARDRA-MOON',
    'astro_features_daily_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Ārdrā Praveśa (Sun Entering Ārdrā) with Moon in Watery Nakṣatra',
    'Meghamālā · Khanār Bacan · Ārdrā Praveśa Chakra',
    'Δ% JJAS',
    (y) => (causalAstroByYear.get(y)!.ardra_moon_watery ? 1 : 0),
  );
  addAnnualBinaryTest(
    'AST-A09-ANT-VEN-COMBUST',
    'astro_features_daily_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    rainArr,
    'Venus Combust (<10° from Sun) During Mayūracitra Antecedent Window (Dec–May)',
    'Gārgī Saṃhitā 122 · Bṛhat Saṃhitā Ch. 9',
    'Δ% JJAS',
    (y) => (causalAstroByYear.get(y)!.ant_ven_combust_frac > 0 ? 1 : 0),
  );

  // ANOVA tests across 12 Jupiter Rashis, 12 Saturn Rashis, and 5-yr Samvatsara Yuga (Cycle 60 mod 5)
  const jupRashiGroups: number[][] = Array.from({ length: 12 }, () => []);
  const satRashiGroups: number[][] = Array.from({ length: 12 }, () => []);
  const samvYugaGroups: number[][] = Array.from({ length: 5 }, () => []);
  for (const y of yearsRain) {
    const a = astroAnnByYear.get(y)!;
    const rf = allIndiaGridRain.get(y)!;
    if (a.jupRashi >= 1 && a.jupRashi <= 12) jupRashiGroups[a.jupRashi - 1].push(rf);
    if (a.satRashi >= 1 && a.satRashi <= 12) satRashiGroups[a.satRashi - 1].push(rf);
    samvYugaGroups[((a.samvatsara60 - 1) % 5 + 5) % 5].push(rf);
  }
  const anovaJup = oneWayAnova(jupRashiGroups);
  const anovaSat = oneWayAnova(satRashiGroups);
  const anovaSamv = oneWayAnova(samvYugaGroups);

  integratedTestsRaw.push(
    {
      test_id: 'AST-A10-JUP-12RASHI-ANOVA',
      dataset_source: 'astro_features_annual_1901_2026',
      scale: 'Annual (1901–2024)',
      target_metric: 'IMD 0.25° All-India JJAS Anomaly (%)',
      hypothesis: '12-Rāśi Jupiter Transit One-Way ANOVA (12 Zodiac Signs)',
      classical_basis: 'Bṛhat Saṃhitā Ch. 8 (12-yr Bṛhaspati Cycle)',
      test_type: 'Multi-Group ANOVA (F)',
      n_obs: yearsRain.length,
      n_active: 12,
      effect_value: Number(anovaJup.fStat.toFixed(3)),
      effect_units: `F (η²=${(anovaJup.etaSq * 100).toFixed(1)}%)`,
      ci_95_lo: null,
      ci_95_hi: null,
      p_value: Number(anovaJup.pVal.toFixed(4)),
      p_raw: anovaJup.pVal,
    },
    {
      test_id: 'AST-A11-SAT-12RASHI-ANOVA',
      dataset_source: 'astro_features_annual_1901_2026',
      scale: 'Annual (1901–2024)',
      target_metric: 'IMD 0.25° All-India JJAS Anomaly (%)',
      hypothesis: '12-Rāśi Saturn Transit One-Way ANOVA (29.5-yr Śani Cycle)',
      classical_basis: 'Bṛhat Saṃhitā Ch. 10 (Śani Cāra)',
      test_type: 'Multi-Group ANOVA (F)',
      n_obs: yearsRain.length,
      n_active: 12,
      effect_value: Number(anovaSat.fStat.toFixed(3)),
      effect_units: `F (η²=${(anovaSat.etaSq * 100).toFixed(1)}%)`,
      ci_95_lo: null,
      ci_95_hi: null,
      p_value: Number(anovaSat.pVal.toFixed(4)),
      p_raw: anovaSat.pVal,
    },
    {
      test_id: 'AST-A12-SAMVATSARA-YUGA',
      dataset_source: 'astro_features_annual_1901_2026',
      scale: 'Annual (1901–2024)',
      target_metric: 'IMD 0.25° All-India JJAS Anomaly (%)',
      hypothesis: '60-Year Saṃvatsara 5-Year Yuga Grouping ANOVA (Prabhava–Akṣaya)',
      classical_basis: 'Bṛhat Saṃhitā 8.20–52 · 60-yr Jovian Cycle',
      test_type: 'Multi-Group ANOVA (F)',
      n_obs: yearsRain.length,
      n_active: 5,
      effect_value: Number(anovaSamv.fStat.toFixed(3)),
      effect_units: `F (η²=${(anovaSamv.etaSq * 100).toFixed(1)}%)`,
      ci_95_lo: null,
      ci_95_hi: null,
      p_value: Number(anovaSamv.pVal.toFixed(4)),
      p_raw: anovaSamv.pVal,
    },
  );

  // Continuous correlations: 60-year Samvatsara harmonic, Rahu 18.6-yr harmonic, Antecedent planetary watery index, Onset tests
  const addAnnualCorrTest = (
    test_id: string,
    dataset_source: string,
    target_metric: string,
    years: number[],
    getX: (y: number) => number,
    getY: (y: number) => number,
    hypothesis: string,
    classical_basis: string,
  ) => {
    const xs = years.map(getX);
    const ys = years.map(getY);
    const st = pearson(xs, ys);
    integratedTestsRaw.push({
      test_id,
      dataset_source,
      scale: `Annual (${years[0]}–${years[years.length - 1]})`,
      target_metric,
      hypothesis,
      classical_basis,
      test_type: 'Correlation (Pearson r)',
      n_obs: st.n,
      n_active: st.n,
      effect_value: Number(st.r.toFixed(4)),
      effect_units: 'Pearson r',
      ci_95_lo: null,
      ci_95_hi: null,
      p_value: Number(st.p.toFixed(4)),
      p_raw: st.p,
    });
  };

  addAnnualCorrTest(
    'AST-A13-SAMV60-COS',
    'astro_features_annual_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    (y) => Math.cos((2 * Math.PI * astroAnnByYear.get(y)!.samvatsara60) / 60),
    (y) => allIndiaGridRain.get(y)!,
    '60-Year Saṃvatsara Cycle Harmonic cos(2πS/60)',
    'Bṛhat Saṃhitā Ch. 8 · 60-yr Jovian Cycle',
  );
  addAnnualCorrTest(
    'AST-A14-RAHU-SIN-RAIN',
    'astro_features_annual_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    (y) => Math.sin(astroAnnByYear.get(y)!.rahuDeg * DEG2RAD),
    (y) => allIndiaGridRain.get(y)!,
    '18.6-Year Lunar Nodal Cycle sin(Rāhu Sidereal Longitude)',
    'Lunar Nodal Tide Hypothesis & Jyotiṣa Rāhu Transit',
  );
  addAnnualCorrTest(
    'AST-A15-ANT-WATER-RAIN',
    'astro_features_daily_1901_2026',
    'IMD 0.25° All-India JJAS Anomaly (%)',
    yearsRain,
    (y) => causalAstroByYear.get(y)!.ant_watery_planets_mean,
    (y) => allIndiaGridRain.get(y)!,
    'Mayūracitra Antecedent Window (Dec–May) Mean 7-Planet Water Balance',
    'Nāradīya Mayūracitra · Garbhadhāraṇa Antecedent Index',
  );
  addAnnualBinaryTest(
    'AST-A16-ONSET-MESA',
    'astro_features_daily_1901_2026',
    'IMD Kerala Monsoon Onset (days from 1 Jun)',
    yearsOnset,
    onsetArr,
    'Meṣa Saṅkrānti Benefic Weekday on Kerala Monsoon Onset Timing',
    'Kṛṣi Parāśara · Classical Onset Lore (1901–2026)',
    'Δ days',
    (y) => (causalAstroByYear.get(y)!.mesa_benefic_wd ? 1 : 0),
  );
  addAnnualBinaryTest(
    'AST-A17-ONSET-MARS',
    'astro_features_daily_1901_2026',
    'IMD Kerala Monsoon Onset (days from 1 Jun)',
    yearsOnset,
    onsetArr,
    'Mars Ahead of Sun on 31 May on Kerala Monsoon Onset Timing',
    'Kṛṣi Parāśara 75–78 (1901–2026)',
    'Δ days',
    (y) => (causalAstroByYear.get(y)!.may31_mars_ahead_sun ? 1 : 0),
  );
  addAnnualCorrTest(
    'AST-A18-TMIN-RAHU-SIN',
    'astro_features_annual_1901_2026 + IMD Tmin',
    'All-India MAM Tmin Anomaly (°C)',
    tminYears.filter((y) => astroAnnByYear.has(y)),
    (y) => Math.sin(astroAnnByYear.get(y)!.rahuDeg * DEG2RAD),
    (y) => allIndiaThermal.get(y)!.tminMamAnom,
    '18.6-Year Rāhu Lunar Node Harmonic vs Pre-Monsoon All-India Tmin',
    'Lunar Nodal Modulation Check on Nighttime Surface Temperature (1951–2024)',
  );

  // --- 5B. Daily Ephemeris (1951–2024, n = 27,029 days) vs Deseasonalized All-India Tmin & DTR ---
  // Compute day-of-year (1..366) climatology of Tmin, Tmax, DTR so seasonal solar cycle cannot confound lunar/planetary tests!
  const doyTminSum = new Float64Array(367);
  const doyTminCnt = new Int32Array(367);
  const doyDtrSum = new Float64Array(367);
  const doyDtrCnt = new Int32Array(367);

  for (const d of dailyAllIndia.values()) {
    doyTminSum[d.doy] += d.tmin;
    doyTminCnt[d.doy] += 1;
    if (d.dtr !== null) {
      doyDtrSum[d.doy] += d.dtr;
      doyDtrCnt[d.doy] += 1;
    }
  }

  interface PairedDailyThermalAstro {
    date: string;
    tminAnom: number;
    dtrAnom: number;
    astro: AstroDailyRow;
  }

  const antDailyPairs: PairedDailyThermalAstro[] = [];
  const monDailyPairs: PairedDailyThermalAstro[] = [];

  // Also accumulate 27-Solar-Nakshatra thermal climatology (1951–2024)
  const sunNaksThermal = Array.from({ length: 27 }, (_, idx) => ({
    idx: idx + 1,
    name: '',
    nDays: 0,
    tminSum: 0,
    tmaxSum: 0,
    tmeanSum: 0,
    dtrSum: 0,
    warm25Sum: 0,
    antDays: 0,
    monDays: 0,
  }));

  const sortedDates = [...dailyAllIndia.keys()].sort();
  for (const dateStr of sortedDates) {
    const th = dailyAllIndia.get(dateStr)!;
    const ast = dailyAstroByDate.get(dateStr);
    if (!ast || th.dtr === null || th.tmax === null || th.tmean === null) continue;

    const nb = sunNaksThermal[ast.sunNaksIdx - 1];
    if (nb) {
      nb.name = ast.sunNaks;
      nb.nDays += 1;
      nb.tminSum += th.tmin;
      nb.tmaxSum += th.tmax;
      nb.tmeanSum += th.tmean;
      nb.dtrSum += th.dtr;
      nb.warm25Sum += th.warmNight25Pct;
      if (ast.isAntecedent === 1) nb.antDays += 1;
      if (ast.isMonsoon === 1) nb.monDays += 1;
    }

    const tminAnom = th.tmin - doyTminSum[th.doy] / Math.max(1, doyTminCnt[th.doy]);
    const dtrAnom = th.dtr - doyDtrSum[th.doy] / Math.max(1, doyDtrCnt[th.doy]);
    const rec: PairedDailyThermalAstro = { date: dateStr, tminAnom, dtrAnom, astro: ast };
    if (ast.isAntecedent === 1) antDailyPairs.push(rec);
    if (ast.isMonsoon === 1) monDailyPairs.push(rec);
  }

  const addDailyThermalTest = (
    test_id: string,
    scale: string,
    target_metric: string,
    arr: PairedDailyThermalAstro[],
    valFn: (r: PairedDailyThermalAstro) => number,
    maskFn: (a: AstroDailyRow) => -1 | 0 | 1,
    hypothesis: string,
    classical_basis: string,
  ) => {
    const vals = Float64Array.from(arr, valFn);
    const mask = Int8Array.from(arr, (r) => maskFn(r.astro));
    const res = runCircularBlockTest(mask, vals, 14, 1000, 600, 15, rng);
    integratedTestsRaw.push({
      test_id,
      dataset_source: 'astro_features_daily_1901_2026 + IMD Tmin/Tmax',
      scale,
      target_metric,
      hypothesis,
      classical_basis,
      test_type: 'Binary Diff (Block-Boot + Circ-Perm)',
      n_obs: res.c1 + res.c0,
      n_active: res.c1,
      effect_value: Number(res.diff.toFixed(4)),
      effect_units: 'Δ°C (deseas.)',
      ci_95_lo: Number(res.ciLo.toFixed(4)),
      ci_95_hi: Number(res.ciHi.toFixed(4)),
      p_value: Number(res.permP.toFixed(4)),
      p_raw: res.permP,
    });
  };

  // Mayuracitra Antecedent Window (Dec–May, ~10,879 days 1951–2024)
  addDailyThermalTest(
    'AST-D01-ANT-PURNIMA-TMIN',
    'Daily Mayūracitra Antecedent (1951–2024)',
    'All-India Daily Tmin Anom (°C)',
    antDailyPairs,
    (r) => r.tminAnom,
    (a) => (a.tithi >= 14 && a.tithi <= 16 ? 1 : 0),
    'Pūrṇimā (Tithi 14–16) vs Non-Pūrṇimā on Daily Nighttime Tmin',
    'BS 21 · Lunar Tide Thermal/Cloud Claim',
  );
  addDailyThermalTest(
    'AST-D02-ANT-PAKSA-DTR',
    'Daily Mayūracitra Antecedent (1951–2024)',
    'All-India Daily DTR Anom (°C)',
    antDailyPairs,
    (r) => r.dtrAnom,
    (a) => (a.tithi <= 15 ? 1 : 0),
    'Śukla Pakṣa (Waxing) vs Kṛṣṇa Pakṣa (Waning) on Antecedent DTR (Cloud Proxy)',
    'Nāradīya Mayūracitra Antecedent Garbha Window',
  );
  addDailyThermalTest(
    'AST-D03-ANT-MOON-DTR',
    'Daily Mayūracitra Antecedent (1951–2024)',
    'All-India Daily DTR Anom (°C)',
    antDailyPairs,
    (r) => r.dtrAnom,
    (a) =>
      WATERY_NAKS_1IDX.has(a.moonNaksIdx)
        ? 1
        : FIERY_DRY_NAKS_1IDX.has(a.moonNaksIdx)
          ? 0
          : -1,
    'Moon in Watery vs Fiery/Dry Nakṣatras on Antecedent DTR (Cloud Proxy)',
    'Narapati Saptanāḍī · Mayūracitra Antecedent',
  );

  // Mayuracitra Monsoon Window (Late Jun–Early Nov, ~10,166 days 1951–2024)
  addDailyThermalTest(
    'AST-D04-MON-PURNIMA-DTR',
    'Daily Mayūracitra Monsoon (1951–2024)',
    'All-India Daily DTR Anom (°C)',
    monDailyPairs,
    (r) => r.dtrAnom,
    (a) => (a.tithi >= 14 && a.tithi <= 16 ? 1 : 0),
    'Pūrṇimā (Tithi 14–16) on Monsoon DTR (Direct Cloud/Rain Suppression Proxy)',
    'BS 21 · Lunar Tide Monsoon Modulation',
  );
  addDailyThermalTest(
    'AST-D05-MON-AMAVASYA-DTR',
    'Daily Mayūracitra Monsoon (1951–2024)',
    'All-India Daily DTR Anom (°C)',
    monDailyPairs,
    (r) => r.dtrAnom,
    (a) => (a.tithi >= 29 || a.tithi === 1 ? 1 : 0),
    'Amāvāsyā (Tithi 29–30, 1) on Monsoon DTR (Cloud/Rain Proxy)',
    'BS 21 · Meghamālā',
  );
  addDailyThermalTest(
    'AST-D06-MON-MOON-DTR',
    'Daily Mayūracitra Monsoon (1951–2024)',
    'All-India Daily DTR Anom (°C)',
    monDailyPairs,
    (r) => r.dtrAnom,
    (a) =>
      WATERY_NAKS_1IDX.has(a.moonNaksIdx)
        ? 1
        : FIERY_DRY_NAKS_1IDX.has(a.moonNaksIdx)
          ? 0
          : -1,
    'Moon in Watery vs Fiery/Dry Nakṣatras on Monsoon DTR',
    'Narapati Jayacaryā Saptanāḍī · Mayūracitra Monsoon',
  );
  addDailyThermalTest(
    'AST-D07-MON-PURNIMA-TMIN',
    'Daily Mayūracitra Monsoon (1951–2024)',
    'All-India Daily Tmin Anom (°C)',
    monDailyPairs,
    (r) => r.tminAnom,
    (a) => (a.tithi >= 14 && a.tithi <= 16 ? 1 : 0),
    'Pūrṇimā (Tithi 14–16) on Monsoon Nighttime Tmin',
    'Lunar Longwave / Synoptic Modulation Check',
  );

  // --- 5C. Daily Ephemeris Matched Directly to IMD Indore 8-Station Daily Rainfall (2020–2026) ---
  const indorePath = path.join(OUT_DIR, 'imd_indore_daily_composite.csv');
  let indoreMatchedMonsoonDays = 0;
  if (fs.existsSync(indorePath)) {
    const indoreRaw = Papa.parse<Record<string, string>>(
      fs.readFileSync(indorePath, 'utf8'),
      { header: true, skipEmptyLines: true },
    ).data;
    const indoreMonPairs: Array<{ rain: number; astro: AstroDailyRow }> = [];
    for (const r of indoreRaw) {
      const ast = dailyAstroByDate.get((r.date ?? '').trim());
      const rf = Number(r.district_mean_mm);
      if (ast && ast.isMonsoon === 1 && Number.isFinite(rf)) {
        indoreMonPairs.push({ rain: rf, astro: ast });
      }
    }
    indoreMatchedMonsoonDays = indoreMonPairs.length;

    const addIndoreTest = (
      test_id: string,
      maskFn: (a: AstroDailyRow) => -1 | 0 | 1,
      hypothesis: string,
      classical_basis: string,
    ) => {
      const vals = Float64Array.from(indoreMonPairs, (r) => r.rain);
      const mask = Int8Array.from(indoreMonPairs, (r) => maskFn(r.astro));
      const res = runCircularBlockTest(mask, vals, 14, 1000, 600, 15, rng);
      integratedTestsRaw.push({
        test_id,
        dataset_source: 'astro_features_daily_1901_2026 + IMD Indore 8-Stn',
        scale: 'Daily Mayūracitra Monsoon (2020–2026)',
        target_metric: 'Indore 8-Stn Daily Rain (mm/d)',
        hypothesis,
        classical_basis,
        test_type: 'Binary Diff (Block-Boot + Circ-Perm)',
        n_obs: res.c1 + res.c0,
        n_active: res.c1,
        effect_value: Number(res.diff.toFixed(3)),
        effect_units: 'Δ mm/d',
        ci_95_lo: Number(res.ciLo.toFixed(3)),
        ci_95_hi: Number(res.ciHi.toFixed(3)),
        p_value: Number(res.permP.toFixed(4)),
        p_raw: res.permP,
      });
    };

    addIndoreTest(
      'AST-I01-INDORE-PURNIMA',
      (a) => (a.tithi >= 14 && a.tithi <= 16 ? 1 : 0),
      'Pūrṇimā Window (Tithi 14–16) in Mayūracitra Monsoon Window',
      'BS 21 · Direct ISO-Date Match on 2020–2026 Indore Gauges',
    );
    addIndoreTest(
      'AST-I02-INDORE-PAKSA',
      (a) => (a.tithi <= 15 ? 1 : 0),
      'Śukla vs Kṛṣṇa Pakṣa in Mayūracitra Monsoon Window',
      'Kṛṣi Parāśara · Bṛhat Saṃhitā (2020–2026)',
    );
    addIndoreTest(
      'AST-I03-INDORE-MOON-NAKS',
      (a) =>
        WATERY_NAKS_1IDX.has(a.moonNaksIdx)
          ? 1
          : FIERY_DRY_NAKS_1IDX.has(a.moonNaksIdx)
            ? 0
            : -1,
      'Moon in Watery vs Fiery/Dry Nakṣatras in Mayūracitra Monsoon Window',
      'Narapati Saptanāḍī (2020–2026)',
    );
    addIndoreTest(
      'AST-I04-INDORE-MARS-SUN',
      (a) => {
        const diff = norm360(a.marsDeg - a.sunDeg);
        return diff > 0 && diff <= 90 ? 1 : 0;
      },
      'Daily Mars Ahead of Sun (0°–90°) in Mayūracitra Monsoon Window',
      'Kṛṣi Parāśara 75–78 · Daily Planetary Ephemeris',
    );
  }

  // Apply global BH-FDR across all integrated astro tests
  const astQVals = benjaminiHochberg(integratedTestsRaw.map((r) => r.p_raw));
  const integratedTestsOut = integratedTestsRaw.map((r, idx) => {
    const q = astQVals[idx];
    const ciSpansZero =
      r.ci_95_lo !== null && r.ci_95_hi !== null
        ? r.ci_95_lo <= 0 && r.ci_95_hi >= 0
        : false;
    const verdict =
      q < 0.05 && !ciSpansZero
        ? 'supported'
        : r.p_raw < 0.05
          ? 'weak (fails FDR)'
          : 'not supported';
    const { p_raw: _drop, ...rest } = r;
    return {
      ...rest,
      bh_fdr_q: Number(q.toFixed(4)),
      verdict,
    };
  });

  // =========================================================================
  // Step 6: Build Rashi & 27-Solar-Nakshatra Profile Table
  // =========================================================================
  const profileRows: Record<string, unknown>[] = [];
  for (let rIdx = 1; rIdx <= 12; rIdx++) {
    const jVals = jupRashiGroups[rIdx - 1];
    const sVals = satRashiGroups[rIdx - 1];
    profileRows.push({
      profile_type: 'Jupiter_Rashi',
      index: rIdx,
      label: RASHI_NAMES[rIdx - 1],
      n_obs: jVals.length,
      mean_jjas_anom_pct: round(mean(jVals), 2),
      sd_jjas_anom_pct: round(std(jVals), 2),
      mean_tmin_c: null,
      mean_tmax_c: null,
      mean_dtr_c: null,
      warm25_pct: null,
      window_tag: WATERY_RASHIS.has(rIdx)
        ? 'Watery Rāśi'
        : FIERY_RASHIS.has(rIdx)
          ? 'Fiery Rāśi'
          : 'Earth/Air Rāśi',
    });
    profileRows.push({
      profile_type: 'Saturn_Rashi',
      index: rIdx,
      label: RASHI_NAMES[rIdx - 1],
      n_obs: sVals.length,
      mean_jjas_anom_pct: round(mean(sVals), 2),
      sd_jjas_anom_pct: round(std(sVals), 2),
      mean_tmin_c: null,
      mean_tmax_c: null,
      mean_dtr_c: null,
      warm25_pct: null,
      window_tag: WATERY_RASHIS.has(rIdx)
        ? 'Watery Rāśi'
        : FIERY_RASHIS.has(rIdx)
          ? 'Fiery Rāśi'
          : 'Earth/Air Rāśi',
    });
  }
  for (const nb of sunNaksThermal) {
    const tag =
      nb.monDays > nb.nDays * 0.5
        ? 'Mayūracitra Monsoon'
        : nb.antDays > nb.nDays * 0.5
          ? 'Mayūracitra Antecedent'
          : 'Transition';
    profileRows.push({
      profile_type: 'Solar_Nakshatra_Thermal',
      index: nb.idx,
      label: nb.name.replace(/_/g, ' '),
      n_obs: nb.nDays,
      mean_jjas_anom_pct: null,
      sd_jjas_anom_pct: null,
      mean_tmin_c: round(nb.tminSum / Math.max(1, nb.nDays), 2),
      mean_tmax_c: round(nb.tmaxSum / Math.max(1, nb.nDays), 2),
      mean_dtr_c: round(nb.dtrSum / Math.max(1, nb.nDays), 2),
      warm25_pct: round(nb.warm25Sum / Math.max(1, nb.nDays), 1),
      window_tag: tag,
    });
  }

  // =========================================================================
  // Step 7: Full 1952–2024 Expanding-Origin Ablation (Extended Beyond 2016!)
  // =========================================================================
  console.log('=== Step 3: Running Extended 1952–2024 & 1996–2024 (29-Yr!) Expanding-Origin Ablation ===');

  interface AblRow {
    year: number;
    y: number;
    physOcean: number[];
    tminDtr: number[];
    tmaxFeat: number[];
    newAstro: number[];
  }

  const parseOpt = (s?: string) => {
    if (!s || !s.trim()) return null;
    const v = Number(s);
    return Number.isFinite(v) ? v : null;
  };

  const ablRows: AblRow[] = [];
  for (let yr = 1952; yr <= 2024; yr++) {
    const ph = physByYear.get(yr);
    const th = allIndiaThermal.get(yr);
    const tm = tmaxAllIndiaByYear.get(yr);
    const ast = causalAstroByYear.get(yr);
    const ann = astroAnnByYear.get(yr);
    const y = allIndiaGridRain.get(yr);
    if (!ph || !th || !tm || !ast || !ann || y === undefined) continue;

    const nMam = parseOpt(ph.nino34_mam);
    const nMay = parseOpt(ph.nino34_may);
    const nTend = parseOpt(ph.nino34_tendency_may_minus_djf);
    const sMam = parseOpt(ph.soi_mam);
    const sMay = parseOpt(ph.soi_may);
    const sTend = parseOpt(ph.soi_tendency_may_minus_djf);
    const dMam = parseOpt(ph.dmi_mam);
    const dMay = parseOpt(ph.dmi_may);
    const nwTmin = nwMamTminAnom.get(yr);
    const nwDtr = nwMamDtrAnom.get(yr);
    const cenTmin = centralMamTminAnom.get(yr);

    if (
      [
        nMam, nMay, nTend, sMam, sMay, sTend, dMam, dMay,
        nwTmin, nwDtr, cenTmin,
      ].some((v) => v === null || v === undefined || !Number.isFinite(v))
    ) {
      continue;
    }

    ablRows.push({
      year: yr,
      y,
      physOcean: [
        nMam!, nMay!, nTend!, sMam!, sMay!, sTend!, dMam!, dMay!,
      ],
      tminDtr: [
        th.tminMamAnom,
        th.tminMay,
        th.dtrMamAnom,
        th.dtrMay,
        th.warmNight25MamPct,
        nwTmin!,
        nwDtr!,
        cenTmin!,
      ],
      tmaxFeat: [tm.mamAnom, tm.may, tm.ge40Mam],
      // Strictly causal pre-31-May ephemeris features derived from astro_features_daily & Samvatsara
      newAstro: [
        Math.sin(ast.may31_jup * DEG2RAD),
        Math.cos(ast.may31_jup * DEG2RAD),
        Math.sin(ast.may31_sat * DEG2RAD),
        Math.cos(ast.may31_sat * DEG2RAD),
        Math.sin(ast.may31_rahu * DEG2RAD),
        Math.cos(ast.may31_rahu * DEG2RAD),
        Math.sin((2 * Math.PI * ann.samvatsara60) / 60),
        Math.cos((2 * Math.PI * ann.samvatsara60) / 60),
        ast.may31_mars_ahead_sun,
        ast.may31_sat_mars_conj30,
        ast.may31_jup_sat_sep_cos,
        ast.may31_saptanadi_balance,
        ast.ant_watery_planets_mean,
        ast.ant_ven_combust_frac,
        ast.mesa_benefic_wd,
      ],
    });
  }

  const modelSpecs: Array<{
    id: string;
    label: string;
    lambda: number;
    getX: (r: AblRow) => number[];
  }> = [
    { id: 'CLIM', label: 'Climatology Baseline', lambda: 1, getX: () => [] },
    {
      id: 'ASTRO-NEW-15',
      label: 'New 1901–2026 Ephemeris Only (15 Pre-31-May Features incl. Rāhu & Saṃvatsara)',
      lambda: 35,
      getX: (r) => r.newAstro,
    },
    {
      id: 'IMD-TMIN-DTR',
      label: 'Pre-31-May IMD 1° Tmin + DTR + Warm Nights Only',
      lambda: 25,
      getX: (r) => r.tminDtr,
    },
    {
      id: 'PHYS-OCEAN-ATMOS',
      label: 'Pre-31-May Coupled ENSO + SOI + IOD (Full 1952–2024 Span)',
      lambda: 22,
      getX: (r) => r.physOcean,
    },
    {
      id: 'PHYS-OCEAN-PLUS-NEW-ASTRO',
      label: 'Coupled ENSO + SOI + IOD + New 1901–2026 Ephemeris (15 Features)',
      lambda: 35,
      getX: (r) => [...r.physOcean, ...r.newAstro],
    },
    {
      id: 'PHYS-OCEAN-PLUS-THERMAL',
      label: 'Coupled Ocean–Atmos + IMD 1° Tmax/Tmin/DTR',
      lambda: 32,
      getX: (r) => [...r.physOcean, ...r.tmaxFeat, ...r.tminDtr],
    },
    {
      id: 'PHYS-ALL-PLUS-NEW-ASTRO',
      label: 'Full Physical + IMD Thermal + New 1901–2026 Ephemeris (15 Features)',
      lambda: 45,
      getX: (r) => [...r.physOcean, ...r.tmaxFeat, ...r.tminDtr, ...r.newAstro],
    },
  ];

  const ablationOut: Record<string, unknown>[] = [];
  for (const win of [
    { label: 'Expanding CV (1975–2024)', start: 1975, end: 2024 },
    { label: 'Extended Holdout (1996–2024)', start: 1996, end: 2024 },
    { label: 'Recent Decade Holdout (2015–2024)', start: 2015, end: 2024 },
  ]) {
    const testRows = ablRows.filter((r) => r.year >= win.start && r.year <= win.end);
    const actual = testRows.map((r) => r.y);
    for (const sp of modelSpecs) {
      const preds: number[] = [];
      for (const tr of testRows) {
        const train = ablRows.filter((r) => r.year < tr.year);
        if (sp.id === 'CLIM') {
          preds.push(mean(train.map((r) => r.y)) ?? 0);
        } else {
          preds.push(
            ridgePredict(
              train.map((r) => sp.getX(r)),
              train.map((r) => r.y),
              sp.getX(tr),
              sp.lambda,
            ),
          );
        }
      }
      const ev = evalPredictions(actual, preds);
      ablationOut.push({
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

  // =========================================================================
  // Step 8: Write Permanent Compact Outputs into public/assets/aistudio/
  // =========================================================================
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_tmin_dtr_regional_annual_1951_2024.csv'),
    toCsv(Object.keys(regionalRows[0]), regionalRows) + '\n',
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_tmin_dtr_grid_climatology_1951_2024.csv'),
    toCsv(Object.keys(gridClimRows[0]), gridClimRows) + '\n',
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_tmin_dtr_monsoon_tests.csv'),
    toCsv(Object.keys(tminTestsOut[0]), tminTestsOut) + '\n',
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'astro_1901_2026_integrated_tests.csv'),
    toCsv(Object.keys(integratedTestsOut[0]), integratedTestsOut) + '\n',
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'astro_1901_2026_rashi_samvatsara_profile.csv'),
    toCsv(Object.keys(profileRows[0]), profileRows) + '\n',
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'tmin_dtr_astro_ablation_1952_2024.csv'),
    toCsv(Object.keys(ablationOut[0]), ablationOut) + '\n',
  );

  const allIndiaRows = regionalRows.filter((r) => r.region === 'All India');
  const warmestTminYr = [...allIndiaRows].sort(
    (a, b) => Number(b.annual_tmin_c) - Number(a.annual_tmin_c),
  )[0];
  const narrowestDtrYr = [...allIndiaRows].sort(
    (a, b) => Number(a.annual_dtr_c) - Number(b.annual_dtr_c),
  )[0];

  const auditJson = {
    generated_at: new Date().toISOString(),
    imd_tmin_dtr: {
      source_files_count: tminFiles.length,
      year_span: `${tminYears[0]}–${tminYears[tminYears.length - 1]}`,
      total_daily_tmin_observations: totalTminRows,
      total_paired_dtr_observations: totalPairedDtrRows,
      unique_1deg_grid_cells: cells.size,
      unique_days: dailyAllIndia.size,
      lowest_grid_tmin: globalLowestTmin,
      highest_grid_tmin: globalHighestTmin,
      warmest_all_india_night_year: warmestTminYr?.year ?? null,
      warmest_all_india_annual_tmin_c: warmestTminYr?.annual_tmin_c ?? null,
      narrowest_all_india_dtr_year: narrowestDtrYr?.year ?? null,
      narrowest_all_india_dtr_c: narrowestDtrYr?.annual_dtr_c ?? null,
      regional_trends: regionalTrends,
      fdr_significant_tests_count: tminTestsOut.filter(
        (t) => t.significant_fdr_005 === 'Yes',
      ).length,
      total_tests_count: tminTestsOut.length,
    },
    astro_1901_2026: {
      annual_file: 'astro_features_annual_1901_2026.csv',
      daily_file: 'astro_features_daily_1901_2026.csv',
      annual_years: astroAnnByYear.size,
      daily_rows: dailyAstroList.length,
      daily_thermal_antecedent_days: antDailyPairs.length,
      daily_thermal_monsoon_days: monDailyPairs.length,
      daily_indore_monsoon_days: indoreMatchedMonsoonDays,
      supported_tests_count: integratedTestsOut.filter(
        (t) => t.verdict === 'supported',
      ).length,
      weak_tests_count: integratedTestsOut.filter((t) =>
        t.verdict.startsWith('weak'),
      ).length,
      total_tests_count: integratedTestsOut.length,
    },
    ablation_summary: ablationOut,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'tmin_dtr_astro_1901_2026_audit.json'),
    JSON.stringify(auditJson, null, 2) + '\n',
  );

  console.log('\n--- IMD 1°×1° Tmin, Tmean & DTR Regional Trends (1951–2024) ---');
  console.table(
    regionalTrends.map((t) => ({
      region: t.region,
      tmin_sen: t.tmin_ann_sen_c_per_decade,
      tmin_p: t.tmin_ann_mk_p,
      tmean_sen: t.tmean_ann_sen_c_per_decade,
      dtr_sen: t.dtr_ann_sen_c_per_decade,
      dtr_p: t.dtr_ann_mk_p,
      warm25_sen: t.warm25_mam_sen_pct_per_decade,
    })),
  );

  console.log('\n--- FDR-Significant IMD Tmin / DTR Monsoon & Onset Tests ---');
  console.table(
    tminTestsOut
      .filter((t) => t.significant_fdr_005 === 'Yes')
      .map((t) => ({
        timing: t.timing,
        predictor: t.predictor,
        target: t.target,
        n: t.n_years,
        r: t.pearson_r,
        R2: t.r_squared_pct,
        q: t.bh_fdr_q,
      })),
  );

  console.log('\n--- Integrated 1901–2026 Ephemeris Falsification Tests (BH-FDR) ---');
  console.table(
    integratedTestsOut.map((t) => ({
      id: t.test_id,
      scale: t.scale,
      n: t.n_obs,
      effect: `${t.effect_value} ${t.effect_units}`,
      p: t.p_value,
      q: t.bh_fdr_q,
      verdict: t.verdict,
    })),
  );

  console.log('\n--- Extended 1952–2024 & 1996–2024 (29-Yr) Causal Ablation ---');
  console.table(ablationOut);
}

main();
