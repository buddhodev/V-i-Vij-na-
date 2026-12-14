/**
 * Khanār Bacan (27 rules) & Bhadrabāhu Saṃhitā (43 rules) Empirical Research Pipeline
 *
 * Operationalizes every quantitatively testable rule from the newly updated
 * Khanār Bacan (খনার বচন) and newly added Bhadrabāhu Saṃhitā (Ch. 10 & 12) corpora
 * across:
 *   1) Annual / Seasonal Hypothesis Ledger (22 tests across 1901–2026 & 1951–2026,
 *      All-India & East/Northeast India [Khanā's native Bengal/Eastern domain]),
 *      with detrended circular block-bootstrap (L=4, B=2,000), Tier 1 physical
 *      climate partial correlations (Niño 3.4, SOI, DMI, EQUINOO, Snow), and
 *      joint Benjamini–Hochberg FDR correction.
 *   2) Daily-Scale Empirical Audits on IMD Indore 7-Gauge Composite (2020–2024):
 *      - KB-1.90 Weekday Rain-Spell Persistence (Sat=7d, Tue=3d, Other=1d)
 *      - BB-Ch.10 Exact 27-Nakṣatra First-Rain Āḍhaka Audit (2020–2024 & 1901–2026)
 *      - BB-Ch.12 Exact 196-Day Garbha Gestation & Auspicious vs. Condemned Pakṣa/Citrā
 *   3) Leak-Free Out-of-Sample Holdout Ablation (Train 1951–2016 | Test 2017–2026 & 2021–2026)
 *
 * Outputs (public/assets/aistudio/):
 *   - pub_verification_khanar_bhadrabahu_tests.csv
 *   - pub_verification_khanar_bhadrabahu_summary.json
 */

import fs from 'fs';
import path from 'path';
import Papa from 'papaparse';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets', 'aistudio');

// ---------------------------------------------------------------------------
// 1. Statistical & Astronomical Primitives
// ---------------------------------------------------------------------------
const normDeg = (d: number): number => ((d % 360) + 360) % 360;
const angSep = (a: number, b: number): number => {
  const diff = Math.abs(normDeg(a) - normDeg(b));
  return diff > 180 ? 360 - diff : diff;
};

const lahiriAyanamsaDeg = (year: number): number =>
  23.857092 + (year - 2000) * (50.28796 / 3600);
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
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avg;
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
  const idx = pValues
    .map((p, i) => ({ p: Number.isFinite(p) ? p : 1, i }))
    .sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let prev = 1;
  for (let rank = m; rank >= 1; rank--) {
    const val = Math.min(prev, Math.min(1, (idx[rank - 1].p * m) / rank));
    q[idx[rank - 1].i] = val;
    prev = val;
  }
  return q;
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

function linearDetrend(years: number[], vals: number[]): number[] {
  const my = mean(years);
  const mv = mean(vals);
  let num = 0;
  let den = 0;
  for (let i = 0; i < years.length; i++) {
    num += (years[i] - my) * (vals[i] - mv);
    den += (years[i] - my) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = mv - slope * my;
  return vals.map((v, i) => v - (intercept + slope * years[i]));
}

function olsResiduals(y: number[], controls: number[][]): number[] {
  const n = y.length;
  const p = controls.length;
  if (p === 0) {
    const my = mean(y);
    return y.map((v) => v - my);
  }
  const X = Array.from({ length: n }, (_, i) => [1, ...controls.map((c) => c[i])]);
  const cols = p + 1;
  const XtX = Array.from({ length: cols }, () => new Array<number>(cols).fill(0));
  const Xty = new Array<number>(cols).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < cols; a++) {
      Xty[a] += X[i][a] * y[i];
      for (let b = 0; b < cols; b++) XtX[a][b] += X[i][a] * X[i][b];
    }
  }
  for (let a = 1; a < cols; a++) XtX[a][a] += 1e-8;
  const beta = solveLinearSystem(XtX, Xty);
  return y.map((v, i) => {
    let pred = 0;
    for (let a = 0; a < cols; a++) pred += X[i][a] * beta[a];
    return v - pred;
  });
}

function blockBootstrapCorrP(
  x: number[],
  y: number[],
  blockLen = 4,
  nBoot = 2000,
  seed = 20261214,
): number {
  const n = x.length;
  const obs = Math.abs(pearsonR(x, y));
  if (!Number.isFinite(obs) || n < 8) return 1;
  const rng = mulberry32(seed);
  const nBlocks = Math.ceil(n / blockLen);
  let extreme = 0;
  const perm = new Array<number>(n);
  for (let b = 0; b < nBoot; b++) {
    let idx = 0;
    for (let k = 0; k < nBlocks && idx < n; k++) {
      const start = Math.floor(rng() * n);
      for (let j = 0; j < blockLen && idx < n; j++) {
        perm[idx++] = x[(start + j) % n];
      }
    }
    const rb = Math.abs(pearsonR(perm, y));
    if (rb >= obs) extreme++;
  }
  return (extreme + 1) / (nBoot + 1);
}

function loadCsv(filename: string): Record<string, string>[] {
  const txt = fs.readFileSync(path.join(ASSETS_DIR, filename), 'utf8');
  return Papa.parse<Record<string, string>>(txt, {
    header: true,
    skipEmptyLines: 'greedy',
  }).data;
}

