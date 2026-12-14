/**
 * Precession-Corrected Tropical vs. Sidereal Ablation Pipeline (1951–2026 & 1901–2024)
 *
 * Tests whether correcting for axial precession (Varahamihira ~550 CE drift ≈ 20.6° / 20.9 days
 * and full Lahiri-to-Tropical 0° ayanamsa ≈ 23.9°–24.2° / 24.2–24.6 days) alters the empirical
 * skill of:
 *   1) Tier 2 Solar-Naksatra & Atmospheric ITK rules (Mayuracitra v.17 Mula–Bharani / Ardra–Svati,
 *      Garbha-Laksana pre-monsoon thermal windows, Brihat Samhita 23.5 opening-phase rain), and
 *   2) Tier 3 Purely Astrological / Jyotisa planetary rules (Jupiter, Saturn, Mars, Rahu, Mesa Sankranti).
 *
 * Strictly zero leakage:
 *   - Holdout models fit exclusively on 1951–2016 (n=66), tested OOS on 2017–2026 (n=10) & 2021–2026 (n=6).
 *   - All p-values evaluated with linear detrending + circular block bootstrap (L=4, B=2000) & BH-FDR.
 *
 * Outputs (public/assets/aistudio/):
 *   - pub_verification_precession_ablation.csv
 *   - pub_verification_precession_summary.json
 */

import fs from 'fs';
import path from 'path';
import Papa from 'papaparse';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets', 'aistudio');

// ---------------------------------------------------------------------------
// 1. Astronomical & Statistical Primitives
// ---------------------------------------------------------------------------
const DEG = Math.PI / 180;
const normDeg = (d: number): number => ((d % 360) + 360) % 360;

/** IAU-2006 mean Lahiri ayanamsa (degrees): 23.8571° at J2000.0, +50.28796"/yr */
const lahiriAyanamsaDeg = (year: number): number =>
  23.857092 + (year - 2000) * (50.28796 / 3600);

/** Drift from Varahamihira composition epoch (~550 CE) to target year (degrees) */
const driftFrom550CeDeg = (year: number): number =>
  lahiriAyanamsaDeg(year) - lahiriAyanamsaDeg(550);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mean = (arr: number[]): number =>
  arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : NaN;

const sd = (arr: number[], ddof = 1): number => {
  if (arr.length <= ddof) return NaN;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / (arr.length - ddof));
};

function pearsonR(x: number[], y: number[]): number {
  if (x.length !== y.length || x.length < 3) return NaN;
  const mx = mean(x);
  const my = mean(y);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i] - mx;
    const b = y[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const den = Math.sqrt(dx * dy);
  return den === 0 ? 0 : num / den;
}

function rankArray(vals: number[]): number[] {
  const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(vals.length);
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

const spearmanRho = (x: number[], y: number[]): number =>
  x.length === y.length && x.length >= 3 ? pearsonR(rankArray(x), rankArray(y)) : NaN;

function logGamma(z: number): number {
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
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
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
}

function regIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function corrPValue(r: number, df: number): number {
  if (!Number.isFinite(r) || df <= 0) return 1;
  if (Math.abs(r) >= 0.9999999) return 0;
  const t = Math.abs(r) * Math.sqrt(df / (1 - r * r));
  return Math.min(1, Math.max(0, regIncompleteBeta(df / (df + t * t), df / 2, 0.5)));
}

function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

function bhFdr(pValues: number[]): number[] {
  const m = pValues.length;
  const idx = pValues.map((p, i) => ({ p: Number.isFinite(p) ? p : 1, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let prev = 1;
  for (let rank = m; rank >= 1; rank--) {
    const val = Math.min(prev, Math.min(1, (idx[rank - 1].p * m) / rank));
    q[idx[rank - 1].i] = val;
    prev = val;
  }
  return q;
}

function linearDetrend(years: number[], vals: number[]): number[] {
  const n = years.length;
  if (n < 3) return [...vals];
  const mx = mean(years);
  const my = mean(vals);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (years[i] - mx) * (vals[i] - my);
    den += (years[i] - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = my - slope * mx;
  return vals.map((v, i) => v - (intercept + slope * years[i]));
}

function detrendedBlockBootstrapTest(
  years: number[],
  x: number[],
  y: number[],
  blockLen = 4,
  nBoot = 2000,
  seed = 202612,
): { rDetrended: number; pBlockBoot: number } {
  const n = years.length;
  if (n < 8) return { rDetrended: NaN, pBlockBoot: 1 };
  const xd = linearDetrend(years, x);
  const yd = linearDetrend(years, y);
  const rObs = pearsonR(xd, yd);
  const rng = mulberry32(seed);
  const nBlocks = Math.ceil(n / blockLen);
  let exceed = 0;
  for (let b = 0; b < nBoot; b++) {
    const yPerm: number[] = [];
    for (let k = 0; k < nBlocks; k++) {
      const start = Math.floor(rng() * n);
      for (let j = 0; j < blockLen && yPerm.length < n; j++) {
        yPerm.push(yd[(start + j) % n]);
      }
    }
    if (Math.abs(pearsonR(xd, yPerm)) >= Math.abs(rObs)) exceed++;
  }
  return { rDetrended: rObs, pBlockBoot: (exceed + 1) / (nBoot + 1) };
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) M[pivot][col] = 1e-12;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

function olsResiduals(X: number[][], y: number[]): number[] {
  const n = y.length;
  const p = X[0].length + 1;
  const Z = X.map((row) => [1, ...row]);
  const ZtZ = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Zty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      Zty[j] += Z[i][j] * y[i];
      for (let k = 0; k < p; k++) ZtZ[j][k] += Z[i][j] * Z[i][k];
    }
  }
  for (let j = 1; j < p; j++) ZtZ[j][j] += 1e-8;
  const beta = solveLinearSystem(ZtZ, Zty);
  return y.map((yi, i) => yi - beta.reduce((s, bj, j) => s + bj * Z[i][j], 0));
}

function partialCorrelation(x: number[], y: number[], controls: number[][]): { r: number; p: number } {
  const n = x.length;
  const k = controls[0]?.length ?? 0;
  if (n < k + 4) return { r: NaN, p: 1 };
  const rx = olsResiduals(controls, x);
  const ry = olsResiduals(controls, y);
  const r = pearsonR(rx, ry);
  return { r, p: corrPValue(r, n - k - 2) };
}

function fitRidge(XTrain: number[][], yTrain: number[], alpha: number) {
  const n = XTrain.length;
  const p = XTrain[0].length;
  const means = new Array<number>(p).fill(0);
  const stds = new Array<number>(p).fill(1);
  for (let j = 0; j < p; j++) {
    const col = XTrain.map((r) => r[j]);
    means[j] = mean(col);
    const s = sd(col, 0);
    stds[j] = s > 1e-9 ? s : 1;
  }
  const yMean = mean(yTrain);
  const Z = XTrain.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const ZtZ = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Zty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const yc = yTrain[i] - yMean;
    for (let j = 0; j < p; j++) {
      Zty[j] += Z[i][j] * yc;
      for (let k = 0; k < p; k++) ZtZ[j][k] += Z[i][j] * Z[i][k];
    }
  }
  for (let j = 0; j < p; j++) ZtZ[j][j] += alpha;
  const coef = solveLinearSystem(ZtZ, Zty);
  const predictOne = (row: number[]) =>
    yMean + row.reduce((s, v, j) => s + ((v - means[j]) / stds[j]) * coef[j], 0);
  const trainResid = XTrain.map((r, i) => yTrain[i] - predictOne(r));
  const trainRmse = Math.sqrt(mean(trainResid.map((e) => e * e)));
  return { predict: (X: number[][]) => X.map(predictOne), trainRmse };
}

const catOf = (pct: number): 0 | 1 | 2 => (pct < 90 ? 0 : pct > 110 ? 2 : 1);

function heidkeSkillScore(actualCats: number[], predCats: number[]): number {
  const n = actualCats.length;
  if (!n) return 0;
  const cm = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < n; i++) cm[actualCats[i]][predCats[i]]++;
  const hits = cm[0][0] + cm[1][1] + cm[2][2];
  let expected = 0;
  for (let c = 0; c < 3; c++) {
    const rowSum = cm[c][0] + cm[c][1] + cm[c][2];
    const colSum = cm[0][c] + cm[1][c] + cm[2][c];
    expected += (rowSum * colSum) / n;
  }
  const denom = n - expected;
  return denom <= 1e-12 ? 0 : (hits - expected) / denom;
}

function evalHoldout(
  actual: number[],
  pred: number[],
  predSigma: number,
  climMean: number,
  climProbs: [number, number, number],
) {
  const n = actual.length;
  const rmse = Math.sqrt(mean(actual.map((a, i) => (pred[i] - a) ** 2)));
  const mae = mean(actual.map((a, i) => Math.abs(pred[i] - a)));
  const r = sd(pred, 0) > 1e-9 ? pearsonR(actual, pred) : 0;
  const actCat = actual.map(catOf);
  const prCat = pred.map(catOf);
  const hitRate = (actCat.filter((c, i) => c === prCat[i]).length / n) * 100;
  const hss = heidkeSkillScore(actCat, prCat);

  const rps = (p: [number, number, number], obs: 0 | 1 | 2) => {
    const o = [obs === 0 ? 1 : 0, obs === 1 ? 1 : 0, obs === 2 ? 1 : 0];
    const c1 = p[0] - o[0];
    const c2 = p[0] + p[1] - (o[0] + o[1]);
    return c1 * c1 + c2 * c2;
  };
  let rpsSum = 0;
  let rpsClimSum = 0;
  const sig = Math.max(3, predSigma);
  for (let i = 0; i < n; i++) {
    const pDef = normalCdf((90 - pred[i]) / sig);
    const pLe110 = normalCdf((110 - pred[i]) / sig);
    const probs: [number, number, number] = [pDef, Math.max(0, pLe110 - pDef), Math.max(0, 1 - pLe110)];
    rpsSum += rps(probs, actCat[i]);
    rpsClimSum += rps(climProbs, actCat[i]);
  }
  const rpss = rpsClimSum > 0 ? 1 - rpsSum / rpsClimSum : 0;
  const mseClim = mean(actual.map((a) => (climMean - a) ** 2));
  const msess = mseClim > 0 ? 1 - (rmse * rmse) / mseClim : 0;
  return { r, rmse, mae, hitRate, hss, rpss, msess };
}

function loadCsv<T = Record<string, unknown>>(filename: string): T[] {
  const text = fs.readFileSync(path.join(ASSETS_DIR, filename), 'utf8');
  return Papa.parse<T>(text, { header: true, dynamicTyping: true, skipEmptyLines: true }).data;
}

const num = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && v.trim() !== '') {
    const p = Number(v.trim());
    return Number.isFinite(p) ? p : NaN;
  }
  return NaN;
};

