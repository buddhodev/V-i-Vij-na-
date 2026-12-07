/**
 * Computes two rigorous scientific evaluation suites across all 6 Indian rainfall regions:
 *
 * PART A — Classification Performance & Confusion Matrices
 *   1. Model-level 3-class classification (Below normal / Near normal / Above normal, ±10% anomaly)
 *      on BOTH untouched 1996–2016 Holdout (21 yrs) AND 1966–2016 Expanding Rolling-Origin CV (51 yrs):
 *      - Overall Accuracy
 *      - Macro Precision, Macro Recall (= Balanced Accuracy), Macro F1
 *      - Per-class Precision, Recall, F1 (Below, Near, Above)
 *      - Full 3×3 Confusion Matrix counts
 *   2. Individual Traditional Astronomical Rule directional classification (16 pre-31-May rules):
 *      - Predicting target anomaly direction (Wet rule -> positive/above-normal, Dry rule -> negative/below-normal)
 *      - Accuracy, Precision, Recall, F1, Balanced Accuracy, TP/FP/FN/TN
 *
 * PART B — Statistical Association (1871–2016, n = 146 years × 6 regions)
 *   For all 16 pre-31-May classical astronomical indicators vs. JJAS (Monsoon), MAM (Pre-Monsoon), and ANN (Annual):
 *   - Pearson correlation (r) & exact two-sided t-test p-value
 *   - Spearman rank correlation (rho, mid-rank tie correction) & two-sided p-value
 *   - Chi-square test of independence (chi2, df, exact upper-tail p-value) & Cramér's V
 *     against 3-class rainfall categories (Below / Near / Above normal)
 *   - Benjamini–Hochberg FDR q-values across the 16 indicators per region/target
 *   - Lagged cross-correlations across lags k = -2, -1, 0, +1, +2 years (indicator[t] vs JJAS[t + k])
 *
 * Run via: npx tsx scripts/run_classification_and_association.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const ASSETS_DIR = path.resolve(process.cwd(), 'public/assets/aistudio');

const REGIONS = [
  'All India',
  'Northwest India',
  'West Central India',
  'Northeast India',
  'Central Northeast India',
  'Peninsular India',
] as const;

const CLASSES = ['Below normal', 'Near normal', 'Above normal'] as const;
type RainClass = (typeof CLASSES)[number];

function classifyAnomaly(anomPct: number, threshold = 10.0): RainClass {
  if (anomPct < -threshold) return 'Below normal';
  if (anomPct > threshold) return 'Above normal';
  return 'Near normal';
}

// ---------------- Exact Special Functions (Beta / Gamma for t-test & Chi-square p-values) ----------------

function logGamma(z: number): number {
  const cof = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += cof[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function regularizedGammaQ(a: number, x: number): number {
  if (x <= 0) return 1.0;
  const gln = logGamma(a);
  if (x < a + 1.0) {
    let ap = a;
    let sum = 1.0 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1.0;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    const p = sum * Math.exp(-x + a * Math.log(x) - gln);
    return Math.max(0, Math.min(1, 1.0 - p));
  }
  let b = x + 1.0 - a;
  let c = 1.0 / 1e-30;
  let d = 1.0 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2.0;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1.0 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1.0) < 1e-12) break;
  }
  const q = Math.exp(-x + a * Math.log(x) - gln) * h;
  return Math.max(0, Math.min(1, q));
}

function chiSquarePValue(chi2: number, df: number): number {
  if (chi2 <= 0 || df <= 0) return 1.0;
  return regularizedGammaQ(df / 2.0, chi2 / 2.0);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-12;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedBetaI(x: number, a: number, b: number): number {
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

function correlationPValue(r: number, n: number): number {
  if (n <= 2) return 1.0;
  const clamped = Math.max(-0.9999999, Math.min(0.9999999, r));
  const df = n - 2;
  const t2 = (clamped * clamped * df) / (1 - clamped * clamped);
  const x = df / (df + t2);
  return Math.max(0, Math.min(1, regularizedBetaI(x, df / 2, 0.5)));
}

function bhFdr(pValues: number[]): number[] {
  const m = pValues.length;
  const indexed = pValues.map((p, i) => ({ i, p })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let minQ = 1.0;
  for (let rank = m; rank >= 1; rank--) {
    const { i, p } = indexed[rank - 1];
    minQ = Math.min(minQ, (p * m) / rank);
    q[i] = Number(Math.min(1, minQ).toFixed(4));
  }
  return q;
}

// ---------------- Correlation & Categorical Association Functions ----------------

function pearsonCorr(x: number[], y: number[]): { r: number; p: number } {
  const n = x.length;
  if (n < 3) return { r: 0, p: 1 };
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const ax = x[i] - mx;
    const ay = y[i] - my;
    num += ax * ay;
    dx += ax * ax;
    dy += ay * ay;
  }
  if (dx < 1e-12 || dy < 1e-12) return { r: 0, p: 1 };
  const r = num / Math.sqrt(dx * dy);
  return { r, p: correlationPValue(r, n) };
}

function averageRanks(vals: number[]): number[] {
  const n = vals.length;
  const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

function spearmanCorr(x: number[], y: number[]): { rho: number; p: number } {
  const rx = averageRanks(x);
  const ry = averageRanks(y);
  const { r, p } = pearsonCorr(rx, ry);
  return { rho: r, p };
}

function chiSquareAndCramersV(
  catX: string[],
  catY: string[],
): { chi2: number; df: number; p: number; cramersV: number } {
  const n = catX.length;
  const xLabels = Array.from(new Set(catX)).sort();
  const yLabels = Array.from(new Set(catY)).sort();
  const r = xLabels.length;
  const c = yLabels.length;
  if (r < 2 || c < 2 || n === 0) {
    return { chi2: 0, df: 0, p: 1, cramersV: 0 };
  }

  const xMap = new Map(xLabels.map((l, idx) => [l, idx]));
  const yMap = new Map(yLabels.map((l, idx) => [l, idx]));
  const table: number[][] = Array.from({ length: r }, () =>
    new Array<number>(c).fill(0),
  );
  const rowSums = new Array<number>(r).fill(0);
  const colSums = new Array<number>(c).fill(0);

  for (let i = 0; i < n; i++) {
    const xi = xMap.get(catX[i])!;
    const yi = yMap.get(catY[i])!;
    table[xi][yi] += 1;
    rowSums[xi] += 1;
    colSums[yi] += 1;
  }

  let chi2 = 0;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      const expected = (rowSums[i] * colSums[j]) / n;
      if (expected > 0) {
        const diff = table[i][j] - expected;
        chi2 += (diff * diff) / expected;
      }
    }
  }
  const df = (r - 1) * (c - 1);
  const p = chiSquarePValue(chi2, df);
  const minDim = Math.min(r - 1, c - 1);
  const cramersV = minDim > 0 ? Math.sqrt(chi2 / (n * minDim)) : 0;
  return { chi2, df, p, cramersV };
}

// ---------------- 3-Class Classification Metrics & Confusion Matrix ----------------

interface ThreeClassMetrics {
  n_samples: number;
  accuracy: number;
  balanced_accuracy: number;
  macro_precision: number;
  macro_recall: number;
  macro_f1: number;
  prec_below: number;
  rec_below: number;
  f1_below: number;
  prec_near: number;
  rec_near: number;
  f1_near: number;
  prec_above: number;
  rec_above: number;
  f1_above: number;
  cm_b_b: number;
  cm_b_n: number;
  cm_b_a: number;
  cm_n_b: number;
  cm_n_n: number;
  cm_n_a: number;
  cm_a_b: number;
  cm_a_n: number;
  cm_a_a: number;
}

function computeThreeClassMetrics(
  actual: RainClass[],
  predicted: RainClass[],
): ThreeClassMetrics {
  const cm: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const idxMap: Record<RainClass, number> = {
    'Below normal': 0,
    'Near normal': 1,
    'Above normal': 2,
  };

  let correct = 0;
  const n = actual.length;
  for (let i = 0; i < n; i++) {
    const ai = idxMap[actual[i]];
    const pi = idxMap[predicted[i]];
    cm[ai][pi] += 1;
    if (ai === pi) correct++;
  }

  const prec: number[] = [];
  const rec: number[] = [];
  const f1: number[] = [];
  const presentRecalls: number[] = [];
  const presentPrecs: number[] = [];
  const presentF1s: number[] = [];

  for (let c = 0; c < 3; c++) {
    const tp = cm[c][c];
    const rowSum = cm[c][0] + cm[c][1] + cm[c][2];
    const colSum = cm[0][c] + cm[1][c] + cm[2][c];
    const p = colSum > 0 ? tp / colSum : 0;
    const r = rowSum > 0 ? tp / rowSum : 0;
    const f = p + r > 0 ? (2 * p * r) / (p + r) : 0;
    prec.push(p);
    rec.push(r);
    f1.push(f);
    if (rowSum > 0) {
      presentRecalls.push(r);
      presentPrecs.push(p);
      presentF1s.push(f);
    }
  }

  const mean = (arr: number[]) =>
    arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

  return {
    n_samples: n,
    accuracy: Number((correct / Math.max(1, n)).toFixed(4)),
    balanced_accuracy: Number(mean(presentRecalls).toFixed(4)),
    macro_precision: Number(mean(presentPrecs).toFixed(4)),
    macro_recall: Number(mean(presentRecalls).toFixed(4)),
    macro_f1: Number(mean(presentF1s).toFixed(4)),
    prec_below: Number(prec[0].toFixed(4)),
    rec_below: Number(rec[0].toFixed(4)),
    f1_below: Number(f1[0].toFixed(4)),
    prec_near: Number(prec[1].toFixed(4)),
    rec_near: Number(rec[1].toFixed(4)),
    f1_near: Number(f1[1].toFixed(4)),
    prec_above: Number(prec[2].toFixed(4)),
    rec_above: Number(rec[2].toFixed(4)),
    f1_above: Number(f1[2].toFixed(4)),
    cm_b_b: cm[0][0],
    cm_b_n: cm[0][1],
    cm_b_a: cm[0][2],
    cm_n_b: cm[1][0],
    cm_n_n: cm[1][1],
    cm_n_a: cm[1][2],
    cm_a_b: cm[2][0],
    cm_a_n: cm[2][1],
    cm_a_a: cm[2][2],
  };
}

// ---------------- Lightweight Standardized Ridge for Expanding CV Classification ----------------

interface RowXY {
  year: number;
  x: number[];
  y: number;
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-12) continue;
    for (let c = col; c <= n; c++) M[col][c] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

function fitPredictRidge(train: RowXY[], test: RowXY[], alpha = 10.0): number[] {
  const n = train.length;
  const p = train[0].x.length;
  const meanX = new Array<number>(p).fill(0);
  let meanY = 0;
  for (const row of train) {
    meanY += row.y;
    for (let j = 0; j < p; j++) meanX[j] += row.x[j];
  }
  meanY /= n;
  for (let j = 0; j < p; j++) meanX[j] /= n;

  const stdX = new Array<number>(p).fill(0);
  for (const row of train) {
    for (let j = 0; j < p; j++) {
      const d = row.x[j] - meanX[j];
      stdX[j] += d * d;
    }
  }
  for (let j = 0; j < p; j++) {
    stdX[j] = Math.sqrt(stdX[j] / n);
    if (stdX[j] < 1e-12) stdX[j] = 1.0;
  }

  const XtX: number[][] = Array.from({ length: p }, () =>
    new Array<number>(p).fill(0),
  );
  const Xty = new Array<number>(p).fill(0);

  for (const row of train) {
    const z = row.x.map((v, j) => (v - meanX[j]) / stdX[j]);
    const yc = row.y - meanY;
    for (let j = 0; j < p; j++) {
      Xty[j] += z[j] * yc;
      for (let k = j; k < p; k++) XtX[j][k] += z[j] * z[k];
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
    XtX[j][j] += alpha;
  }

  const w = solveLinearSystem(XtX, Xty);
  return test.map((row) => {
    let pred = meanY;
    for (let j = 0; j < p; j++) pred += w[j] * ((row.x[j] - meanX[j]) / stdX[j]);
    return pred;
  });
}

// ---------------- Load Source Datasets ----------------

const rainRaw = Papa.parse<Record<string, string>>(
  fs.readFileSync(path.join(ASSETS_DIR, 'rainfall_clean_mm_6b4ab5ac.csv'), 'utf8'),
  { header: true, skipEmptyLines: 'greedy' },
).data.filter((r) => r.region && r.year);

const astroRaw = Papa.parse<Record<string, string>>(
  fs.readFileSync(path.join(ASSETS_DIR, 'astro_features_1871_2016.csv'), 'utf8'),
  { header: true, skipEmptyLines: 'greedy' },
).data.filter((r) => r.year);

const holdoutPredsRaw = Papa.parse<Record<string, string>>(
  fs.readFileSync(path.join(ASSETS_DIR, 'astro_ablation_predictions.csv'), 'utf8'),
  { header: true, skipEmptyLines: 'greedy' },
).data.filter((r) => r.region && r.year && r.model);

interface RainRow {
  region: string;
  year: number;
  JAN: number;
  FEB: number;
  MAR: number;
  APR: number;
  MAY: number;
  MAM: number;
  JJAS: number;
  ANN: number;
}

const rainData: RainRow[] = rainRaw.map((r) => ({
  region: r.region.trim(),
  year: Number(r.year),
  JAN: Number(r.JAN),
  FEB: Number(r.FEB),
  MAR: Number(r.MAR),
  APR: Number(r.APR),
  MAY: Number(r.MAY),
  MAM: Number(r.MAM),
  JJAS: Number(r.JJAS),
  ANN: Number(r.ANN),
}));

const refMeanByRegion = new Map<string, number>();
for (const region of REGIONS) {
  const refRows = rainData.filter(
    (r) => r.region === region && r.year >= 1871 && r.year <= 1995,
  );
  refMeanByRegion.set(
    region,
    refRows.reduce((a, r) => a + r.JJAS, 0) / refRows.length,
  );
}

const INDICATOR_META: readonly {
  key: string;
  ruleId: string;
  label: string;
  source: string;
  claimed: 'Wet (+)' | 'Dry (-)';
  discretize: (v: number) => string;
  rulePredicate: (a: Record<string, number>) => boolean;
}[] = [
  {
    key: 'caitra_benefic_score',
    ruleId: 'KP-08 / KP-09',
    label: 'Caitra Śukla Pratipadā Weekday Score',
    source: 'Kṛṣi Parāśara',
    claimed: 'Wet (+)',
    discretize: (v) => (v > 0 ? 'Benefic' : v < 0 ? 'Malefic' : 'Neutral'),
    rulePredicate: (a) => a.caitra_benefic_score === 1,
  },
  {
    key: 'phalguna_rohini_yoga',
    ruleId: 'KP-07',
    label: 'Phālguna Śukla Rohiṇī Yoga',
    source: 'Kṛṣi Parāśara',
    claimed: 'Wet (+)',
    discretize: (v) => (v === 1 ? 'Active' : 'Inactive'),
    rulePredicate: (a) => a.phalguna_rohini_yoga === 1,
  },
  {
    key: 'mesa_time_score',
    ruleId: 'KP-11',
    label: 'Meṣa Saṅkrānti Daytime Ingress',
    source: 'Kṛṣi Parāśara',
    claimed: 'Wet (+)',
    discretize: (v) => (v > 0 ? 'Daytime' : v < 0 ? 'Night/Twilight' : 'Neutral'),
    rulePredicate: (a) => a.mesa_time_score === 1,
  },
  {
    key: 'mesa_weekday_benefic',
    ruleId: 'KP-11 / NJ-23',
    label: 'Meṣa Saṅkrānti Weekday Score',
    source: 'KP / Narapati Jayacaryā',
    claimed: 'Wet (+)',
    discretize: (v) => (v > 0 ? 'Benefic' : 'Malefic'),
    rulePredicate: (a) => a.mesa_weekday_benefic === 1,
  },
  {
    key: 'samudra_cakra_score',
    ruleId: 'NJ-023',
    label: 'Samudra–Parvata Cakra Score',
    source: 'Narapati Jayacaryā',
    claimed: 'Wet (+)',
    discretize: (v) => (v >= 0.5 ? 'Samudra/Wet' : v <= -0.5 ? 'Parvata/Dry' : 'Mid'),
    rulePredicate: (a) => a.samudra_cakra_score >= 0.5,
  },
  {
    key: 'makara_weekday_benefic',
    ruleId: 'NM-12.14',
    label: 'Makara Saṅkrānti Benefic Weekday',
    source: 'Nāradīya Mayūracitra',
    claimed: 'Wet (+)',
    discretize: (v) => (v > 0 ? 'Benefic' : 'Malefic'),
    rulePredicate: (a) => a.makara_weekday_benefic === 1,
  },
  {
    key: 'saptanadi_water_balance',
    ruleId: 'NJ-003 / NJ-005',
    label: 'Saptanāḍī Water–Wind Balance (31 May)',
    source: 'Narapati Jayacaryā',
    claimed: 'Wet (+)',
    discretize: (v) => (v > 0 ? 'Water-Dominant' : v < 0 ? 'Dry/Wind' : 'Balanced'),
    rulePredicate: (a) => a.saptanadi_water_balance > 0,
  },
  {
    key: 'mars_ahead_of_sun',
    ruleId: 'KP-18 / NJ-022',
    label: 'Mars Ahead of Sun (31 May)',
    source: 'KP / Narapati Jayacaryā',
    claimed: 'Dry (-)',
    discretize: (v) => (v === 1 ? 'Mars Ahead' : 'Sun Ahead'),
    rulePredicate: (a) => a.mars_ahead_of_sun === 1,
  },
  {
    key: 'jupiter_sidereal_sin',
    ruleId: 'BS-Ch.8 (sin)',
    label: 'Jupiter Sidereal Hemisphere (sin λ)',
    source: 'Bṛhat Saṃhitā',
    claimed: 'Wet (+)',
    discretize: (v) => (v >= 0 ? 'North (0°–180°)' : 'South (180°–360°)'),
    rulePredicate: (a) => a.jupiter_sidereal_sin >= 0,
  },
  {
    key: 'jupiter_sidereal_cos',
    ruleId: 'BS-Ch.8 (cos)',
    label: 'Jupiter Sidereal Phase (cos λ)',
    source: 'Bṛhat Saṃhitā',
    claimed: 'Wet (+)',
    discretize: (v) => (v >= 0 ? 'East Arc' : 'West Arc'),
    rulePredicate: (a) => a.jupiter_sidereal_cos >= 0,
  },
  {
    key: 'saturn_mars_dry_naks',
    ruleId: 'KP-18 / NM-006',
    label: 'Saturn/Mars in Dry Nakṣatras (31 May)',
    source: 'KP / Nāradīya Mayūracitra',
    claimed: 'Dry (-)',
    discretize: (v) => (v >= 1 ? 'Active' : 'Inactive'),
    rulePredicate: (a) => a.saturn_mars_dry_naks >= 1,
  },
  {
    key: 'venus_jupiter_sep_cos',
    ruleId: 'BS-9.37 / NJ-JP8',
    label: 'Venus–Jupiter Angular Separation (cos Δλ)',
    source: 'Bṛhat Saṃhitā / NJ',
    claimed: 'Wet (+)',
    discretize: (v) => (v < -0.5 ? 'Wide (>120°)' : v > 0.5 ? 'Close (<60°)' : 'Mid'),
    rulePredicate: (a) => a.venus_jupiter_sep_cos < -0.5,
  },
  {
    key: 'gs_karttika_purnima_score',
    ruleId: 'GS-004',
    label: 'Kārttika Pūrṇimā Benefic Score',
    source: 'Gārgī Saṃhitā',
    claimed: 'Wet (+)',
    discretize: (v) => (v > 0 ? 'Benefic' : v < 0 ? 'Malefic' : 'Neutral'),
    rulePredicate: (a) => a.gs_karttika_purnima_score === 1,
  },
  {
    key: 'gs_venus_combust_phalguna',
    ruleId: 'GS-064',
    label: 'Venus Combust in Phālguna',
    source: 'Gārgī Saṃhitā',
    claimed: 'Dry (-)',
    discretize: (v) => (v === 1 ? 'Combust' : 'Visible'),
    rulePredicate: (a) => a.gs_venus_combust_phalguna === 1,
  },
  {
    key: 'gs_five_sundays_caitra',
    ruleId: 'GS-071',
    label: 'Five Sundays in Caitra Month',
    source: 'Gārgī Saṃhitā',
    claimed: 'Dry (-)',
    discretize: (v) => (v === 1 ? '5 Sundays' : '4 Sundays'),
    rulePredicate: (a) => a.gs_five_sundays_caitra === 1,
  },
  {
    key: 'gs_jyestha_pratipada_score',
    ruleId: 'GS-080',
    label: 'Jyeṣṭha Śukla Pratipadā Benefic Score',
    source: 'Gārgī Saṃhitā',
    claimed: 'Wet (+)',
    discretize: (v) => (v > 0 ? 'Benefic' : v < 0 ? 'Malefic' : 'Neutral'),
    rulePredicate: (a) => a.gs_jyestha_pratipada_score === 1,
  },
] as const;

const astroByYear = new Map<number, Record<string, number>>();
for (const r of astroRaw) {
  const rec: Record<string, number> = {};
  for (const ind of INDICATOR_META) rec[ind.key] = Number(r[ind.key]);
  astroByYear.set(Number(r.year), rec);
}

// =========================================================================
// PART A.1 — Model Classification Metrics & 3×3 Confusion Matrices
// =========================================================================

const modelClassRows: Record<string, string | number>[] = [];

// (1) From untouched 1996–2016 Holdout (all 8 models including RF, RF+Astro, Random Control)
const holdoutModels = Array.from(new Set(holdoutPredsRaw.map((r) => r.model.trim())));
for (const region of REGIONS) {
  for (const model of holdoutModels) {
    const subset = holdoutPredsRaw.filter(
      (r) => r.region.trim() === region && r.model.trim() === model,
    );
    if (subset.length === 0) continue;
    const actual = subset.map((r) => r.actual_class.trim() as RainClass);
    const predicted = subset.map((r) => r.predicted_class.trim() as RainClass);
    const metrics = computeThreeClassMetrics(actual, predicted);
    modelClassRows.push({
      region,
      eval_window: 'Holdout (1996–2016)',
      model,
      ...metrics,
    });
  }
}

// (2) From 51-year Expanding Rolling-Origin CV (1966–2016)
const ASTRO_KEYS = INDICATOR_META.map((m) => m.key);
for (const region of REGIONS) {
  const rows = rainData
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);

  const rainRows: RowXY[] = [];
  const astroRows: RowXY[] = [];
  const hybridRows: RowXY[] = [];
  const lag1Map = new Map<number, number>();

  for (let i = 3; i < rows.length; i++) {
    const r = rows[i];
    const astro = astroByYear.get(r.year)!;
    const xRain = [
      r.JAN,
      r.FEB,
      r.MAR,
      r.APR,
      r.MAY,
      rows[i - 1].JJAS,
      rows[i - 2].JJAS,
      rows[i - 3].JJAS,
    ];
    const xAstro = ASTRO_KEYS.map((k) => astro[k]);
    rainRows.push({ year: r.year, x: xRain, y: r.JJAS });
    astroRows.push({ year: r.year, x: xAstro, y: r.JJAS });
    hybridRows.push({ year: r.year, x: [...xRain, ...xAstro], y: r.JJAS });
    lag1Map.set(r.year, rows[i - 1].JJAS);
  }

  const testYears = rainRows.filter((r) => r.year >= 1966).map((r) => r.year);
  const actualClasses: RainClass[] = [];
  const predClassesByModel: Record<string, RainClass[]> = {
    Climatology: [],
    'Naïve Persistence': [],
    'Ridge ML': [],
    'Astro-Only Ridge': [],
    'Ridge + Astro Hybrid': [],
  };

  for (const yr of testYears) {
    const trRain = rainRows.filter((r) => r.year < yr);
    const teRain = [rainRows.find((r) => r.year === yr)!];
    const trAstro = astroRows.filter((r) => r.year < yr);
    const teAstro = [astroRows.find((r) => r.year === yr)!];
    const trHyb = hybridRows.filter((r) => r.year < yr);
    const teHyb = [hybridRows.find((r) => r.year === yr)!];

    // Rolling training mean used as strictly causal reference for anomaly classification
    const refMean = trRain.reduce((a, r) => a + r.y, 0) / trRain.length;
    const obsAnom = (teRain[0].y / refMean - 1) * 100;
    actualClasses.push(classifyAnomaly(obsAnom));

    const pClim = refMean;
    const pNaive = lag1Map.get(yr)!;
    const pRidge = fitPredictRidge(trRain, teRain, 10.0)[0];
    const pAstro = fitPredictRidge(trAstro, teAstro, 10.0)[0];
    const pHyb = fitPredictRidge(trHyb, teHyb, 10.0)[0];

    predClassesByModel['Climatology'].push(
      classifyAnomaly((pClim / refMean - 1) * 100),
    );
    predClassesByModel['Naïve Persistence'].push(
      classifyAnomaly((pNaive / refMean - 1) * 100),
    );
    predClassesByModel['Ridge ML'].push(
      classifyAnomaly((pRidge / refMean - 1) * 100),
    );
    predClassesByModel['Astro-Only Ridge'].push(
      classifyAnomaly((pAstro / refMean - 1) * 100),
    );
    predClassesByModel['Ridge + Astro Hybrid'].push(
      classifyAnomaly((pHyb / refMean - 1) * 100),
    );
  }

  for (const [model, preds] of Object.entries(predClassesByModel)) {
    const metrics = computeThreeClassMetrics(actualClasses, preds);
    modelClassRows.push({
      region,
      eval_window: 'Expanding CV (1966–2016)',
      model,
      ...metrics,
    });
  }
}

// =========================================================================
// PART A.2 — Traditional Rule Binary Classification Performance (1871–2016)
// =========================================================================

const ruleClassRows: Record<string, string | number>[] = [];

for (const region of REGIONS) {
  const refMean = refMeanByRegion.get(region)!;
  const rows = rainData
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);

  for (const ind of INDICATOR_META) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let tn = 0;
    const isWetClaim = ind.claimed === 'Wet (+)';

    for (const r of rows) {
      const astro = astroByYear.get(r.year)!;
      const predPos = ind.rulePredicate(astro);
      const anom = (r.JJAS / refMean - 1) * 100;
      // Positive actual outcome matches the rule's claimed rainfall direction (Above/Below normal median sign: anom > 0 for Wet, anom < 0 for Dry)
      const actualPos = isWetClaim ? anom > 0 : anom < 0;

      if (predPos && actualPos) tp++;
      else if (predPos && !actualPos) fp++;
      else if (!predPos && actualPos) fn++;
      else tn++;
    }

    const total = tp + fp + fn + tn;
    const accuracy = (tp + tn) / Math.max(1, total);
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const specificity = tn + fp > 0 ? tn / (tn + fp) : 0;
    const f1 =
      precision + recall > 0
        ? (2 * precision * recall) / (precision + recall)
        : 0;
    const balancedAcc = (recall + specificity) / 2;

    ruleClassRows.push({
      region,
      rule_id: ind.ruleId,
      indicator: ind.label,
      source: ind.source,
      claimed_direction: ind.claimed,
      target_definition: isWetClaim ? 'JJAS Anomaly > 0%' : 'JJAS Anomaly < 0%',
      tp,
      fp,
      fn,
      tn,
      accuracy: Number(accuracy.toFixed(4)),
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1_score: Number(f1.toFixed(4)),
      balanced_accuracy: Number(balancedAcc.toFixed(4)),
    });
  }
}

// =========================================================================
// PART B.1 — Pearson, Spearman, Chi-Square & Cramér's V (All 6 Regions × 3 Targets)
// =========================================================================

const associationRows: Record<string, string | number>[] = [];

const TARGETS = [
  { id: 'JJAS', label: 'Monsoon (JJAS)' },
  { id: 'MAM', label: 'Pre-Monsoon (MAM)' },
  { id: 'ANN', label: 'Annual (ANN)' },
] as const;

for (const region of REGIONS) {
  const rows = rainData
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);

  for (const target of TARGETS) {
    const refTarget =
      rows
        .filter((r) => r.year >= 1871 && r.year <= 1995)
        .reduce((a, r) => a + r[target.id], 0) /
      rows.filter((r) => r.year >= 1871 && r.year <= 1995).length;

    const yVals = rows.map((r) => r[target.id]);
    const yCats = rows.map((r) =>
      classifyAnomaly((r[target.id] / refTarget - 1) * 100),
    );

    const tempBatch: {
      row: Record<string, string | number>;
      pearsonP: number;
      spearmanP: number;
      chi2P: number;
    }[] = [];

    for (const ind of INDICATOR_META) {
      const xVals = rows.map((r) => astroByYear.get(r.year)![ind.key]);
      const xCats = xVals.map((v) => ind.discretize(v));

      const { r: pearsonR, p: pearsonP } = pearsonCorr(xVals, yVals);
      const { rho: spearmanRho, p: spearmanP } = spearmanCorr(xVals, yVals);
      const { chi2, df, p: chi2P, cramersV } = chiSquareAndCramersV(
        xCats,
        yCats,
      );

      tempBatch.push({
        pearsonP,
        spearmanP,
        chi2P,
        row: {
          region,
          target_var: target.id,
          rule_id: ind.ruleId,
          indicator_key: ind.key,
          indicator_label: ind.label,
          source: ind.source,
          n_years: rows.length,
          pearson_r: Number(pearsonR.toFixed(4)),
          pearson_p: Number(pearsonP.toFixed(4)),
          pearson_q: 1.0,
          spearman_rho: Number(spearmanRho.toFixed(4)),
          spearman_p: Number(spearmanP.toFixed(4)),
          spearman_q: 1.0,
          chi2_stat: Number(chi2.toFixed(3)),
          chi2_df: df,
          chi2_p: Number(chi2P.toFixed(4)),
          chi2_q: 1.0,
          cramers_v: Number(cramersV.toFixed(4)),
        },
      });
    }

    const qPearson = bhFdr(tempBatch.map((b) => b.pearsonP));
    const qSpearman = bhFdr(tempBatch.map((b) => b.spearmanP));
    const qChi2 = bhFdr(tempBatch.map((b) => b.chi2P));

    for (let i = 0; i < tempBatch.length; i++) {
      tempBatch[i].row.pearson_q = qPearson[i];
      tempBatch[i].row.spearman_q = qSpearman[i];
      tempBatch[i].row.chi2_q = qChi2[i];
      associationRows.push(tempBatch[i].row);
    }
  }
}

// =========================================================================
// PART B.2 — Lagged Correlations (lags -2, -1, 0, +1, +2 yrs vs JJAS)
// =========================================================================

const laggedRows: Record<string, string | number>[] = [];
const LAGS = [-2, -1, 0, 1, 2] as const;

for (const region of REGIONS) {
  const rows = rainData
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);
  const rainByYear = new Map<number, number>();
  for (const r of rows) rainByYear.set(r.year, r.JJAS);

  for (const ind of INDICATOR_META) {
    for (const lag of LAGS) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of rows) {
        const yTarget = rainByYear.get(r.year + lag);
        const astro = astroByYear.get(r.year);
        if (yTarget !== undefined && astro !== undefined) {
          xs.push(astro[ind.key]);
          ys.push(yTarget);
        }
      }
      const { r: pearsonR, p: pearsonP } = pearsonCorr(xs, ys);
      const { rho: spearmanRho, p: spearmanP } = spearmanCorr(xs, ys);

      laggedRows.push({
        region,
        rule_id: ind.ruleId,
        indicator_key: ind.key,
        indicator_label: ind.label,
        lag_years: lag,
        n_pairs: xs.length,
        pearson_r: Number(pearsonR.toFixed(4)),
        pearson_p: Number(pearsonP.toFixed(4)),
        spearman_rho: Number(spearmanRho.toFixed(4)),
        spearman_p: Number(spearmanP.toFixed(4)),
        ci_95_bound: Number((1.96 / Math.sqrt(xs.length)).toFixed(4)),
      });
    }
  }
}

// Write CSV files
fs.writeFileSync(
  path.join(ASSETS_DIR, 'classification_metrics_by_model.csv'),
  Papa.unparse(modelClassRows) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'classification_metrics_traditional_rules.csv'),
  Papa.unparse(ruleClassRows) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'statistical_associations.csv'),
  Papa.unparse(associationRows) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'lagged_correlations.csv'),
  Papa.unparse(laggedRows) + '\n',
  'utf8',
);

// Console summary for verification
console.log('=== PART A: 3-CLASS MODEL CLASSIFICATION (All India, Expanding CV 1966–2016, n=51) ===');
for (const r of modelClassRows.filter(
  (x) => x.region === 'All India' && x.eval_window === 'Expanding CV (1966–2016)',
)) {
  console.log(
    `${String(r.model).padEnd(22)} | Acc=${r.accuracy} | BalAcc=${r.balanced_accuracy} | Prec=${r.macro_precision} | Rec=${r.macro_recall} | F1=${r.macro_f1}`,
  );
}

console.log('\n=== PART B: STATISTICAL ASSOCIATIONS (All India, JJAS, 1871–2016, n=146) ===');
const allIndiaAssoc = associationRows.filter(
  (x) => x.region === 'All India' && x.target_var === 'JJAS',
);
for (const r of allIndiaAssoc) {
  console.log(
    `${String(r.rule_id).padEnd(17)} | Pearson r=${r.pearson_r} (p=${r.pearson_p}, q=${r.pearson_q}) | Spearman ρ=${r.spearman_rho} (p=${r.spearman_p}) | χ²=${r.chi2_stat} (p=${r.chi2_p}) | Cramér V=${r.cramers_v}`,
  );
}
const sigPearson = allIndiaAssoc.filter((r) => Number(r.pearson_q) < 0.05).length;
const sigSpearman = allIndiaAssoc.filter((r) => Number(r.spearman_q) < 0.05).length;
const sigChi2 = allIndiaAssoc.filter((r) => Number(r.chi2_q) < 0.05).length;
console.log(
  `\nAll-India JJAS BH-FDR significant (q < 0.05): Pearson=${sigPearson}/16, Spearman=${sigSpearman}/16, Chi-square=${sigChi2}/16`,
);