const num = (v: string | undefined): number => {
  if (v === undefined || v === null || v.trim() === '') return NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

function round(v: number, digits = 4): number {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

// ---------------------------------------------------------------------------
// 2. Exact Bhadrabāhu Saṃhitā Ch. 10 (27-Nakṣatra Āḍhaka & Apagraha Table)
//    Encoded verbatim from Astronomical_Rain_Rules_Bhadrabahu_Samhita.csv vv. 10.3–52
//    Standard volumetric equivalence: 1 droṇa = 4 āḍhaka, 1 khārī = 16 droṇa = 64 āḍhaka
// ---------------------------------------------------------------------------
interface BhadrabahuNaksEntry {
  idx: number; // 1 = Ashvini .. 27 = Revati
  name: string;
  adhaka: number;
  apagrahaDays: number; // 0 = explicitly none or unmentioned
  cropVerdict: 'High' | 'Moderate' | 'Poor';
}

const BHADRABAHU_CH10_TABLE: Record<number, BhadrabahuNaksEntry> = {
  1: { idx: 1, name: 'Aśvinī', adhaka: 49, apagrahaDays: 0, cropVerdict: 'Moderate' },
  2: { idx: 2, name: 'Bharaṇī', adhaka: 19, apagrahaDays: 0, cropVerdict: 'Poor' },
  3: { idx: 3, name: 'Kṛttikā', adhaka: 51, apagrahaDays: 27, cropVerdict: 'Poor' },
  4: { idx: 4, name: 'Rohiṇī', adhaka: 91, apagrahaDays: 11, cropVerdict: 'High' },
  5: { idx: 5, name: 'Mṛgaśirā', adhaka: 91, apagrahaDays: 11, cropVerdict: 'High' },
  6: { idx: 6, name: 'Ārdrā', adhaka: 32, apagrahaDays: 0, cropVerdict: 'Poor' },
  7: { idx: 7, name: 'Punarvasu', adhaka: 91, apagrahaDays: 0, cropVerdict: 'High' },
  8: { idx: 8, name: 'Puṣya', adhaka: 42, apagrahaDays: 15, cropVerdict: 'Moderate' },
  9: { idx: 9, name: 'Āśleṣā', adhaka: 64, apagrahaDays: 15, cropVerdict: 'Poor' },
  10: { idx: 10, name: 'Maghā', adhaka: 64, apagrahaDays: 0, cropVerdict: 'High' },
  11: { idx: 11, name: 'Pūrvaphalgunī', adhaka: 64, apagrahaDays: 24, cropVerdict: 'High' },
  12: { idx: 12, name: 'Uttaraphalgunī', adhaka: 67, apagrahaDays: 12, cropVerdict: 'High' },
  13: { idx: 13, name: 'Hasta', adhaka: 85, apagrahaDays: 30, cropVerdict: 'Moderate' },
  14: { idx: 14, name: 'Citrā', adhaka: 32, apagrahaDays: 0, cropVerdict: 'Moderate' },
  15: { idx: 15, name: 'Svāti', adhaka: 32, apagrahaDays: 0, cropVerdict: 'Poor' },
  16: { idx: 16, name: 'Viśākhā', adhaka: 64, apagrahaDays: 10, cropVerdict: 'High' },
  17: { idx: 17, name: 'Anurādhā', adhaka: 64, apagrahaDays: 0, cropVerdict: 'High' },
  18: { idx: 18, name: 'Jyeṣṭhā', adhaka: 18, apagrahaDays: 0, cropVerdict: 'Poor' },
  19: { idx: 19, name: 'Mūla', adhaka: 64, apagrahaDays: 0, cropVerdict: 'High' },
  20: { idx: 20, name: 'Pūrvāṣāḍhā', adhaka: 64, apagrahaDays: 10, cropVerdict: 'High' },
  21: { idx: 21, name: 'Uttarāṣāḍhā', adhaka: 48, apagrahaDays: 0, cropVerdict: 'High' },
  22: { idx: 22, name: 'Śravaṇa', adhaka: 64, apagrahaDays: 18, cropVerdict: 'High' },
  23: { idx: 23, name: 'Dhaniṣṭhā', adhaka: 57, apagrahaDays: 7, cropVerdict: 'High' },
  24: { idx: 24, name: 'Śatabhiṣā', adhaka: 64, apagrahaDays: 0, cropVerdict: 'Poor' },
  25: { idx: 25, name: 'Pūrvabhādrapadā', adhaka: 64, apagrahaDays: 10, cropVerdict: 'High' },
  26: { idx: 26, name: 'Uttarabhādrapadā', adhaka: 90, apagrahaDays: 20, cropVerdict: 'High' },
  27: { idx: 27, name: 'Revatī', adhaka: 64, apagrahaDays: 0, cropVerdict: 'High' },
};

// Bhadrabāhu Ch. 12 vv. 12.15–18 Abundant-water garbha nakṣatras vs. v. 12.29 Citrā (14)
const BB12_ABUNDANT_NAKS = new Set<number>([1, 6, 8, 9, 13, 15, 17, 18, 19, 22, 24]);

// ---------------------------------------------------------------------------
// 3. Load Datasets & Build Year-Aligned Tables (1901–2026)
// ---------------------------------------------------------------------------
interface DailyAstroRow {
  date: string;
  year: number;
  month: number;
  day: number;
  weekday: number; // 0=Sun..6=Sat
  sunSid: number;
  moonSid: number;
  marsSid: number;
  mercurySid: number;
  jupiterSid: number;
  venusSid: number;
  saturnSid: number;
  moonNaksIdx: number;
  tithi: number;
}

const rawDailyAstro = loadCsv('astro_features_daily_1901_2026_3c4c6d92.csv');
const dailyAstroByDate = new Map<string, DailyAstroRow>();
const dailyAstroByYear = new Map<number, DailyAstroRow[]>();

for (const r of rawDailyAstro) {
  const date = (r['Date'] ?? '').trim();
  const year = num(r['Year']);
  const month = num(r['Month']);
  const day = num(r['Day']);
  if (!date || !Number.isFinite(year)) continue;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const row: DailyAstroRow = {
    date,
    year,
    month,
    day,
    weekday,
    sunSid: num(r['Sun_Sidereal_Deg']),
    moonSid: num(r['Moon_Sidereal_Deg']),
    marsSid: num(r['Mars_Sidereal_Deg']),
    mercurySid: num(r['Mercury_Sidereal_Deg']),
    jupiterSid: num(r['Jupiter_Sidereal_Deg']),
    venusSid: num(r['Venus_Sidereal_Deg']),
    saturnSid: num(r['Saturn_Sidereal_Deg']),
    moonNaksIdx: Math.round(num(r['Moon_Nakshatra_Idx'])),
    tithi: Math.round(num(r['Tithi'])),
  };
  dailyAstroByDate.set(date, row);
  const arr = dailyAstroByYear.get(year) ?? [];
  arr.push(row);
  dailyAstroByYear.set(year, arr);
}

// Rainfall targets: All-India & East & Northeast India (1901–2026)
const griddedReg = loadCsv('imd_gridded_regional_annual.csv');
const regionalTargets2526 = loadCsv('IMD_Regional_Seasonal_Targets_2025_2026_344ca282.csv');

interface RainTargetRow {
  jjasPctLpa: number;
  jfMm: number;
  amMm: number;
  junMm: number;
  julMm: number;
  augMm: number;
  sepMm: number;
}

const aiRain = new Map<number, RainTargetRow>();
const eneRain = new Map<number, RainTargetRow>();

// Compute 1951–2016 training-split climatology for All-India & East/NE (strictly leak-free)
const aiRefVals: number[] = [];
const eneRefVals: number[] = [];
const aiJulRefVals: number[] = [];

for (const r of griddedReg) {
  const reg = (r['region'] ?? '').trim();
  const y = num(r['year']);
  const jjas = num(r['jjas_mm']);
  const jul = num(r['jul_mean_mm']);
  if (y >= 1951 && y <= 2016) {
    if (reg === 'All India' && Number.isFinite(jjas)) {
      aiRefVals.push(jjas);
      if (Number.isFinite(jul)) aiJulRefVals.push(jul * 31);
    }
    if (reg === 'East & Northeast India' && Number.isFinite(jjas)) {
      eneRefVals.push(jjas);
    }
  }
}
const aiRefMean = mean(aiRefVals);
const eneRefMean = mean(eneRefVals);
const aiJulRefMean = mean(aiJulRefVals);

for (const r of griddedReg) {
  const reg = (r['region'] ?? '').trim();
  const y = num(r['year']);
  const jjas = num(r['jjas_mm']);
  if (!Number.isFinite(y) || !Number.isFinite(jjas)) continue;
  const row: RainTargetRow = {
    jjasPctLpa: (jjas / (reg === 'All India' ? aiRefMean : eneRefMean)) * 100,
    jfMm: num(r['jan_mean_mm']) * 31 + num(r['feb_mean_mm']) * 28.25,
    amMm: num(r['apr_mean_mm']) * 30 + num(r['may_mean_mm']) * 31,
    junMm: num(r['jun_mean_mm']) * 30,
    julMm: num(r['jul_mean_mm']) * 31,
    augMm: num(r['aug_mean_mm']) * 31,
    sepMm: num(r['sep_mean_mm']) * 30,
  };
  if (reg === 'All India') aiRain.set(y, row);
  if (reg === 'East & Northeast India') eneRain.set(y, row);
}

for (const r of regionalTargets2526) {
  const y = num(r['Year']);
  const reg = (r['Region'] ?? '').trim();
  const jjasPct = num(r['JJAS_PctLPA']);
  if (!Number.isFinite(y) || !Number.isFinite(jjasPct)) continue;
  const row: RainTargetRow = {
    jjasPctLpa: jjasPct,
    jfMm: NaN,
    amMm: NaN,
    junMm: NaN,
    julMm: num(r['Jul_PctLPA']) * (aiJulRefMean / 100),
    augMm: NaN,
    sepMm: NaN,
  };
  if (reg === 'All_India') aiRain.set(y, row);
  if (reg === 'East_Northeast_India') eneRain.set(y, row);
}

// IMD Tmax (1951–2024) for KB-1.83 "Shivering Caitra" (Mar Tmax)
const tmaxRows = loadCsv('imd_tmax_regional_annual_1951_2024.csv');
const aiMarTmax = new Map<number, number>();
const eneMarTmax = new Map<number, number>();
for (const r of tmaxRows) {
  const reg = (r['region'] ?? '').trim();
  const y = num(r['year']);
  const mar = num(r['mar_tmax_c']);
  if (reg === 'All India') aiMarTmax.set(y, mar);
  if (reg === 'East & Northeast India') eneMarTmax.set(y, mar);
}

// ERA5 Pre-Monsoon (1951–2026) for KB-1.83 May clear sky & BB-12 DJF cloud/RH garbha
const era5Rows = loadCsv('era5_premonsoon_annual_1951_2026.csv');
const era5ByYear = new Map<
  number,
  { mayCloud: number; mamCape: number; djfCloud: number; djfRh: number }
>();
for (const r of era5Rows) {
  const y = num(r['year']);
  if (!Number.isFinite(y)) continue;
  era5ByYear.set(y, {
    mayCloud: num(r['india_may_cloud_pct']),
    mamCape: num(r['india_mam_cape_jkg']),
    djfCloud: num(r['india_djf_cloud_pct']),
    djfRh: num(r['india_djf_rh_pct']),
  });
}

// Physical Climate Controls (Tier 1: 1951–2026, merging complete ERA5 EQUINOO)
const physRows = loadCsv('physical_indices_snow_annual_1951_2026.csv');
const eqwinRows = loadCsv('era5_equinoo_annual_1951_2026.csv');
const eqwinByYear = new Map<number, number>();
for (const r of eqwinRows) {
  const y = num(r['year']);
  const eq = num(r['eqwin_mam']);
  if (Number.isFinite(y) && Number.isFinite(eq)) eqwinByYear.set(y, eq);
}

const physByYear = new Map<
  number,
  {
    nino34Mam: number;
    nino34Tend: number;
    soiMam: number;
    soiTend: number;
    dmiMam: number;
    eqwinMam: number;
  }
>();
for (const r of physRows) {
  const y = num(r['year']);
  if (!Number.isFinite(y)) continue;
  const eqFallback = eqwinByYear.get(y) ?? num(r['eqwin_mam']);
  physByYear.set(y, {
    nino34Mam: num(r['nino34_mam']),
    nino34Tend: num(r['nino34_tendency_may_minus_djf']),
    soiMam: num(r['soi_mam']),
    soiTend: num(r['soi_tendency_may_minus_djf']),
    dmiMam: num(r['dmi_mam']),
    eqwinMam: eqFallback,
  });
}

// Official IMD Kerala Onset Dates (1901–2026)
const onsetRows = loadCsv('IMD_Kerala_Onset_Dates_1901_2026_0a191105.csv');
const onsetDateByYear = new Map<number, string>();
for (const r of onsetRows) {
  const y = num(r['Year']);
  const dt = (r['Kerala_Onset_Date'] ?? '').trim();
  if (Number.isFinite(y) && dt) onsetDateByYear.set(y, dt);
}

// ---------------------------------------------------------------------------
// 4. Derive Exact Annual Khanār Bacan & Bhadrabāhu Features (1901–2026)
// ---------------------------------------------------------------------------
interface AnnualKbBbFeatures {
  year: number;
  // Khanār Bacan Tier 3
  kbKingMinScore: number; // +1 (Mercury+Venus or benefic), -1 (Saturn+Mars or malefic), 0 neutral
  kbSatKingMarsMin: number; // 1 if Saturn King & Mars Minister (KB 1.16)
  kbMercKingVenMin: number; // 1 if Mercury King & Venus Minister (KB 1.34)
  kbCaitra1LunarScore: number; // KB 2.10 on Caitra Śukla Pratipadā
  kbCaitra1SolarScore: number; // KB 2.10 on Bengali 1 Caitra (Mīna Saṅkrānti)
  kbCaitra13Sat: number; // KB 2.8 / Extra ṭha (13 Caitra falls on Saturday)
  kbFiveSatMina: number; // KB 2.10b (5 Saturdays while Sun in Mīna)
  kbFiveSunVaisakha: number; // KB 2.9 (5 Sundays in solar Vaiśākha / May)
  kbPhalgunaRohiniScore: number; // KB 2.5 / Extra ḍha (7/8=+1, 9=+0.5, 10=-1, else 0)
  // Bhadrabāhu Ch. 10 & Ch. 12 Tier 3
  bbOnsetAdhakaSid: number; // Ch. 10 exact āḍhaka for Kerala Onset Moon Nakṣatra (Sidereal)
  bbOnsetAdhaka550: number; // De-precessed ~550 CE
  bbOnsetAdhakaTrop: number; // Tropical 0° ayanāṃśa
  bbOnsetApagrahaDays: number; // Ch. 10 setback lag days
  bbGarbhaGrahaYuddha: number; // Ch. 12 vv. 12.10–11 planetary wars (<2° sep) during Nov–Apr
  // Khanār Bacan & Bhadrabāhu Tier 2 Physical ITK
  kb183CoolCaitraAi: number;
  kb183CompositeAi: number;
  kb183CompositeEne: number;
  kb196MakaraRainAi: number;
  kb196MakaraRainEne: number;
  kb131VaisakhaRainEne: number;
  bb12DjfGarbhaScore: number;
}

// Weekday score per Khanā 2.10: Sun=-1, Mon=+1, Tue=+1, Wed=-1, Thu=+1, Fri=+1, Sat=0
const KHANA_VARA_SCORE: Record<number, number> = {
  0: -1, // Sun parches
  1: 1,  // Mon bumper
  2: 1,  // Tue rain
  3: -1, // Wed famine
  4: 1,  // Thu bumper
  5: 1,  // Fri bumper
  6: 0,  // Sat neutral in v.2.10
};

// Benefic (+1) vs Malefic (-1) planetary weekday ruler (0=Sun,1=Mon,2=Tue/Mars,3=Wed/Merc,4=Thu/Jup,5=Fri/Ven,6=Sat)
const PLANET_BENEFIC: Record<number, number> = {
  0: -0.5, // Sun (mild malefic/dry)
  1: 1,    // Moon
  2: -1,   // Mars
  3: 1,    // Mercury
  4: 1,    // Jupiter
  5: 1,    // Venus
  6: -1,   // Saturn
};

const annualFeats = new Map<number, AnnualKbBbFeatures>();

// Precompute training-split means/sds for Tier 2 composite standardization (1951–2016 strictly!)
const trAiMarTmax: number[] = [];
const trEneMarTmax: number[] = [];
const trAiAmRain: number[] = [];
const trEneAmRain: number[] = [];
const trMayCloud: number[] = [];
const trDjfCloud: number[] = [];
const trDjfRh: number[] = [];

for (let y = 1951; y <= 2016; y++) {
  const mtAi = aiMarTmax.get(y);
  const mtEne = eneMarTmax.get(y);
  const rAi = aiRain.get(y)?.amMm;
  const rEne = eneRain.get(y)?.amMm;
  const e = era5ByYear.get(y);
  if (Number.isFinite(mtAi!)) trAiMarTmax.push(mtAi!);
  if (Number.isFinite(mtEne!)) trEneMarTmax.push(mtEne!);
  if (Number.isFinite(rAi!)) trAiAmRain.push(rAi!);
  if (Number.isFinite(rEne!)) trEneAmRain.push(rEne!);
  if (e) {
    if (Number.isFinite(e.mayCloud)) trMayCloud.push(e.mayCloud);
    if (Number.isFinite(e.djfCloud)) trDjfCloud.push(e.djfCloud);
    if (Number.isFinite(e.djfRh)) trDjfRh.push(e.djfRh);
  }
}

const zScore = (v: number, ref: number[]): number => {
  if (!Number.isFinite(v)) return NaN;
  const s = sd(ref);
  return s > 0 ? (v - mean(ref)) / s : 0;
};

for (let y = 1901; y <= 2026; y++) {
  const days = dailyAstroByYear.get(y) ?? [];
  const prevDays = dailyAstroByYear.get(y - 1) ?? [];
  if (days.length < 300) continue;

  // 1) Mīna Saṅkrānti (Bengali solar 1 Caitra: first day Sun enters [330°, 360°) in March)
  const minaDays = days.filter((d) => d.sunSid >= 330 && d.sunSid < 360);
  const caitra1Solar = minaDays[0];
  const caitra13Solar = minaDays[12];
  const fiveSatMina = minaDays.filter((d) => d.weekday === 6).length >= 5 ? 1 : 0;

  // 2) Meṣa Saṅkrānti (first day Sun enters [0°, 30°) in April)
  const mesaDays = days.filter((d) => d.month >= 4 && d.month <= 5 && d.sunSid >= 0 && d.sunSid < 30);
  const mesaSankranti = mesaDays[0];
  const fiveSunVaisakha = mesaDays.filter((d) => d.weekday === 0).length >= 5 ? 1 : 0;

  // 3) Caitra Śukla Pratipadā (first Tithi = 1 while Sun is in Mīna [330°, 360°) or early Meṣa)
  const caitra1Lunar =
    days.find(
      (d) =>
        d.month >= 3 &&
        d.month <= 4 &&
        d.tithi === 1 &&
        (d.sunSid >= 325 || d.sunSid < 15),
    ) ?? caitra1Solar;

  // King (Rājā = Caitra Śukla 1 weekday) & Minister (Mantrī = Meṣa Saṅkrānti weekday)
  const kingWd = caitra1Lunar ? caitra1Lunar.weekday : 0;
  const minWd = mesaSankranti ? mesaSankranti.weekday : 0;
  const satKingMarsMin = kingWd === 6 && minWd === 2 ? 1 : 0;
  const mercKingVenMin = kingWd === 3 && minWd === 5 ? 1 : 0;
  const kingMinScore =
    satKingMarsMin
      ? -2
      : mercKingVenMin
        ? 2
        : (PLANET_BENEFIC[kingWd] ?? 0) + (PLANET_BENEFIC[minWd] ?? 0);

  // 4) Phālguna Rohiṇī Tithi (KB 2.5 & Extra ḍha): Moon in Rohiṇī (idx 4) while Sun in Kumbha [300°, 330°)
  const kumbhaRohini = days.find(
    (d) => d.sunSid >= 300 && d.sunSid < 330 && d.moonNaksIdx === 4,
  );
  let phalgunaRohiniScore = 0;
  if (kumbhaRohini) {
    const t = kumbhaRohini.tithi;
    if (t === 7 || t === 8) phalgunaRohiniScore = 1;
    else if (t === 9) phalgunaRohiniScore = 0.5;
    else if (t === 10) phalgunaRohiniScore = -1;
  }

  // 5) Bhadrabāhu Ch. 10: Kerala Onset Date Moon Nakṣatra -> Āḍhaka (Sidereal, ~550 CE, Tropical)
  const onsetDate = onsetDateByYear.get(y);
  const onsetAstro = onsetDate ? dailyAstroByDate.get(onsetDate) : undefined;
  let bbAdhakaSid = NaN;
  let bbAdhaka550 = NaN;
  let bbAdhakaTrop = NaN;
  let bbApagraha = NaN;
  if (onsetAstro) {
    const sidIdx = onsetAstro.moonNaksIdx;
    const deg550 = normDeg(onsetAstro.moonSid + driftFrom550CeDeg(y));
    const degTrop = normDeg(onsetAstro.moonSid + lahiriAyanamsaDeg(y));
    const idx550 = Math.floor(deg550 / (360 / 27)) + 1;
    const idxTrop = Math.floor(degTrop / (360 / 27)) + 1;
    bbAdhakaSid = BHADRABAHU_CH10_TABLE[sidIdx]?.adhaka ?? NaN;
    bbAdhaka550 = BHADRABAHU_CH10_TABLE[idx550]?.adhaka ?? NaN;
    bbAdhakaTrop = BHADRABAHU_CH10_TABLE[idxTrop]?.adhaka ?? NaN;
    bbApagraha = BHADRABAHU_CH10_TABLE[sidIdx]?.apagrahaDays ?? NaN;
  }

  // 6) Bhadrabāhu Ch. 12 vv. 12.10–11: Planetary Wars (Graha-Yuddha: <2° sep among Mars, Merc, Jup, Ven, Sat) during Nov(t-1)–Apr(t)
  const garbhaWindowDays = [
    ...prevDays.filter((d) => d.month >= 11),
    ...days.filter((d) => d.month <= 4),
  ];
  let warDays = 0;
  for (const d of garbhaWindowDays) {
    const planets = [d.marsSid, d.mercurySid, d.jupiterSid, d.venusSid, d.saturnSid];
    let hasWar = false;
    for (let i = 0; i < planets.length && !hasWar; i++) {
      for (let j = i + 1; j < planets.length; j++) {
        if (angSep(planets[i], planets[j]) < 2.0) {
          hasWar = true;
          break;
        }
      }
    }
    if (hasWar) warDays++;
  }

  // 7) Tier 2 Physical ITK Features
  const mtAi = aiMarTmax.get(y) ?? NaN;
  const mtEne = eneMarTmax.get(y) ?? NaN;
  const rAi = aiRain.get(y);
  const rEne = eneRain.get(y);
  const e = era5ByYear.get(y);

  const zCoolAi = -zScore(mtAi, trAiMarTmax);
  const zCoolEne = -zScore(mtEne, trEneMarTmax);
  const zAmAi = zScore(rAi?.amMm ?? NaN, trAiAmRain);
  const zAmEne = zScore(rEne?.amMm ?? NaN, trEneAmRain);
  const zClearMay = e ? -zScore(e.mayCloud, trMayCloud) : NaN;
  const kb183CompAi =
    Number.isFinite(zCoolAi) && Number.isFinite(zAmAi) && Number.isFinite(zClearMay)
      ? (zCoolAi + zAmAi + zClearMay) / 3
      : NaN;
  const kb183CompEne =
    Number.isFinite(zCoolEne) && Number.isFinite(zAmEne) && Number.isFinite(zClearMay)
      ? (zCoolEne + zAmEne + zClearMay) / 3
      : NaN;
  const bb12DjfScore =
    e && Number.isFinite(e.djfCloud) && Number.isFinite(e.djfRh)
      ? (zScore(e.djfCloud, trDjfCloud) + zScore(e.djfRh, trDjfRh)) / 2
      : NaN;

  annualFeats.set(y, {
    year: y,
    kbKingMinScore: kingMinScore,
    kbSatKingMarsMin: satKingMarsMin,
    kbMercKingVenMin: mercKingVenMin,
    kbCaitra1LunarScore: caitra1Lunar ? (KHANA_VARA_SCORE[caitra1Lunar.weekday] ?? 0) : 0,
    kbCaitra1SolarScore: caitra1Solar ? (KHANA_VARA_SCORE[caitra1Solar.weekday] ?? 0) : 0,
    kbCaitra13Sat: caitra13Solar && caitra13Solar.weekday === 6 ? 1 : 0,
    kbFiveSatMina: fiveSatMina,
    kbFiveSunVaisakha: fiveSunVaisakha,
    kbPhalgunaRohiniScore: phalgunaRohiniScore,
    bbOnsetAdhakaSid: bbAdhakaSid,
    bbOnsetAdhaka550: bbAdhaka550,
    bbOnsetAdhakaTrop: bbAdhakaTrop,
    bbOnsetApagrahaDays: bbApagraha,
    bbGarbhaGrahaYuddha: warDays,
    kb183CoolCaitraAi: -mtAi,
    kb183CompositeAi: kb183CompAi,
    kb183CompositeEne: kb183CompEne,
    kb196MakaraRainAi: rAi?.jfMm ?? NaN,
    kb196MakaraRainEne: rEne?.jfMm ?? NaN,
    kb131VaisakhaRainEne: rEne?.amMm ?? NaN,
    bb12DjfGarbhaScore: bb12DjfScore,
  });
}

// ---------------------------------------------------------------------------
// 5. Run Complete 22-Test Hypothesis Ledger (with Detrended Boot + Tier 1 Partial r + BH-FDR)
// ---------------------------------------------------------------------------
interface TestSpec {
  test_id: string;
  corpus: 'Khanār Bacan' | 'Bhadrabāhu Saṃhitā';
  verse_ref: string;
  tier: 'Tier 2: Atmospheric ITK' | 'Tier 3: Astrological / Jyotiṣa';
  rule_label: string;
  target_label: string;
  expected_sign: '+' | '-' | '±';
  yearStart: number;
  yearEnd: number;
  getX: (y: number) => number;
  getY: (y: number) => number;
}

const TEST_SPECS: TestSpec[] = [
  // Khanār Bacan — Tier 3 (9 tests)
  {
    test_id: 'KB-1.16-1.34-KING-MIN-AI',
    corpus: 'Khanār Bacan',
    verse_ref: 'vv. 1.16, 1.34, Extra ṭa',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'King & Minister of Year (Saturn–Mars vs. Mercury–Venus Score)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbKingMinScore ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-1.16-1.34-KING-MIN-ENE',
    corpus: 'Khanār Bacan',
    verse_ref: 'vv. 1.16, 1.34, Extra ṭa',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'King & Minister of Year (Bengal / East India Domain)',
    target_label: 'East & NE India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbKingMinScore ?? NaN,
    getY: (y) => eneRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-2.10-CAITRA1-LUNAR-AI',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 2.10',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Weekday of Caitra Śukla Pratipadā (Sun/Wed Dry vs. Mon/Tue/Thu/Fri Wet)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbCaitra1LunarScore ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-2.10-CAITRA1-SOLAR-ENE',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 2.10',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Weekday of Bengali 1 Caitra (Mīna Saṅkrānti → East India)',
    target_label: 'East & NE India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbCaitra1SolarScore ?? NaN,
    getY: (y) => eneRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-2.8-CAITRA13-SAT-AI',
    corpus: 'Khanār Bacan',
    verse_ref: 'vv. 2.8, Extra ṭha',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Saturday on 13th Day of Caitra (Crop Failure Indicator)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '-',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbCaitra13Sat ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-2.10B-5SAT-MINA-AI',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 2.10',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Five Saturdays in Mīna / Solar Caitra (Calamity Indicator)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '-',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbFiveSatMina ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-2.9-5SUN-VAISAKHA-EXT',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 2.9',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Five Sundays in Solar Vaiśākha (Flood OR Drought Extremity)',
    target_label: '|All-India JJAS − 100%|',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbFiveSunVaisakha ?? NaN,
    getY: (y) => {
      const v = aiRain.get(y)?.jjasPctLpa;
      return Number.isFinite(v!) ? Math.abs(v! - 100) : NaN;
    },
  },
  {
    test_id: 'KB-2.5-PHALGUNA-ROHINI-AI',
    corpus: 'Khanār Bacan',
    verse_ref: 'vv. 2.5, Extra ḍha',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Phālguna Rohiṇī Tithi (7th/8th Good, 9th Flood, 10th Ruin)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbPhalgunaRohiniScore ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-2.5-PHALGUNA-ROHINI-ENE',
    corpus: 'Khanār Bacan',
    verse_ref: 'vv. 2.5, Extra ḍha',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Phālguna Rohiṇī Tithi (East & NE India Domain)',
    target_label: 'East & NE India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.kbPhalgunaRohiniScore ?? NaN,
    getY: (y) => eneRain.get(y)?.jjasPctLpa ?? NaN,
  },

  // Khanār Bacan — Tier 2 Atmospheric/Seasonal ITK (6 tests)
  {
    test_id: 'KB-1.83-COOL-CAITRA-AI',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 1.83',
    tier: 'Tier 2: Atmospheric ITK',
    rule_label: 'Shivering Caitra (−March Tmax Cool Anomaly)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1951,
    yearEnd: 2024,
    getX: (y) => annualFeats.get(y)?.kb183CoolCaitraAi ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-1.83-COMPOSITE-AI',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 1.83',
    tier: 'Tier 2: Atmospheric ITK',
    rule_label: 'Full v. 1.83 Triad (Cool Caitra + Wet Vaiśākha + Clear May Sky)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1951,
    yearEnd: 2024,
    getX: (y) => annualFeats.get(y)?.kb183CompositeAi ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-1.83-COMPOSITE-ENE',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 1.83',
    tier: 'Tier 2: Atmospheric ITK',
    rule_label: 'Full v. 1.83 Triad (Bengal / East & NE India Pre-Monsoon)',
    target_label: 'East & NE India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1951,
    yearEnd: 2024,
    getX: (y) => annualFeats.get(y)?.kb183CompositeEne ?? NaN,
    getY: (y) => eneRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-1.96-MAKARA-RAIN-AI',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 1.96',
    tier: 'Tier 2: Atmospheric ITK',
    rule_label: 'Makara / Māgha Winter Rain (Jan–Feb Rainfall → Monsoon)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2024,
    getX: (y) => annualFeats.get(y)?.kb196MakaraRainAi ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-1.96-MAKARA-RAIN-ENE',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 1.96',
    tier: 'Tier 2: Atmospheric ITK',
    rule_label: 'Makara / Māgha Winter Rain (East & NE Jan–Feb → Monsoon)',
    target_label: 'East & NE India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2024,
    getX: (y) => annualFeats.get(y)?.kb196MakaraRainEne ?? NaN,
    getY: (y) => eneRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'KB-1.31-VAISAKHA-RAIN-ENE',
    corpus: 'Khanār Bacan',
    verse_ref: 'v. 1.31',
    tier: 'Tier 2: Atmospheric ITK',
    rule_label: 'First Rains of Vaiśākha (East & NE Apr–May Pre-Monsoon Rain)',
    target_label: 'East & NE India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2024,
    getX: (y) => annualFeats.get(y)?.kb131VaisakhaRainEne ?? NaN,
    getY: (y) => eneRain.get(y)?.jjasPctLpa ?? NaN,
  },

  // Bhadrabāhu Saṃhitā — Tier 3 Astrological / Nakṣatra (5 tests)
  {
    test_id: 'BB-10-ONSET-ADHAKA-SID',
    corpus: 'Bhadrabāhu Saṃhitā',
    verse_ref: 'Ch. 10 (vv. 10.3–52)',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: '27-Nakṣatra First-Rain Āḍhaka Table on Kerala Onset (Sidereal)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.bbOnsetAdhakaSid ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'BB-10-ONSET-ADHAKA-550CE',
    corpus: 'Bhadrabāhu Saṃhitā',
    verse_ref: 'Ch. 10 (vv. 10.3–52)',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: '27-Nakṣatra First-Rain Āḍhaka Table (De-Precessed ~550 CE)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.bbOnsetAdhaka550 ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'BB-10-ONSET-ADHAKA-TROP',
    corpus: 'Bhadrabāhu Saṃhitā',
    verse_ref: 'Ch. 10 (vv. 10.3–52)',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: '27-Nakṣatra First-Rain Āḍhaka Table (Tropical 0° Ayanāṃśa)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.bbOnsetAdhakaTrop ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'BB-10-APAGRAHA-LAG',
    corpus: 'Bhadrabāhu Saṃhitā',
    verse_ref: 'Ch. 10 (vv. 10.3–48)',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Ch. 10 Onset Nakṣatra Setback (Apagraha Days) → Deficit',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '-',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.bbOnsetApagrahaDays ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'BB-12.10-GRAHA-YUDDHA',
    corpus: 'Bhadrabāhu Saṃhitā',
    verse_ref: 'vv. 12.10–11',
    tier: 'Tier 3: Astrological / Jyotiṣa',
    rule_label: 'Planetary Wars (Graha-Yuddha < 2° in Nov–Apr Garbha Window)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '-',
    yearStart: 1901,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.bbGarbhaGrahaYuddha ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },

  // Bhadrabāhu Saṃhitā — Tier 2 Atmospheric / Garbha Lag (2 tests)
  {
    test_id: 'BB-12.14-GARBHA-DJF-CLD',
    corpus: 'Bhadrabāhu Saṃhitā',
    verse_ref: 'vv. 12.2–14',
    tier: 'Tier 2: Atmospheric ITK',
    rule_label: 'Winter Garbha Cloud & Moisture Index (ERA5 DJF Cloud + RH)',
    target_label: 'All-India JJAS % LPA',
    expected_sign: '+',
    yearStart: 1951,
    yearEnd: 2026,
    getX: (y) => annualFeats.get(y)?.bb12DjfGarbhaScore ?? NaN,
    getY: (y) => aiRain.get(y)?.jjasPctLpa ?? NaN,
  },
  {
    test_id: 'BB-12.31-MAGHA-TO-JUL',
    corpus: 'Bhadrabāhu Saṃhitā',
    verse_ref: 'vv. 12.4, 12.31–32',
    tier: 'Tier 2: Atmospheric ITK',
    rule_label: '196-Day Garbha Lag (Māgha Jan–Feb Rain → Śrāvaṇa July Rain)',
    target_label: 'All-India July Rain (mm)',
    expected_sign: '+',
    yearStart: 1901,
    yearEnd: 2024,
    getX: (y) => annualFeats.get(y)?.kb196MakaraRainAi ?? NaN,
    getY: (y) => aiRain.get(y)?.julMm ?? NaN,
  },
];

interface HypothesisResultRow {
  test_id: string;
  corpus: string;
  verse_ref: string;
  tier: string;
  rule_label: string;
  target_label: string;
  expected_sign: string;
  span: string;
  n_years: number;
  raw_r: number;
  spearman_rho: number;
  raw_p: number;
  detrended_r: number;
  boot_p: number;
  partial_r_tier1: number;
  partial_p_tier1: number;
  partial_n: number;
  fdr_q: number;
  verdict: string;
}

const hypResults: HypothesisResultRow[] = [];

TEST_SPECS.forEach((spec, idx) => {
  const years: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = spec.yearStart; y <= spec.yearEnd; y++) {
    const xv = spec.getX(y);
    const yv = spec.getY(y);
    if (Number.isFinite(xv) && Number.isFinite(yv)) {
      years.push(y);
      xs.push(xv);
      ys.push(yv);
    }
  }
  const n = years.length;
  const rawR = pearsonR(xs, ys);
  const spRho = spearmanRho(xs, ys);
  const rawP = corrPValue(rawR, n - 2);
  const dx = linearDetrend(years, xs);
  const dy = linearDetrend(years, ys);
  const detR = pearsonR(dx, dy);
  const bootP = blockBootstrapCorrP(dx, dy, 4, 2000, 20261214 + idx * 97);

  // Partial correlation controlling for Tier 1 ocean-atmosphere indices (1951–2026 overlap)
  const pX: number[] = [];
  const pY: number[] = [];
  const cNino: number[] = [];
  const cSoi: number[] = [];
  const cDmi: number[] = [];
  const cEqw: number[] = [];
  for (let i = 0; i < years.length; i++) {
    const ph = physByYear.get(years[i]);
    if (
      ph &&
      Number.isFinite(ph.nino34Mam) &&
      Number.isFinite(ph.soiMam) &&
      Number.isFinite(ph.dmiMam) &&
      Number.isFinite(ph.eqwinMam)
    ) {
      pX.push(xs[i]);
      pY.push(ys[i]);
      cNino.push(ph.nino34Mam);
      cSoi.push(ph.soiMam);
      cDmi.push(ph.dmiMam);
      cEqw.push(ph.eqwinMam);
    }
  }
  let partialR = NaN;
  let partialP = 1;
  if (pX.length >= 20) {
    const rx = olsResiduals(pX, [cNino, cSoi, cDmi, cEqw]);
    const ry = olsResiduals(pY, [cNino, cSoi, cDmi, cEqw]);
    partialR = pearsonR(rx, ry);
    partialP = corrPValue(partialR, pX.length - 6);
  }

  hypResults.push({
    test_id: spec.test_id,
    corpus: spec.corpus,
    verse_ref: spec.verse_ref,
    tier: spec.tier,
    rule_label: spec.rule_label,
    target_label: spec.target_label,
    expected_sign: spec.expected_sign,
    span: `${years[0]}–${years[years.length - 1]}`,
    n_years: n,
    raw_r: round(rawR, 4),
    spearman_rho: round(spRho, 4),
    raw_p: round(rawP, 5),
    detrended_r: round(detR, 4),
    boot_p: round(bootP, 5),
    partial_r_tier1: round(partialR, 4),
    partial_p_tier1: round(partialP, 5),
    partial_n: pX.length,
    fdr_q: 1,
    verdict: 'Fail (Null)',
  });
});

// Joint BH-FDR across all 22 tests (based on detrended block-bootstrap p)
const qVals = bhFdr(hypResults.map((r) => r.boot_p));
hypResults.forEach((r, i) => {
  r.fdr_q = round(qVals[i], 4);
  if (r.fdr_q < 0.05) r.verdict = 'Pass (q < 0.05)';
  else if (r.fdr_q < 0.1) r.verdict = 'Marginal (q < 0.10)';
  else if (r.raw_p < 0.05) r.verdict = 'Nominal Only (Fails BH-FDR)';
  else r.verdict = 'Fail (Null)';
});

// ---------------------------------------------------------------------------
// 6. Daily-Scale Audits on IMD Indore 7-Gauge Composite (2020–2024)
// ---------------------------------------------------------------------------
const indoreDaily = loadCsv('imd_indore_daily_composite.csv').map((r) => ({
  date: (r['date'] ?? '').trim(),
  year: num(r['year']),
  month: num(r['month']),
  day: num(r['day']),
  doy: num(r['doy']),
  mm: num(r['district_mean_mm']),
  rainy: num(r['rainy_day']) === 1 || num(r['district_mean_mm']) >= 2.5,
  moonNaksIdx: Math.round(num(r['moon_naks_idx'])),
  moonNaks: (r['moon_naks'] ?? '').trim(),
  tithi: Math.round(num(r['tithi'])),
  paksa: (r['paksa'] ?? '').trim(),
  weekday: new Date(`${(r['date'] ?? '').trim()}T12:00:00Z`).getUTCDay(), // 0=Sun..6=Sat
}));

const indoreByDate = new Map(indoreDaily.map((d) => [d.date, d]));

// 6A. KB-1.90 Weekday Rain-Spell Persistence ("Saturday 7d, Tuesday 3d, Others 1d")
interface SpellRecord {
  date: string;
  weekday: number;
  group: 'Saturday (Claimed 7 d)' | 'Tuesday (Claimed 3 d)' | 'Other Days (Claimed 1 d)';
  lengthDays: number;
  rain7dMm: number;
  isJjas: boolean;
}

const spells: SpellRecord[] = [];
for (let i = 0; i < indoreDaily.length; i++) {
  const cur = indoreDaily[i];
  const prevRainy = i > 0 ? indoreDaily[i - 1].rainy : false;
  if (cur.rainy && !prevRainy) {
    let len = 1;
    while (i + len < indoreDaily.length && indoreDaily[i + len].rainy) len++;
    let rain7 = 0;
    for (let k = 0; k < 7 && i + k < indoreDaily.length; k++) rain7 += indoreDaily[i + k].mm;
    const grp: SpellRecord['group'] =
      cur.weekday === 6
        ? 'Saturday (Claimed 7 d)'
        : cur.weekday === 2
          ? 'Tuesday (Claimed 3 d)'
          : 'Other Days (Claimed 1 d)';
    spells.push({
      date: cur.date,
      weekday: cur.weekday,
      group: grp,
      lengthDays: len,
      rain7dMm: rain7,
      isJjas: cur.month >= 6 && cur.month <= 9,
    });
  }
}

function summarizeKb190(subset: SpellRecord[]) {
  const groups: SpellRecord['group'][] = [
    'Saturday (Claimed 7 d)',
    'Tuesday (Claimed 3 d)',
    'Other Days (Claimed 1 d)',
  ];
  const rows = groups.map((g) => {
    const arr = subset.filter((s) => s.group === g);
    return {
      group: g,
      claimed_days: g.startsWith('Saturday') ? 7 : g.startsWith('Tuesday') ? 3 : 1,
      n_spells: arr.length,
      mean_duration_days: round(mean(arr.map((a) => a.lengthDays)), 2),
      median_duration_days: round(
        arr.length
          ? [...arr.map((a) => a.lengthDays)].sort((a, b) => a - b)[Math.floor(arr.length / 2)]
          : 0,
        1,
      ),
      mean_7d_rain_mm: round(mean(arr.map((a) => a.rain7dMm)), 1),
    };
  });
  // Permutation test: Sat+Tue weighted (7,3,1) vs actual duration
  const claimed = subset.map((s) => (s.weekday === 6 ? 7 : s.weekday === 2 ? 3 : 1));
  const actual = subset.map((s) => s.lengthDays);
  const rObs = pearsonR(claimed, actual);
  const pVal = corrPValue(rObs, subset.length - 2);
  return { n_total_spells: subset.length, r_claimed_vs_actual: round(rObs, 4), p_value: round(pVal, 4), groups: rows };
}

const kb190AllYear = summarizeKb190(spells);
const kb190Jjas = summarizeKb190(spells.filter((s) => s.isJjas));

// 6B. Bhadrabāhu Ch. 10 Indore First-Rain Audit (2020–2024)
const bb10IndoreYears = [2020, 2021, 2022, 2023, 2024].map((y) => {
  const yDays = indoreDaily.filter((d) => d.year === y);
  const jjasMm = yDays
    .filter((d) => d.month >= 6 && d.month <= 9)
    .reduce((s, d) => s + d.mm, 0);
  // First monsoon rain: first day >= 2.5 mm on/after May 25 (Jyeṣṭha onset window, v. 10.2)
  const firstRain = yDays.find((d) => (d.month === 5 && d.day >= 25) || d.month >= 6 ? d.mm >= 2.5 : false);
  const astro = firstRain ? dailyAstroByDate.get(firstRain.date) : undefined;
  const naksIdx = astro?.moonNaksIdx ?? firstRain?.moonNaksIdx ?? 1;
  const entry = BHADRABAHU_CH10_TABLE[naksIdx];
  return {
    year: y,
    first_rain_date: firstRain?.date ?? '—',
    first_rain_mm: round(firstRain?.mm ?? 0, 1),
    moon_naksatra: entry?.name ?? firstRain?.moonNaks ?? '—',
    bb_predicted_adhaka: entry?.adhaka ?? 0,
    bb_apagraha_days: entry?.apagrahaDays ?? 0,
    bb_crop_verdict: entry?.cropVerdict ?? '—',
    observed_indore_jjas_mm: round(jjasMm, 1),
  };
});

// 6C. Bhadrabāhu Ch. 12 Exact 196-Day Garbha Gestation Audit (Indore Daily 2020–2024)
const lag196Antecedent: number[] = [];
const lag196Monsoon: number[] = [];
const abundant196Delivery: number[] = [];
const condemned196Delivery: number[] = [];
const neutral196Delivery: number[] = [];

for (const d of indoreDaily) {
  if (d.month < 6 || d.month > 9) continue;
  const tMs = new Date(`${d.date}T12:00:00Z`).getTime();
  const prevMs = tMs - 196 * 86400000;
  const prevDate = new Date(prevMs).toISOString().slice(0, 10);
  const ant = indoreByDate.get(prevDate);
  if (!ant) continue;

  // ±2 day delivery window mean around day t (for garbha gestation match)
  let delivSum = 0;
  let delivCnt = 0;
  for (let off = -2; off <= 2; off++) {
    const dt = new Date(tMs + off * 86400000).toISOString().slice(0, 10);
    const rec = indoreByDate.get(dt);
    if (rec) {
      delivSum += rec.mm;
      delivCnt++;
    }
  }
  const delivMean = delivCnt ? delivSum / delivCnt : d.mm;

  lag196Antecedent.push(ant.mm);
  lag196Monsoon.push(delivMean);

  // Classify antecedent garbha day by Bhadrabāhu vv. 12.15–18 (Abundant) vs. vv. 12.29–30 (Kṛṣṇa Pakṣa or Citrā = Condemned)
  const astroAnt = dailyAstroByDate.get(prevDate);
  const antNaks = astroAnt?.moonNaksIdx ?? ant.moonNaksIdx;
  const antIsKrsna = astroAnt ? astroAnt.tithi > 15 : ant.paksa.toLowerCase().includes('k');
  if (antIsKrsna || antNaks === 14) {
    condemned196Delivery.push(delivMean);
  } else if (BB12_ABUNDANT_NAKS.has(antNaks)) {
    abundant196Delivery.push(delivMean);
  } else {
    neutral196Delivery.push(delivMean);
  }
}

const bb12Lag196R = pearsonR(lag196Antecedent, lag196Monsoon);
const bb12Lag196P = corrPValue(bb12Lag196R, lag196Antecedent.length - 2);
// Two-sample Welch t-test: Abundant vs Condemned 196-day delivery rainfall
const mAb = mean(abundant196Delivery);
const mCo = mean(condemned196Delivery);
const vAb = sd(abundant196Delivery) ** 2 / Math.max(1, abundant196Delivery.length);
const vCo = sd(condemned196Delivery) ** 2 / Math.max(1, condemned196Delivery.length);
const zDiff = (mAb - mCo) / Math.sqrt(vAb + vCo);
const pAbVsCo = 2 * (1 - normalCdf(Math.abs(zDiff)));

// ---------------------------------------------------------------------------
// 7. Strict Out-of-Sample Holdout Ablation (Train 1951–2016 | Test 2017–2026 & 2021–2026)
// ---------------------------------------------------------------------------
function fitPredictRidge(
  trainX: number[][],
  trainY: number[],
  testX: number[][],
  lambda = 12,
): { preds: number[]; residSd: number } {
  const n = trainX.length;
  const p = trainX[0]?.length ?? 0;
  const meanY = mean(trainY);
  if (p === 0) {
    const preds = testX.map(() => meanY);
    const residSd = sd(trainY);
    return { preds, residSd };
  }
  // Standardize features strictly on training split
  const mus: number[] = [];
  const sigs: number[] = [];
  for (let j = 0; j < p; j++) {
    const col = trainX.map((r) => r[j]);
    const mu = mean(col);
    const s = sd(col);
    mus.push(mu);
    sigs.push(s > 1e-9 ? s : 1);
  }
  const Ztr = trainX.map((r) => r.map((v, j) => (v - mus[j]) / sigs[j]));
  const Zte = testX.map((r) => r.map((v, j) => (v - mus[j]) / sigs[j]));
  const yCenter = trainY.map((v) => v - meanY);

  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < p; a++) {
      Xty[a] += Ztr[i][a] * yCenter[i];
      for (let b = 0; b < p; b++) XtX[a][b] += Ztr[i][a] * Ztr[i][b];
    }
  }
  for (let a = 0; a < p; a++) XtX[a][a] += lambda;
  const beta = solveLinearSystem(XtX, Xty);

  const trResids = Ztr.map((r, i) => {
    let pr = meanY;
    for (let j = 0; j < p; j++) pr += r[j] * beta[j];
    return trainY[i] - pr;
  });
  const preds = Zte.map((r) => {
    let pr = meanY;
    for (let j = 0; j < p; j++) pr += r[j] * beta[j];
    return pr;
  });
  return { preds, residSd: sd(trResids) };
}