const round = (v: number, d = 4): number => (Number.isFinite(v) ? Number(v.toFixed(d)) : NaN);

// ---------------------------------------------------------------------------
// 2. Load All Required Datasets
// ---------------------------------------------------------------------------
const wholeIndiaRaw = loadCsv<Record<string, unknown>>(
  'All_India_Monthly_and_Seasonal_Rainfall__mm__Series___Whole_India.xlsx_-_Whole_India_e695533b.csv',
);
const physRaw = loadCsv<Record<string, unknown>>('Physical_Climate_Indices_1871_2026.csv');
const eqwinRaw = loadCsv<Record<string, unknown>>('ERA5_EQUINOO_EQWIN_1951_2026.csv');
const onsetRaw = loadCsv<Record<string, unknown>>('IMD_Kerala_Onset_Dates_1901_2026_0a191105.csv');
const reg2526Raw = loadCsv<Record<string, unknown>>('IMD_Regional_Seasonal_Targets_2025_2026_344ca282.csv');
const tmaxRaw = loadCsv<Record<string, unknown>>('imd_tmax_regional_annual_1951_2024.csv');
const tminRaw = loadCsv<Record<string, unknown>>('imd_tmin_dtr_regional_annual_1951_2024.csv');
const era5Raw = loadCsv<Record<string, unknown>>('era5_premonsoon_annual_1951_2026.csv');
const astroDailyRaw = loadCsv<Record<string, unknown>>('astro_features_daily_1901_2026_3c4c6d92.csv');
const indoreDailyRaw = loadCsv<Record<string, unknown>>('imd_indore_daily_composite.csv');
const solarNaksRaw = loadCsv<Record<string, unknown>>('imd_gridded_solar_naksatras.csv');

// Whole-India monthly rainfall (1901–2024)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const monthlyRain = new Map<number, number[]>(); // 1-indexed month 1..12 -> arr[0..11]
const jjasMmMap = new Map<number, number>();
for (const r of wholeIndiaRaw) {
  const y = num(r.Year);
  if (!Number.isFinite(y) || y < 1901) continue;
  const vals = MONTHS.map((m) => num(r[m]));
  if (vals.every(Number.isFinite)) {
    monthlyRain.set(y, vals);
    jjasMmMap.set(y, vals[5] + vals[6] + vals[7] + vals[8]);
  }
}

// Compute train LPA baseline strictly on 1951–2016
const trainJjasMms: number[] = [];
const trainMonthMms: number[][] = Array.from({ length: 12 }, () => []);
for (let y = 1951; y <= 2016; y++) {
  const m = monthlyRain.get(y);
  if (!m) continue;
  trainJjasMms.push(m[5] + m[6] + m[7] + m[8]);
  for (let k = 0; k < 12; k++) trainMonthMms[k].push(m[k]);
}
const jjasLpaTrain = mean(trainJjasMms);
const monthLpaTrain = trainMonthMms.map((arr) => mean(arr));

// All-India JJAS % LPA & monthly % LPA (1901–2026)
const jjasPctMap = new Map<number, number>();
const junPctMap = new Map<number, number>();
const mayPctMap = new Map<number, number>();
const jasPctMap = new Map<number, number>();
for (const [y, m] of monthlyRain.entries()) {
  jjasPctMap.set(y, ((m[5] + m[6] + m[7] + m[8]) / jjasLpaTrain) * 100);
  junPctMap.set(y, (m[5] / monthLpaTrain[5]) * 100);
  mayPctMap.set(y, (m[4] / monthLpaTrain[4]) * 100);
  const jasLpa = monthLpaTrain[6] + monthLpaTrain[7] + monthLpaTrain[8];
  jasPctMap.set(y, ((m[6] + m[7] + m[8]) / jasLpa) * 100);
}
// Bridge 2025 & 2026 from official IMD Regional Seasonal Targets
for (const r of reg2526Raw) {
  if (String(r.Region) !== 'All_India') continue;
  const y = num(r.Year);
  const jjas = num(r.JJAS_PctLPA ?? r.JJAS_Pct_LPA);
  const jun = num(r.Jun_PctLPA ?? r.Jun_Pct_LPA);
  const jul = num(r.Jul_PctLPA ?? r.Jul_Pct_LPA);
  const aug = num(r.Aug_PctLPA ?? r.Aug_Pct_LPA);
  const sep = num(r.Sep_PctLPA ?? r.Sep_Pct_LPA);
  if (Number.isFinite(y) && Number.isFinite(jjas)) {
    jjasPctMap.set(y, jjas);
    junPctMap.set(y, jun);
    const jasLpa = monthLpaTrain[6] + monthLpaTrain[7] + monthLpaTrain[8];
    const jasWeighted =
      ((jul / 100) * monthLpaTrain[6] +
        (aug / 100) * monthLpaTrain[7] +
        (sep / 100) * monthLpaTrain[8]) /
      jasLpa;
    jasPctMap.set(y, jasWeighted * 100);
  }
}