function evalOos(obs: number[], preds: number[], residSd: number, climSd: number) {
  const n = obs.length;
  const r = pearsonR(obs, preds);
  const rmse = Math.sqrt(mean(obs.map((o, i) => (o - preds[i]) ** 2)));
  const mae = mean(obs.map((o, i) => Math.abs(o - preds[i])));

  const cat = (v: number): number => (v < 90 ? 0 : v > 110 ? 2 : 1);
  let hits = 0;
  const oCnt = [0, 0, 0];
  const pCnt = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const oc = cat(obs[i]);
    const pc = cat(preds[i]);
    if (oc === pc) hits++;
    oCnt[oc]++;
    pCnt[pc]++;
  }
  const hitRate = (hits / n) * 100;
  const expCorrect =
    (oCnt[0] * pCnt[0] + oCnt[1] * pCnt[1] + oCnt[2] * pCnt[2]) / n;
  const hss = n - expCorrect > 0 ? (hits - expCorrect) / (n - expCorrect) : 0;

  // Ranked Probability Skill Score (RPSS) vs 1951–2016 Climatology Gaussian
  const rps = (mu: number, sig: number, o: number): number => {
    const pDef = normalCdf((90 - mu) / sig);
    const pNorm = normalCdf((110 - mu) / sig);
    const oDef = o < 90 ? 1 : 0;
    const oNorm = o <= 110 ? 1 : 0;
    return (pDef - oDef) ** 2 + (pNorm - oNorm) ** 2;
  };
  const rpsModel = mean(obs.map((o, i) => rps(preds[i], residSd, o)));
  const rpsClim = mean(obs.map((o) => rps(100, climSd, o)));
  const rpss = rpsClim > 0 ? 1 - rpsModel / rpsClim : 0;

  return {
    n_test: n,
    r: round(r, 3),
    rmse_pct_lpa: round(rmse, 2),
    mae_pct_lpa: round(mae, 2),
    hit_rate_pct: round(hitRate, 1),
    hss: round(hss, 3),
    rpss: round(rpss, 3),
  };
}

interface AblationModelSpec {
  id: string;
  label: string;
  tier_summary: string;
  lambda: number;
  getVec: (y: number) => number[];
}

// Note: for 2025–2026 where gridded Mar Tmax isn't released, Tier 2 physical uses ERA5 DJF Garbha + ERA5 May Clear Sky (both complete 1951–2026!)
const ABLATION_MODELS: AblationModelSpec[] = [
  {
    id: 'CLIM',
    label: 'Model 0 · Climatology Baseline (1951–2016 Mean)',
    tier_summary: 'Reference',
    lambda: 1,
    getVec: () => [],
  },
  {
    id: 'KB_T3',
    label: 'Model 1 · Khanār Bacan Tier 3 Astro/Calendar Only',
    tier_summary: 'KB vv. 1.16, 1.34, 2.5, 2.8–10 (6 features)',
    lambda: 15,
    getVec: (y) => {
      const f = annualFeats.get(y)!;
      return [
        f.kbKingMinScore,
        f.kbCaitra1LunarScore,
        f.kbCaitra1SolarScore,
        f.kbCaitra13Sat,
        f.kbFiveSatMina,
        f.kbPhalgunaRohiniScore,
      ];
    },
  },
  {
    id: 'BB_T3',
    label: 'Model 2 · Bhadrabāhu Saṃhitā Tier 3 Nakṣatra/War Only',
    tier_summary: 'BB Ch. 10 Āḍhaka/Apagraha + Ch. 12 Graha-Yuddha (3 features)',
    lambda: 15,
    getVec: (y) => {
      const f = annualFeats.get(y)!;
      return [f.bbOnsetAdhakaSid, f.bbOnsetApagrahaDays, f.bbGarbhaGrahaYuddha];
    },
  },
  {
    id: 'KB_BB_T2',
    label: 'Model 3 · Khanā + Bhadrabāhu Tier 2 Physical ITK Only',
    tier_summary: 'BB-12 DJF Cloud/RH Garbha + KB-1.83 May Clear Sky & CAPE (3 features)',
    lambda: 15,
    getVec: (y) => {
      const e = era5ByYear.get(y)!;
      return [e.djfCloud, e.djfRh, -e.mayCloud];
    },
  },
  {
    id: 'PHYS_T1',
    label: 'Model 4 · Tier 1 Physical Climate Baseline (Frame-Invariant)',
    tier_summary: 'Niño 3.4 MAM + Tendency, SOI MAM + Tendency, DMI MAM, EQUINOO MAM (6 features)',
    lambda: 10,
    getVec: (y) => {
      const p = physByYear.get(y)!;
      return [p.nino34Mam, p.nino34Tend, p.soiMam, p.soiTend, p.dmiMam, p.eqwinMam];
    },
  },
  {
    id: 'PHYS_PLUS_KB_BB',
    label: 'Model 5 · Tier 1 Physical + Khanār Bacan & Bhadrabāhu Combined',
    tier_summary: 'Tier 1 Physical + All KB/BB Tier 2 & Tier 3 Rules (18 features)',
    lambda: 20,
    getVec: (y) => {
      const p = physByYear.get(y)!;
      const f = annualFeats.get(y)!;
      const e = era5ByYear.get(y)!;
      return [
        p.nino34Mam,
        p.nino34Tend,
        p.soiMam,
        p.soiTend,
        p.dmiMam,
        p.eqwinMam,
        e.djfCloud,
        e.djfRh,
        -e.mayCloud,
        f.kbKingMinScore,
        f.kbCaitra1LunarScore,
        f.kbCaitra1SolarScore,
        f.kbCaitra13Sat,
        f.kbFiveSatMina,
        f.kbPhalgunaRohiniScore,
        f.bbOnsetAdhakaSid,
        f.bbOnsetApagrahaDays,
        f.bbGarbhaGrahaYuddha,
      ];
    },
  },
];