// Kerala Onset Anomaly (1901–2026)
const onsetMap = new Map<number, number>();
for (const r of onsetRaw) {
  const y = num(r.Year);
  const anom = num(r.Onset_Anomaly_Days_vs_June1 ?? r.Anomaly_Days_vs_June1 ?? r.Onset_Anomaly_Days);
  if (Number.isFinite(y) && Number.isFinite(anom)) onsetMap.set(y, anom);
}

// Monthly All-India Tmax (1951–2024)
const TMAX_COLS = [
  'jan_tmax_c', 'feb_tmax_c', 'mar_tmax_c', 'apr_tmax_c', 'may_tmax_c', 'jun_tmax_c',
  'jul_tmax_c', 'aug_tmax_c', 'sep_tmax_c', 'oct_tmax_c', 'nov_tmax_c', 'dec_tmax_c',
] as const;
const monthlyTmax = new Map<number, number[]>();
for (const r of tmaxRaw) {
  if (String(r.region) !== 'All India') continue;
  const y = num(r.year);
  const vals = TMAX_COLS.map((c) => num(r[c]));
  if (Number.isFinite(y) && vals.every(Number.isFinite)) monthlyTmax.set(y, vals);
}

// Tmin/DTR (1951–2024)
const tminMap = new Map<number, { mamDtr: number; mayDtr: number; jfDtr: number }>();
for (const r of tminRaw) {
  if (String(r.region) !== 'All India') continue;
  const y = num(r.year);
  if (Number.isFinite(y)) {
    tminMap.set(y, {
      mamDtr: num(r.mam_dtr_c),
      mayDtr: num(r.may_dtr_c),
      jfDtr: num(r.jf_dtr_c),
    });
  }
}

// ERA5 Pre-Monsoon (1951–2026)
const era5Map = new Map<number, Record<string, number>>();
for (const r of era5Raw) {
  const y = num(r.year);
  if (!Number.isFinite(y)) continue;
  era5Map.set(y, {
    mamT2m: num(r.india_mam_t2m_c),
    mayT2m: num(r.india_may_t2m_c),
    mamRh: num(r.india_mam_rh_pct),
    djfRh: num(r.india_djf_rh_pct),
    mayRh: num(r.india_may_rh_pct),
    mslpGradMam: num(r.mslp_grad_as_minus_nw_mam_hpa),
    mslpGradMay: num(r.mslp_grad_as_minus_nw_may_hpa),
    vayuSwMay: num(r.vayu_may_nairutya_sw_pct),
    vayuSwMam: num(r.vayu_mam_nairutya_sw_pct),
    vayuNeMam: num(r.vayu_mam_ishanya_ne_pct),
    vayuNeDjf: num(r.vayu_djf_ishanya_ne_pct),
  });
}

// Physical Tier 1 Controls (1951–2026)
const physByYM = new Map<string, { nino: number; soi: number; dmi: number }>();
for (const r of physRaw) {
  const y = num(r.Year);
  const m = num(r.Month);
  if (!Number.isFinite(y) || !Number.isFinite(m)) continue;
  physByYM.set(`${y}-${m}`, {
    nino: num(r.Nino34_Anom),
    soi: num(r.SOI),
    dmi: num(r.DMI_IOD),
  });
}
const eqwinByYM = new Map<string, number>();
for (const r of eqwinRaw) {
  const y = num(r.Year ?? r.year);
  const m = num(r.Month ?? r.month);
  const v = num(r.EQWIN ?? r.EQUINOO_EQWIN ?? r.eqwin);
  if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(v)) {
    eqwinByYM.set(`${y}-${m}`, v);
  }
}

interface Tier1Year {
  ninoMam: number;
  ninoTend: number;
  soiMam: number;
  soiTend: number;
  dmiMam: number;
  eqwinMam: number;
}
const tier1Map = new Map<number, Tier1Year>();
for (let y = 1951; y <= 2026; y++) {
  const getArr = (pairs: [number, number][], fn: (k: string) => number) =>
    pairs.map(([yr, mo]) => fn(`${yr}-${mo}`)).filter(Number.isFinite);
  const djfPairs: [number, number][] = [
    [y - 1, 12],
    [y, 1],
    [y, 2],
  ];
  const mamPairs: [number, number][] = [
    [y, 3],
    [y, 4],
    [y, 5],
  ];
  const ninoDjf = mean(getArr(djfPairs, (k) => physByYM.get(k)?.nino ?? NaN));
  const ninoMam = mean(getArr(mamPairs, (k) => physByYM.get(k)?.nino ?? NaN));
  const ninoMay = physByYM.get(`${y}-5`)?.nino ?? ninoMam;
  const soiDjf = mean(getArr(djfPairs, (k) => physByYM.get(k)?.soi ?? NaN));
  const soiMam = mean(getArr(mamPairs, (k) => physByYM.get(k)?.soi ?? NaN));
  const soiMay = physByYM.get(`${y}-5`)?.soi ?? soiMam;
  const dmiMam = mean(getArr(mamPairs, (k) => physByYM.get(k)?.dmi ?? NaN));
  const eqwinMam = mean(getArr(mamPairs, (k) => eqwinByYM.get(k) ?? NaN));
  tier1Map.set(y, {
    ninoMam,
    ninoTend: ninoMay - ninoDjf,
    soiMam,
    soiTend: soiMay - soiDjf,
    dmiMam,
    eqwinMam: Number.isFinite(eqwinMam) ? eqwinMam : 0,
  });
}

// ---------------------------------------------------------------------------
// 3. Exact Daily Ephemeris Analysis (Sidereal vs. ~550 CE vs. 0° Tropical)
// ---------------------------------------------------------------------------
type FrameKey = 'sidereal' | 'epoch550' | 'tropical';

interface DailyAstro {
  date: string;
  year: number;
  month: number;
  day: number;
  weekday: number; // 0=Sun..6=Sat
  sunSid: number;
  marsSid: number;
  mercSid: number;
  jupSid: number;
  venSid: number;
  satSid: number;
  rahuSid: number;
  tithi: number;
}

const dailyAstroByYear = new Map<number, DailyAstro[]>();
const may31ByYear = new Map<number, DailyAstro>();
const dailyAstroByDate = new Map<string, DailyAstro>();