const trainYears = Array.from({ length: 66 }, (_, i) => 1951 + i);
const test1726 = Array.from({ length: 10 }, (_, i) => 2017 + i);
const test2126 = Array.from({ length: 6 }, (_, i) => 2021 + i);

const trainY = trainYears.map((y) => aiRain.get(y)!.jjasPctLpa);
const climSd = sd(trainY);

const holdoutRows = ABLATION_MODELS.flatMap((m) => {
  const trX = trainYears.map((y) => m.getVec(y));
  const te17X = test1726.map((y) => m.getVec(y));
  const te21X = test2126.map((y) => m.getVec(y));
  const obs17 = test1726.map((y) => aiRain.get(y)!.jjasPctLpa);
  const obs21 = test2126.map((y) => aiRain.get(y)!.jjasPctLpa);
  const f17 = fitPredictRidge(trX, trainY, te17X, m.lambda);
  const f21 = fitPredictRidge(trX, trainY, te21X, m.lambda);
  return [
    {
      window: '2017–2026',
      model_id: m.id,
      model_label: m.label,
      tier_summary: m.tier_summary,
      ...evalOos(obs17, f17.preds, f17.residSd, climSd),
    },
    {
      window: '2021–2026',
      model_id: m.id,
      model_label: m.label,
      tier_summary: m.tier_summary,
      ...evalOos(obs21, f21.preds, f21.residSd, climSd),
    },
  ];
});