for (const r of astroDailyRaw) {
  const date = String(r.Date ?? '');
  const year = num(r.Year);
  const month = num(r.Month);
  const day = num(r.Day);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) continue;
  const dt = new Date(Date.UTC(year, month - 1, day));
  const rec: DailyAstro = {
    date,
    year,
    month,
    day,
    weekday: dt.getUTCDay(),
    sunSid: num(r.Sun_Sidereal_Deg),
    marsSid: num(r.Mars_Sidereal_Deg),
    mercSid: num(r.Mercury_Sidereal_Deg),
    jupSid: num(r.Jupiter_Sidereal_Deg),
    venSid: num(r.Venus_Sidereal_Deg),
    satSid: num(r.Saturn_Sidereal_Deg),
    rahuSid: num(r.Rahu_Sidereal_Deg),
    tithi: num(r.Tithi),
  };
  let arr = dailyAstroByYear.get(year);
  if (!arr) {
    arr = [];
    dailyAstroByYear.set(year, arr);
  }
  arr.push(rec);
  dailyAstroByDate.set(date, rec);
  if (month === 5 && day === 31) may31ByYear.set(year, rec);
}

function frameShiftDeg(frame: FrameKey, year: number): number {
  if (frame === 'sidereal') return 0;
  if (frame === 'epoch550') return driftFrom550CeDeg(year);
  return lahiriAyanamsaDeg(year);
}

/**
 * Mayuracitra v.17 exact ecliptic solar spans:
 *   Antecedent: Mula (240.0°) through end of Bharani (26.6667°) -> wraps 360°
 *   Monsoon:    Ardra (66.6667°) through end of Svati (200.0°)
 */
const inMayurAntecedent = (lon: number): boolean => lon >= 240 || lon < 80 / 3;
const inMayurMonsoon = (lon: number): boolean => lon >= 200 / 3 && lon < 200;

/**
 * Compute exact per-year month-fraction weights from daily ephemeris for a given frame,
 * so monthly All-India rainfall & monthly IMD Tmax are aggregated strictly over the exact
 * astronomical window of that frame (zero ad-hoc rounding).
 */
function computeWindowStatsForYear(year: number, frame: FrameKey) {
  const prevDays = dailyAstroByYear.get(year - 1) ?? [];
  const currDays = dailyAstroByYear.get(year) ?? [];
  const anteWeightsPrev = new Array<number>(12).fill(0);
  const anteWeightsCurr = new Array<number>(12).fill(0);
  const monWeightsCurr = new Array<number>(12).fill(0);
  const monthLenPrev = new Array<number>(12).fill(0);
  const monthLenCurr = new Array<number>(12).fill(0);

  let anteStartDate = '';
  let anteEndDate = '';
  let monStartDate = '';
  let monEndDate = '';
  let mesaBeneficWeekday = NaN;

  for (const d of prevDays) {
    monthLenPrev[d.month - 1]++;
    if (d.month >= 10) {
      const lon = normDeg(d.sunSid + frameShiftDeg(frame, d.year));
      if (inMayurAntecedent(lon)) {
        anteWeightsPrev[d.month - 1]++;
        if (!anteStartDate) anteStartDate = d.date;
      }
    }
  }

  let prevSunLon = NaN;
  for (const d of currDays) {
    monthLenCurr[d.month - 1]++;
    const lon = normDeg(d.sunSid + frameShiftDeg(frame, d.year));
    if (d.month <= 6 && inMayurAntecedent(lon)) {
      anteWeightsCurr[d.month - 1]++;
      anteEndDate = d.date;
    }
    if (inMayurMonsoon(lon)) {
      monWeightsCurr[d.month - 1]++;
      if (!monStartDate) monStartDate = d.date;
      monEndDate = d.date;
    }
    // Mesa Sankranti ingress: crossing 355° -> 5° (0° Aries)
    if (Number.isFinite(prevSunLon) && prevSunLon > 350 && lon < 15) {
      // Benefic weekdays: Mon(1), Wed(3), Thu(4), Fri(5)
      mesaBeneficWeekday = [1, 3, 4, 5].includes(d.weekday) ? 1 : 0;
    }
    prevSunLon = lon;
  }

  // Convert day counts to month fractions (0..1)
  const fPrev = anteWeightsPrev.map((c, i) => (monthLenPrev[i] > 0 ? c / monthLenPrev[i] : 0));
  const fCurr = anteWeightsCurr.map((c, i) => (monthLenCurr[i] > 0 ? c / monthLenCurr[i] : 0));
  const fMon = monWeightsCurr.map((c, i) => (monthLenCurr[i] > 0 ? c / monthLenCurr[i] : 0));

  // Weighted All-India rainfall (mm)
  const rPrev = monthlyRain.get(year - 1);
  const rCurr = monthlyRain.get(year);
  let anteRainMm = NaN;
  let monRainMm = NaN;
  let monOverlapJjasPct = NaN;
  if (rPrev && rCurr) {
    anteRainMm = 0;
    for (let m = 0; m < 12; m++) {
      anteRainMm += fPrev[m] * rPrev[m] + fCurr[m] * rCurr[m];
    }
    monRainMm = 0;
    let monDaysTotal = 0;
    let monDaysInJjas = 0;
    for (let m = 0; m < 12; m++) {
      monRainMm += fMon[m] * rCurr[m];
      monDaysTotal += monWeightsCurr[m];
      if (m >= 5 && m <= 8) monDaysInJjas += monWeightsCurr[m];
    }
    monOverlapJjasPct = monDaysTotal > 0 ? (monDaysInJjas / monDaysTotal) * 100 : NaN;
  }

  // Weighted All-India IMD Tmax (°C) during Mula–Bharani antecedent window
  const tPrev = monthlyTmax.get(year - 1);
  const tCurr = monthlyTmax.get(year);
  let anteTmaxC = NaN;
  if (tPrev && tCurr) {
    let wSum = 0;
    let wtSum = 0;
    for (let m = 0; m < 12; m++) {
      if (anteWeightsPrev[m] > 0) {
        wtSum += anteWeightsPrev[m] * tPrev[m];
        wSum += anteWeightsPrev[m];
      }
      if (anteWeightsCurr[m] > 0) {
        wtSum += anteWeightsCurr[m] * tCurr[m];
        wSum += anteWeightsCurr[m];
      }
    }
    anteTmaxC = wSum > 0 ? wtSum / wSum : NaN;
  }

  return {
    anteStartDate,
    anteEndDate,
    monStartDate,
    monEndDate,
    anteRainMm,
    monRainMm,
    monOverlapJjasPct,
    anteTmaxC,
    mesaBeneficWeekday,
  };
}

// Precompute window metrics for 1902..2026 across all 3 frames
const winData: Record<FrameKey, Map<number, ReturnType<typeof computeWindowStatsForYear>>> = {
  sidereal: new Map(),
  epoch550: new Map(),
  tropical: new Map(),
};
for (const frame of ['sidereal', 'epoch550', 'tropical'] as FrameKey[]) {
  for (let y = 1902; y <= 2026; y++) {
    winData[frame].set(y, computeWindowStatsForYear(y, frame));
  }
}

// Compute exact 2026 calendar windows & 1951–2024 JJAS overlap summary
const frameGeometrySummary = (['sidereal', 'epoch550', 'tropical'] as FrameKey[]).map((frame) => {
  const sample2024 = winData[frame].get(2024)!;
  const overlaps: number[] = [];
  const monRains: number[] = [];
  const jjasRains: number[] = [];
  const jjasCorrsX: number[] = [];
  const jjasCorrsY: number[] = [];
  for (let y = 1951; y <= 2024; y++) {
    const w = winData[frame].get(y)!;
    const jjasMm = jjasMmMap.get(y);
    if (Number.isFinite(w.monOverlapJjasPct)) overlaps.push(w.monOverlapJjasPct);
    if (Number.isFinite(w.monRainMm) && Number.isFinite(jjasMm)) {
      monRains.push(w.monRainMm);
      jjasRains.push(jjasMm!);
      jjasCorrsX.push(w.monRainMm);
      jjasCorrsY.push(jjasMm!);
    }
  }
  const shift2026Deg = frameShiftDeg(frame, 2026);
  return {
    frame,
    label:
      frame === 'sidereal'
        ? 'Modern Sidereal (Lahiri)'
        : frame === 'epoch550'
          ? 'De-Precessed Varāhamihira (~550 CE)'
          : 'De-Precessed Tropical (0° Ayanāṃśa)',
    shift_deg_2026: round(shift2026Deg, 2),
    shift_days_2026: round((shift2026Deg * 365.25) / 360, 1),
    mula_bharani_window_2024: `${sample2024.anteStartDate.slice(5)} → ${sample2024.anteEndDate.slice(5)}`,
    ardra_svati_window_2024: `${sample2024.monStartDate.slice(5)} → ${sample2024.monEndDate.slice(5)}`,
    ardra_svati_jjas_day_overlap_pct: round(mean(overlaps), 1),
    ardra_svati_mean_rain_mm: round(mean(monRains), 1),
    jjas_mean_rain_mm: round(mean(jjasRains), 1),
    corr_ardra_svati_vs_jjas: round(pearsonR(jjasCorrsX, jjasCorrsY), 4),
  };
});

// Exact daily Indore 7-gauge Mayuracitra precession check (2020–2024)
const indoreDailyPrecession = (['sidereal', 'epoch550', 'tropical'] as FrameKey[]).map((frame) => {
  const yearly: Array<{ year: number; anteMm: number; monMm: number; jjasMm: number }> = [];
  for (let y = 2021; y <= 2024; y++) {
    let anteMm = 0;
    let monMm = 0;
    let jjasMm = 0;
    for (const row of indoreDailyRaw) {
      const date = String(row.date ?? '');
      const yr = num(row.year);
      const mo = num(row.month);
      const rain = num(row.district_mean_mm);
      if (!Number.isFinite(rain)) continue;
      const ast = dailyAstroByDate.get(date);
      if (!ast) continue;
      const lon = normDeg(ast.sunSid + frameShiftDeg(frame, yr));
      if ((yr === y - 1 && mo >= 10 && inMayurAntecedent(lon)) || (yr === y && mo <= 6 && inMayurAntecedent(lon))) {
        anteMm += rain;
      }
      if (yr === y && inMayurMonsoon(lon)) monMm += rain;
      if (yr === y && mo >= 6 && mo <= 9) jjasMm += rain;
    }
    yearly.push({ year: y, anteMm: round(anteMm, 1), monMm: round(monMm, 1), jjasMm: round(jjasMm, 1) });
  }
  return {
    frame,
    mean_ante_mm: round(mean(yearly.map((r) => r.anteMm)), 1),
    mean_ardra_svati_mm: round(mean(yearly.map((r) => r.monMm)), 1),
    mean_jjas_mm: round(mean(yearly.map((r) => r.jjasMm)), 1),
    capture_ratio_pct: round((mean(yearly.map((r) => r.monMm)) / mean(yearly.map((r) => r.jjasMm))) * 100, 1),
    yearly,
  };
});

// Solar-Naksatra Tropical-vs-Sidereal Peak Alignment (from 1901–2024 IMD 0.25° gridded daily averages)
const naksPhaseShift = solarNaksRaw.map((r) => {
  const idx = num(r.naks_idx); // 1..27
  const sidStartDeg = (idx - 1) * (360 / 27);
  // Approximate Gregorian DOY for Sidereal (Asvini 0° ≈ Apr 14, DOY 104) vs 550 CE (DOY 83) vs Tropical (Mar 21, DOY 80)
  return {
    naks_idx: idx,
    solar_naksatra: String(r.solar_naksatra),
    mean_daily_mm: num(r.mean_daily_mm),
    sidereal_lon_deg: round(sidStartDeg, 1),
  };
});

// ---------------------------------------------------------------------------
// 4. Paired Hypothesis Evaluation: Sidereal vs. ~550 CE vs. 0° Tropical
// ---------------------------------------------------------------------------
interface PairedSpec {
  pair_id: string;
  tier: 'Tier 2: Atmospheric / Solar ITK' | 'Tier 3: Jyotisa / Planetary';
  family: string;
  rule_label: string;
  target_label: string;
  span: string;
  years: number[];
  getX: (year: number, frame: FrameKey) => number;
  getY: (year: number, frame: FrameKey) => number;
  useTier1Controls: boolean;
}

const years51_24 = Array.from({ length: 74 }, (_, i) => 1951 + i);
const years51_26 = Array.from({ length: 76 }, (_, i) => 1951 + i);
const years02_24 = Array.from({ length: 123 }, (_, i) => 1902 + i);

const isWateryRashi = (lon: number): number => {
  const r = Math.floor(normDeg(lon) / 30) + 1; // 1=Aries..12=Pisces
  return r === 4 || r === 8 || r === 12 ? 1 : 0; // Cancer, Scorpio, Pisces
};
const isFieryRashi = (lon: number): number => {
  const r = Math.floor(normDeg(lon) / 30) + 1;
  return r === 1 || r === 5 || r === 9 ? 1 : 0; // Aries, Leo, Sagittarius
};