// ---------------------------------------------------------------------------
// 8. Export Verified CSV & JSON Artifacts
// ---------------------------------------------------------------------------
const csvText = Papa.unparse(hypResults);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'pub_verification_khanar_bhadrabahu_tests.csv'),
  csvText,
  'utf8',
);

const summaryObj = {
  generated_at: new Date().toISOString(),
  corpus_scope: {
    khanar_bacan_catalog_rules: 27,
    bhadrabahu_samhita_catalog_rules: 43,
    total_catalog_rules_all_14_corpora: 2670,
    operationalized_annual_tests: hypResults.length,
    khanar_tests: hypResults.filter((r) => r.corpus === 'Khanār Bacan').length,
    bhadrabahu_tests: hypResults.filter((r) => r.corpus === 'Bhadrabāhu Saṃhitā').length,
    tier2_tests: hypResults.filter((r) => r.tier.startsWith('Tier 2')).length,
    tier3_tests: hypResults.filter((r) => r.tier.startsWith('Tier 3')).length,
    pass_fdr_q05: hypResults.filter((r) => r.fdr_q < 0.05).length,
    pass_fdr_q10: hypResults.filter((r) => r.fdr_q < 0.1).length,
    nominal_p05_count: hypResults.filter((r) => r.raw_p < 0.05).length,
  },
  daily_indore_audits: {
    kb_190_weekday_persistence_all_year: kb190AllYear,
    kb_190_weekday_persistence_jjas: kb190Jjas,
    bb_ch10_first_rain_indore_2020_2024: bb10IndoreYears,
    bb_ch12_196day_garbha_audit: {
      n_jjas_days_matched: lag196Antecedent.length,
      r_day_t_minus_196_vs_t: round(bb12Lag196R, 4),
      p_value: round(bb12Lag196P, 4),
      abundant_naksatra_garbha_n: abundant196Delivery.length,
      abundant_naksatra_mean_delivery_mm_day: round(mAb, 2),
      condemned_krsna_citra_garbha_n: condemned196Delivery.length,
      condemned_krsna_citra_mean_delivery_mm_day: round(mCo, 2),
      neutral_garbha_n: neutral196Delivery.length,
      neutral_mean_delivery_mm_day: round(mean(neutral196Delivery), 2),
      welch_p_abundant_vs_condemned: round(pAbVsCo, 4),
    },
  },
  holdout_ablation: holdoutRows,
};

fs.writeFileSync(
  path.join(ASSETS_DIR, 'pub_verification_khanar_bhadrabahu_summary.json'),
  JSON.stringify(summaryObj, null, 2),
  'utf8',
);

console.log('=== Khanār Bacan & Bhadrabāhu Research Pipeline Complete ===');
console.log('Total annual hypotheses tested:', hypResults.length);
console.log(
  'Pass BH-FDR q<0.05:',
  summaryObj.corpus_scope.pass_fdr_q05,
  '| q<0.10:',
  summaryObj.corpus_scope.pass_fdr_q10,
  '| Nominal raw p<0.05:',
  summaryObj.corpus_scope.nominal_p05_count,
);
console.log('\nTop 5 |raw_r| hypotheses:');
[...hypResults]
  .sort((a, b) => Math.abs(b.raw_r) - Math.abs(a.raw_r))
  .slice(0, 5)
  .forEach((r) =>
    console.log(
      `  ${r.test_id} (${r.corpus}, ${r.tier}): r=${r.raw_r}, det_r=${r.detrended_r}, boot_p=${r.boot_p}, partial_r=${r.partial_r_tier1}, q=${r.fdr_q} -> ${r.verdict}`,
    ),
  );
console.log('\nIndore KB-1.90 JJAS Spells:', JSON.stringify(kb190Jjas));
console.log('Indore BB-12 196-day Garbha:', JSON.stringify(summaryObj.daily_indore_audits.bb_ch12_196day_garbha_audit));
console.log('\nHoldout 2017–2026:');
holdoutRows
  .filter((h) => h.window === '2017–2026')
  .forEach((h) =>
    console.log(
      `  ${h.model_id}: r=${h.r}, RMSE=${h.rmse_pct_lpa}%, MAE=${h.mae_pct_lpa}%, Hit=${h.hit_rate_pct}%, HSS=${h.hss}, RPSS=${h.rpss}`,
    ),
  );
console.log('\nHoldout 2021–2026:');
holdoutRows
  .filter((h) => h.window === '2021–2026')
  .forEach((h) =>
    console.log(
      `  ${h.model_id}: r=${h.r}, RMSE=${h.rmse_pct_lpa}%, MAE=${h.mae_pct_lpa}%, Hit=${h.hit_rate_pct}%, HSS=${h.hss}, RPSS=${h.rpss}`,
    ),
  );