const pairedSpecs: PairedSpec[] = [
  // --- TIER 2: SOLAR-NAKSATRA & ATMOSPHERIC ITK ---
  {
    pair_id: 'P-T2-MAYUR-RAIN-MATCH',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Mayūracitra v.17',
    rule_label: 'Antecedent Rain (Mūla–Bharaṇī) → Frame-Matched Ārdrā–Svātī Rain',
    target_label: 'Ārdrā–Svātī Rain (mm)',
    span: '1951–2024',
    years: years51_24,
    getX: (y, f) => winData[f].get(y)?.anteRainMm ?? NaN,
    getY: (y, f) => winData[f].get(y)?.monRainMm ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T2-MAYUR-RAIN-JJAS',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Mayūracitra v.17',
    rule_label: 'Antecedent Rain (Mūla–Bharaṇī) → All-India JJAS % LPA',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2024',
    years: years51_24,
    getX: (y, f) => winData[f].get(y)?.anteRainMm ?? NaN,
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T2-MAYUR-RAIN-1902',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Mayūracitra v.17',
    rule_label: 'Antecedent Rain (Mūla–Bharaṇī) → Ārdrā–Svātī Rain (Full Century)',
    target_label: 'Ārdrā–Svātī Rain (mm)',
    span: '1902–2024',
    years: years02_24,
    getX: (y, f) => winData[f].get(y)?.anteRainMm ?? NaN,
    getY: (y, f) => winData[f].get(y)?.monRainMm ?? NaN,
    useTier1Controls: false,
  },
  {
    pair_id: 'P-T2-MAYUR-COOL-MATCH',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Mayūracitra v.17',
    rule_label: 'Thermal Cooling (−Tmax, Mūla–Bharaṇī) → Frame-Matched Ārdrā–Svātī Rain',
    target_label: 'Ārdrā–Svātī Rain (mm)',
    span: '1951–2024',
    years: years51_24,
    getX: (y, f) => -(winData[f].get(y)?.anteTmaxC ?? NaN),
    getY: (y, f) => winData[f].get(y)?.monRainMm ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T2-MAYUR-COOL-JJAS',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Mayūracitra v.17',
    rule_label: 'Thermal Cooling (−Tmax, Mūla–Bharaṇī) → All-India JJAS % LPA',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2024',
    years: years51_24,
    getX: (y, f) => -(winData[f].get(y)?.anteTmaxC ?? NaN),
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T2-GARBHA-TMAX-JJAS',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Garbha-Lakṣaṇa',
    rule_label: 'Pre-Monsoon Thermal Build-Up (MAM Sidereal vs FMA Tropical Tmax)',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2024',
    years: years51_24,
    getX: (y, f) => {
      const t = monthlyTmax.get(y);
      if (!t) return NaN;
      if (f === 'sidereal') return (t[2] + t[3] + t[4]) / 3; // Mar–May
      if (f === 'epoch550') return (0.7 * t[1] + t[2] + t[3] + 0.3 * t[4]) / 3; // ~21d shift
      return (t[1] + t[2] + t[3]) / 3; // Feb–Apr (~24–30d shift)
    },
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T2-GARBHA-PEAK-ONSET',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Garbha-Lakṣaṇa',
    rule_label: 'Late Pre-Monsoon Heating (May Sidereal vs Apr Tropical Tmax) → Onset',
    target_label: 'Kerala Onset Anomaly (d)',
    span: '1951–2024',
    years: years51_24,
    getX: (y, f) => {
      const t = monthlyTmax.get(y);
      if (!t) return NaN;
      if (f === 'sidereal') return t[4]; // May
      if (f === 'epoch550') return 0.68 * t[3] + 0.32 * t[4]; // ~21d earlier
      return 0.8 * t[3] + 0.2 * t[4]; // ~24d earlier (late Mar–Apr)
    },
    getY: (y) => onsetMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T2-BS23-OPEN-JJAS',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Bṛhat Saṃhitā 23.5',
    rule_label: 'Opening-Phase Rain ("Dry First Round": Jun Sidereal vs May/Jun De-Precessed)',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2024',
    years: years51_24,
    getX: (y, f) => {
      const may = mayPctMap.get(y);
      const jun = junPctMap.get(y);
      if (!Number.isFinite(may) || !Number.isFinite(jun)) return NaN;
      if (f === 'sidereal') return jun!;
      if (f === 'epoch550') return 0.68 * may! + 0.32 * jun!;
      return 0.8 * may! + 0.2 * jun!;
    },
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T2-BS23-OPEN-JAS',
    tier: 'Tier 2: Atmospheric / Solar ITK',
    family: 'Bṛhat Saṃhitā 23.5',
    rule_label: 'Opening-Phase Non-Overlapping Test → Jul–Sep Only (No June Overlap)',
    target_label: 'All-India JAS % LPA',
    span: '1951–2024',
    years: years51_24,
    getX: (y, f) => {
      const may = mayPctMap.get(y);
      const jun = junPctMap.get(y);
      if (!Number.isFinite(may) || !Number.isFinite(jun)) return NaN;
      if (f === 'sidereal') return jun!;
      if (f === 'epoch550') return 0.68 * may! + 0.32 * jun!;
      return 0.8 * may! + 0.2 * jun!;
    },
    getY: (y) => jasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },

  // --- TIER 3: PURELY ASTROLOGICAL / JYOTISA PLANETARY RULES ---
  {
    pair_id: 'P-T3-JUP-COS',
    tier: 'Tier 3: Jyotisa / Planetary',
    family: 'Planetary Longitude',
    rule_label: 'Jupiter Ecliptic Phase (cos λ, May 31) → All-India JJAS',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2026',
    years: years51_26,
    getX: (y, f) => {
      const a = may31ByYear.get(y);
      return a ? Math.cos(normDeg(a.jupSid + frameShiftDeg(f, y)) * DEG) : NaN;
    },
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T3-JUP-WATERY',
    tier: 'Tier 3: Jyotisa / Planetary',
    family: 'Rāśi Transit',
    rule_label: 'Jupiter in Watery Rāśi (Cancer/Scorpio/Pisces) → All-India JJAS',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2026',
    years: years51_26,
    getX: (y, f) => {
      const a = may31ByYear.get(y);
      return a ? isWateryRashi(a.jupSid + frameShiftDeg(f, y)) : NaN;
    },
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T3-SAT-COS',
    tier: 'Tier 3: Jyotisa / Planetary',
    family: 'Planetary Longitude',
    rule_label: 'Saturn Ecliptic Phase (cos λ, May 31) → All-India JJAS',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2026',
    years: years51_26,
    getX: (y, f) => {
      const a = may31ByYear.get(y);
      return a ? Math.cos(normDeg(a.satSid + frameShiftDeg(f, y)) * DEG) : NaN;
    },
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T3-SAT-FIERY',
    tier: 'Tier 3: Jyotisa / Planetary',
    family: 'Rāśi Transit',
    rule_label: 'Saturn in Fiery Rāśi (Aries/Leo/Sagittarius) → All-India JJAS',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2026',
    years: years51_26,
    getX: (y, f) => {
      const a = may31ByYear.get(y);
      return a ? isFieryRashi(a.satSid + frameShiftDeg(f, y)) : NaN;
    },
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T3-MARS-SIN',
    tier: 'Tier 3: Jyotisa / Planetary',
    family: 'Planetary Longitude',
    rule_label: 'Mars Ecliptic Phase (sin λ, May 31) → All-India JJAS',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2026',
    years: years51_26,
    getX: (y, f) => {
      const a = may31ByYear.get(y);
      return a ? Math.sin(normDeg(a.marsSid + frameShiftDeg(f, y)) * DEG) : NaN;
    },
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T3-RAHU-COS',
    tier: 'Tier 3: Jyotisa / Planetary',
    family: 'Lunar Nodes',
    rule_label: 'Rahu (18.6-yr Lunar Node, cos λ, May 31) → All-India JJAS',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2026',
    years: years51_26,
    getX: (y, f) => {
      const a = may31ByYear.get(y);
      return a ? Math.cos(normDeg(a.rahuSid + frameShiftDeg(f, y)) * DEG) : NaN;
    },
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
  {
    pair_id: 'P-T3-MESA-WDAY',
    tier: 'Tier 3: Jyotisa / Planetary',
    family: 'Solar Ingress',
    rule_label: 'Meṣa Saṅkrānti Benefic Weekday (Apr 14 Sidereal vs Mar 20 Equinox)',
    target_label: 'All-India JJAS % LPA',
    span: '1951–2026',
    years: years51_26,
    getX: (y, f) => winData[f].get(y)?.mesaBeneficWeekday ?? NaN,
    getY: (y) => jjasPctMap.get(y) ?? NaN,
    useTier1Controls: true,
  },
];

interface EvalMetric {
  n: number;
  r: number;
  rho: number;
  rawP: number;
  detR: number;
  bootP: number;
  partialR: number;
  partialP: number;
}

function evalSingle(spec: PairedSpec, frame: FrameKey, seed: number): EvalMetric {
  const ys: number[] = [];
  const xs: number[] = [];
  const yrs: number[] = [];
  const ctrls: number[][] = [];
  for (const y of spec.years) {
    const xv = spec.getX(y, frame);
    const yv = spec.getY(y, frame);
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    if (spec.useTier1Controls) {
      const c = tier1Map.get(y);
      if (!c || !Number.isFinite(c.ninoTend) || !Number.isFinite(c.soiTend) || !Number.isFinite(c.dmiMam)) {
        continue;
      }
      ctrls.push([c.ninoMam, c.ninoTend, c.soiTend, c.dmiMam, c.eqwinMam]);
    }
    yrs.push(y);
    xs.push(xv);
    ys.push(yv);
  }
  const n = yrs.length;
  const r = pearsonR(xs, ys);
  const rho = spearmanRho(xs, ys);
  const rawP = corrPValue(r, n - 2);
  const { rDetrended, pBlockBoot } = detrendedBlockBootstrapTest(yrs, xs, ys, 4, 2000, seed);
  const part = spec.useTier1Controls
    ? partialCorrelation(xs, ys, ctrls)
    : { r, p: rawP };
  return {
    n,
    r,
    rho,
    rawP,
    detR: rDetrended,
    bootP: pBlockBoot,
    partialR: part.r,
    partialP: part.p,
  };
}

const rawRows = pairedSpecs.map((spec, idx) => {
  const sid = evalSingle(spec, 'sidereal', 51001 + idx * 17);
  const ep550 = evalSingle(spec, 'epoch550', 61001 + idx * 17);
  const trop = evalSingle(spec, 'tropical', 71001 + idx * 17);
  return { spec, sid, ep550, trop };
});

// Joint BH-FDR across all 3 × 16 = 48 precession-frame hypothesis tests
const allBootPs: number[] = [];
for (const row of rawRows) {
  allBootPs.push(row.sid.bootP, row.ep550.bootP, row.trop.bootP);
}
const allQs = bhFdr(allBootPs);

const tableRows = rawRows.map((row, idx) => {
  const qSid = allQs[idx * 3];
  const q550 = allQs[idx * 3 + 1];
  const qTrop = allQs[idx * 3 + 2];
  const deltaR550 = Math.abs(row.ep550.r) - Math.abs(row.sid.r);
  const deltaRTrop = Math.abs(row.trop.r) - Math.abs(row.sid.r);

  let verdict = 'Null in All Frames (q ≥ 0.10)';
  if (qSid < 0.05 && qTrop >= 0.05) {
    verdict = 'Sidereal Only (June Overlap / Modern Calendar)';
  } else if (qSid >= 0.05 && (q550 < 0.05 || qTrop < 0.05)) {
    verdict = 'Precession Correction Unlocks Signal (q < 0.05)';
  } else if (qSid < 0.05 && (q550 < 0.05 || qTrop < 0.05)) {
    verdict = 'Survives in Both Frames (q < 0.05)';
  }

  return {
    pair_id: row.spec.pair_id,
    tier: row.spec.tier,
    family: row.spec.family,
    rule_label: row.spec.rule_label,
    target_label: row.spec.target_label,
    span: row.spec.span,
    n_years: row.sid.n,
    sidereal_r: round(row.sid.r, 4),
    sidereal_partial_r: round(row.sid.partialR, 4),
    sidereal_boot_p: round(row.sid.bootP, 4),
    sidereal_fdr_q: round(qSid, 4),
    epoch550_r: round(row.ep550.r, 4),
    epoch550_partial_r: round(row.ep550.partialR, 4),
    epoch550_boot_p: round(row.ep550.bootP, 4),
    epoch550_fdr_q: round(q550, 4),
    tropical_r: round(row.trop.r, 4),
    tropical_partial_r: round(row.trop.partialR, 4),
    tropical_boot_p: round(row.trop.bootP, 4),
    tropical_fdr_q: round(qTrop, 4),
    delta_abs_r_550_vs_sid: round(deltaR550, 4),
    delta_abs_r_trop_vs_sid: round(deltaRTrop, 4),
    verdict,
  };
});

// ---------------------------------------------------------------------------
// 5. Out-of-Sample Holdout Ablation: Sidereal vs. ~550 CE vs. Tropical
//    Train: 1951–2016 (n=66) | Test: 2017–2026 (n=10) & 2021–2026 (n=6)
// ---------------------------------------------------------------------------
const trainYears = Array.from({ length: 66 }, (_, i) => 1951 + i);
const testYears17 = Array.from({ length: 10 }, (_, i) => 2017 + i);
const testYears21 = Array.from({ length: 6 }, (_, i) => 2021 + i);

const yTrain = trainYears.map((y) => jjasPctMap.get(y)!);
const yTest17 = testYears17.map((y) => jjasPctMap.get(y)!);
const yTest21 = testYears21.map((y) => jjasPctMap.get(y)!);
const trainClimMean = mean(yTrain);
const trainClimProbs: [number, number, number] = [
  yTrain.filter((v) => v < 90).length / yTrain.length,
  yTrain.filter((v) => v >= 90 && v <= 110).length / yTrain.length,
  yTrain.filter((v) => v > 110).length / yTrain.length,
];

function astroFeatureRow(year: number, frame: FrameKey): number[] {
  const a = may31ByYear.get(year)!;
  const shift = frameShiftDeg(frame, year);
  const jup = normDeg(a.jupSid + shift);
  const sat = normDeg(a.satSid + shift);
  const mars = normDeg(a.marsSid + shift);
  const rahu = normDeg(a.rahuSid + shift);
  const mesaW = winData[frame].get(year)?.mesaBeneficWeekday ?? 0.5;
  return [
    Math.cos(jup * DEG),
    Math.sin(jup * DEG),
    Math.cos(sat * DEG),
    Math.sin(sat * DEG),
    Math.cos(mars * DEG),
    Math.sin(mars * DEG),
    Math.cos(rahu * DEG),
    Math.sin(rahu * DEG),
    isWateryRashi(jup),
    isFieryRashi(sat),
    mesaW,
  ];
}

function tier1FeatureRow(year: number): number[] {
  const c = tier1Map.get(year)!;
  return [c.ninoMam, c.ninoTend, c.soiMam, c.soiTend, c.dmiMam, c.eqwinMam];
}

/**
 * Tier 1 + Frame-Shifted Pre-Monsoon Atmospheric ITK (1951–2026 complete):
 * Uses ERA5 MAM/May for Sidereal vs ERA5 DJF–MAM blend (~21–24 d earlier) for ~550 CE / Tropical.
 */
function tier1PlusItkRow(year: number, frame: FrameKey): number[] {
  const e = era5Map.get(year)!;
  const t1 = tier1FeatureRow(year);
  if (frame === 'sidereal') {
    return [...t1, e.mslpGradMay, e.mayRh, e.vayuSwMay, e.vayuNeMam, e.mayT2m];
  }
  if (frame === 'epoch550') {
    // Shift ~21 days earlier: weight MAM/DJF earlier thermodynamic state
    return [
      ...t1,
      0.7 * e.mslpGradMam + 0.3 * e.mslpGradMay,
      0.7 * e.mamRh + 0.3 * e.djfRh,
      0.7 * e.vayuSwMam + 0.3 * e.vayuSwMay,
      0.7 * e.vayuNeMam + 0.3 * e.vayuNeDjf,
      e.mamT2m,
    ];
  }
  // Full Tropical (~24–30 days earlier)
  return [
    ...t1,
    e.mslpGradMam,
    0.55 * e.mamRh + 0.45 * e.djfRh,
    e.vayuSwMam,
    0.55 * e.vayuNeMam + 0.45 * e.vayuNeDjf,
    e.mamT2m,
  ];
}

const holdoutPrecessionRows: Array<Record<string, unknown>> = [];

// Reference Model C (Tier 1 Physical Only)
const modelC = fitRidge(trainYears.map(tier1FeatureRow), yTrain, 25);
const predC17 = modelC.predict(testYears17.map(tier1FeatureRow));
const predC21 = modelC.predict(testYears21.map(tier1FeatureRow));
for (const [winName, act, pr] of [
  ['Holdout 2017–2026 (n=10)', yTest17, predC17],
  ['IMD MME Sub-Period 2021–2026 (n=6)', yTest21, predC21],
] as [string, number[], number[]][]) {
  const m = evalHoldout(act, pr, modelC.trainRmse, trainClimMean, trainClimProbs);
  holdoutPrecessionRows.push({
    window: winName,
    model_group: 'Reference (Tier 1 Physical)',
    frame: 'Frame-Invariant (Ocean–Atmosphere)',
    r: round(m.r, 3),
    rmse_pct: round(m.rmse, 2),
    mae_pct: round(m.mae, 2),
    tercile_hit_pct: round(m.hitRate, 1),
    hss: round(m.hss, 3),
    rpss: round(m.rpss, 3),
  });
}

for (const frame of ['sidereal', 'epoch550', 'tropical'] as FrameKey[]) {
  const frameLabel =
    frame === 'sidereal'
      ? 'Modern Sidereal (Lahiri)'
      : frame === 'epoch550'
        ? 'De-Precessed ~550 CE (−21 d)'
        : 'De-Precessed Tropical (−24 d)';

  // Model B (Tier 3 Jyotisa)
  const modB = fitRidge(
    trainYears.map((y) => astroFeatureRow(y, frame)),
    yTrain,
    250,
  );
  const pB17 = modB.predict(testYears17.map((y) => astroFeatureRow(y, frame)));
  const pB21 = modB.predict(testYears21.map((y) => astroFeatureRow(y, frame)));
  for (const [winName, act, pr] of [
    ['Holdout 2017–2026 (n=10)', yTest17, pB17],
    ['IMD MME Sub-Period 2021–2026 (n=6)', yTest21, pB21],
  ] as [string, number[], number[]][]) {
    const m = evalHoldout(act, pr, modB.trainRmse, trainClimMean, trainClimProbs);
    holdoutPrecessionRows.push({
      window: winName,
      model_group: 'Model B (Tier 3 Jyotiṣa)',
      frame: frameLabel,
      r: round(m.r, 3),
      rmse_pct: round(m.rmse, 2),
      mae_pct: round(m.mae, 2),
      tercile_hit_pct: round(m.hitRate, 1),
      hss: round(m.hss, 3),
      rpss: round(m.rpss, 3),
    });
  }

  // Model D (Tier 1 + Tier 2 Pre-Monsoon Atmospheric ITK)
  const modD = fitRidge(
    trainYears.map((y) => tier1PlusItkRow(y, frame)),
    yTrain,
    100,
  );
  const pD17 = modD.predict(testYears17.map((y) => tier1PlusItkRow(y, frame)));
  const pD21 = modD.predict(testYears21.map((y) => tier1PlusItkRow(y, frame)));
  for (const [winName, act, pr] of [
    ['Holdout 2017–2026 (n=10)', yTest17, pD17],
    ['IMD MME Sub-Period 2021–2026 (n=6)', yTest21, pD21],
  ] as [string, number[], number[]][]) {
    const m = evalHoldout(act, pr, modD.trainRmse, trainClimMean, trainClimProbs);
    holdoutPrecessionRows.push({
      window: winName,
      model_group: 'Model D (Tier 1 + Tier 2 ITK)',
      frame: frameLabel,
      r: round(m.r, 3),
      rmse_pct: round(m.rmse, 2),
      mae_pct: round(m.mae, 2),
      tercile_hit_pct: round(m.hitRate, 1),
      hss: round(m.hss, 3),
      rpss: round(m.rpss, 3),
    });
  }
}

// ---------------------------------------------------------------------------
// 6. Write Outputs
// ---------------------------------------------------------------------------
const csvText = Papa.unparse(tableRows);
fs.writeFileSync(path.join(ASSETS_DIR, 'pub_verification_precession_ablation.csv'), csvText + '\n', 'utf8');

const summaryObj = {
  generated_at: new Date().toISOString(),
  precession_constants: {
    iau2006_rate_arcsec_per_yr: 50.28796,
    lahiri_ayanamsa_2026_deg: round(lahiriAyanamsaDeg(2026), 4),
    lahiri_ayanamsa_2026_days: round((lahiriAyanamsaDeg(2026) * 365.25) / 360, 2),
    varahamihira_550ce_to_2026_deg: round(driftFrom550CeDeg(2026), 4),
    varahamihira_550ce_to_2026_days: round((driftFrom550CeDeg(2026) * 365.25) / 360, 2),
    gargi_100bce_to_2026_deg: round(lahiriAyanamsaDeg(2026) - lahiriAyanamsaDeg(-100), 4),
    gargi_100bce_to_2026_days: round(((lahiriAyanamsaDeg(2026) - lahiriAyanamsaDeg(-100)) * 365.25) / 360, 2),
  },
  counts: {
    total_paired_rules: tableRows.length,
    total_frame_tests_fdr: allBootPs.length,
    tier2_pairs: tableRows.filter((r) => r.tier.startsWith('Tier 2')).length,
    tier3_pairs: tableRows.filter((r) => r.tier.startsWith('Tier 3')).length,
    tier3_pass_sidereal_q10: tableRows.filter((r) => r.tier.startsWith('Tier 3') && r.sidereal_fdr_q < 0.1).length,
    tier3_pass_550ce_q10: tableRows.filter((r) => r.tier.startsWith('Tier 3') && r.epoch550_fdr_q < 0.1).length,
    tier3_pass_tropical_q10: tableRows.filter((r) => r.tier.startsWith('Tier 3') && r.tropical_fdr_q < 0.1).length,
  },
  solar_window_alignment: frameGeometrySummary,
  indore_daily_precession: indoreDailyPrecession,
  holdout_precession_ablation: holdoutPrecessionRows,
  naksatra_rain_profile_count: naksPhaseShift.length,
};

fs.writeFileSync(
  path.join(ASSETS_DIR, 'pub_verification_precession_summary.json'),
  JSON.stringify(summaryObj, null, 2) + '\n',
  'utf8',
);

console.log('=== PRECESSION-CORRECTED TROPICAL VS SIDEREAL ABLATION COMPLETE ===');
console.log('Solar-Naksatra Window Alignment:');
console.table(frameGeometrySummary);
console.log('\nPaired Hypothesis Table (Sidereal vs ~550 CE vs Tropical):');
console.table(
  tableRows.map((r) => ({
    id: r.pair_id,
    tier: r.tier.slice(0, 6),
    sid_r: r.sidereal_r,
    sid_q: r.sidereal_fdr_q,
    e550_r: r.epoch550_r,
    e550_q: r.epoch550_fdr_q,
    trop_r: r.tropical_r,
    trop_q: r.tropical_fdr_q,
    verdict: r.verdict,
  })),
);
console.log('\nHoldout 2017–2026 & 2021–2026 Ablation:');
console.table(holdoutPrecessionRows);
console.log('\nIndore Daily 7-Gauge Mayuracitra Capture:');
console.table(
  indoreDailyPrecession.map((d) => ({
    frame: d.frame,
    ante_mm: d.mean_ante_mm,
    ardra_svati_mm: d.mean_ardra_svati_mm,
    jjas_mm: d.mean_jjas_mm,
    capture_pct: d.capture_ratio_pct,
  })),
);
