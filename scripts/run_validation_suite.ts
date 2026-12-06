/**
 * Traditional Time-Series Validation Suite for Astronomical Monsoon Formulas
 *
 * Implements all 5 classical time-series validation & diagnostic methods:
 *  1. Time Series Cross-Validation (Rolling Origin):
 *       - Expanding Window (train 1874..t-1 -> test t, for t = 1966..2016, n = 51)
 *       - Sliding (Rolling) Window (fixed W=50 yrs: train t-50..t-1 -> test t, n = 51)
 *  2. Out-of-Sample Holdout (80/20 Chronological Split):
 *       - Train 1874..1987 (114 yrs, 80%), Holdout 1988..2016 (29 yrs, 20%)
 *  3. Circular Block Bootstrapping (5,000 replications, block length L = 5 yrs):
 *       - Preserves interannual persistence / decadal autocorrelation
 *       - Applied to (a) model MAE skill differences and (b) all 16 astronomical rules
 *  4. Backtesting with Benchmark Models:
 *       - MAE, RMSE, MAPE (%), and Skill Score vs. Naïve Forecast (y_{t-1}) & Climatology
 *  5. Residual Diagnostics (Ljung-Box Q test at lags h=5 and h=10, plus ACF lags 1..10)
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

// ---------------- Math Utilities ----------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randn(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Log-Gamma via Lanczos approximation (accuracy ~1e-13). */
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return (
      Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z)
    );
  }
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (zm + i);
  const t = zm + g + 0.5;
  return (
    0.5 * Math.log(2 * Math.PI) +
    (zm + 0.5) * Math.log(t) -
    t +
    Math.log(x)
  );
}

/** Regularized upper incomplete gamma Q(a, x) = upper-tail chi-square survival function. */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1.0;
  if (x < a + 1) {
    // Series representation for P(a, x), return 1 - P
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-13) break;
    }
    const p = sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
    return Math.max(0, Math.min(1, 1 - p));
  }
  // Lentz continued fraction for Q(a, x)
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-13) break;
  }
  const q = Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
  return Math.max(0, Math.min(1, q));
}

/** Upper-tail Chi-Square p-value P(chi^2_df >= stat). */
function chiSquarePValue(stat: number, df: number): number {
  if (stat <= 0 || df <= 0) return 1.0;
  return gammaQ(df / 2, stat / 2);
}

/** Compute sample ACF at lags 1..maxLag and exact Ljung-Box Q statistics. */
function ljungBoxDiagnostics(residuals: number[], maxLag = 10) {
  const n = residuals.length;
  const mean = residuals.reduce((a, b) => a + b, 0) / n;
  const centered = residuals.map((e) => e - mean);
  const denom = centered.reduce((a, b) => a + b * b, 0);
  const std = Math.sqrt(denom / Math.max(1, n - 1));

  const acf: number[] = [];
  for (let k = 1; k <= maxLag; k++) {
    let num = 0;
    for (let t = k; t < n; t++) num += centered[t] * centered[t - k];
    acf.push(denom > 1e-12 ? num / denom : 0);
  }

  const qAt = (h: number) => {
    const effH = Math.min(h, acf.length);
    let sum = 0;
    for (let k = 1; k <= effH; k++) {
      sum += (acf[k - 1] * acf[k - 1]) / (n - k);
    }
    const q = n * (n + 2) * sum;
    return { q, p: chiSquarePValue(q, effH) };
  };

  const lb5 = qAt(5);
  const lb10 = qAt(10);

  return {
    bias_mm: Number(mean.toFixed(3)),
    resid_std_mm: Number(std.toFixed(3)),
    lag1_acf: Number((acf[0] ?? 0).toFixed(4)),
    acf: acf.map((v) => Number(v.toFixed(4))),
    lb_q5: Number(lb5.q.toFixed(3)),
    lb_p5: Number(lb5.p.toFixed(4)),
    lb_q10: Number(lb10.q.toFixed(3)),
    lb_p10: Number(lb10.p.toFixed(4)),
    white_noise_verdict:
      lb5.p >= 0.05 && lb10.p >= 0.05
        ? 'White noise (p >= 0.05)'
        : 'Autocorrelation detected (p < 0.05)',
  };
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(M[row][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivot = row;
      }
    }
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / diag;
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  const w = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) sum -= M[i][j] * w[j];
    w[i] = Math.abs(M[i][i]) < 1e-12 ? 0 : sum / M[i][i];
  }
  return w;
}

interface RowXY {
  year: number;
  x: number[];
  y: number;
}

function fitPredictRidge(
  train: RowXY[],
  test: RowXY[],
  alpha = 10.0,
): number[] {
  const n = train.length;
  const d = train[0].x.length;
  const means = new Array<number>(d).fill(0);
  let yMean = 0;
  for (const r of train) {
    yMean += r.y;
    for (let j = 0; j < d; j++) means[j] += r.x[j];
  }
  yMean /= n;
  for (let j = 0; j < d; j++) means[j] /= n;

  const stds = new Array<number>(d).fill(0);
  for (const r of train) {
    for (let j = 0; j < d; j++) {
      const diff = r.x[j] - means[j];
      stds[j] += diff * diff;
    }
  }
  for (let j = 0; j < d; j++) {
    const s = Math.sqrt(stds[j] / n);
    stds[j] = s === 0 ? 1 : s;
  }

  const XtX: number[][] = Array.from({ length: d }, () =>
    new Array<number>(d).fill(0),
  );
  const Xty = new Array<number>(d).fill(0);
  for (const r of train) {
    const xs = r.x.map((v, j) => (v - means[j]) / stds[j]);
    const yc = r.y - yMean;
    for (let i = 0; i < d; i++) {
      Xty[i] += xs[i] * yc;
      for (let j = 0; j < d; j++) XtX[i][j] += xs[i] * xs[j];
    }
  }
  for (let i = 0; i < d; i++) XtX[i][i] += alpha;

  const coef = solveLinearSystem(XtX, Xty);
  return test.map((r) => {
    let pred = yMean;
    for (let j = 0; j < d; j++) {
      pred += coef[j] * ((r.x[j] - means[j]) / stds[j]);
    }
    return pred;
  });
}

interface TreeNode {
  leafValue?: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function buildCartTree(
  rows: RowXY[],
  depth: number,
  maxDepth: number,
  minSamplesLeaf: number,
): TreeNode {
  const meanY = rows.reduce((acc, r) => acc + r.y, 0) / rows.length;
  if (depth >= maxDepth || rows.length < minSamplesLeaf * 2) {
    return { leafValue: meanY };
  }
  const d = rows[0].x.length;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestSse = Infinity;
  for (let f = 0; f < d; f++) {
    const sorted = [...rows].sort((a, b) => a.x[f] - b.x[f]);
    const totalSum = sorted.reduce((acc, r) => acc + r.y, 0);
    const totalSq = sorted.reduce((acc, r) => acc + r.y * r.y, 0);
    let leftSum = 0;
    let leftSq = 0;
    for (let i = 0; i < sorted.length - 1; i++) {
      const y = sorted[i].y;
      leftSum += y;
      leftSq += y * y;
      const lc = i + 1;
      const rc = sorted.length - lc;
      if (lc < minSamplesLeaf || rc < minSamplesLeaf) continue;
      if (sorted[i].x[f] === sorted[i + 1].x[f]) continue;
      const rs = totalSum - leftSum;
      const rsq = totalSq - leftSq;
      const sse = leftSq - (leftSum * leftSum) / lc + (rsq - (rs * rs) / rc);
      if (sse < bestSse) {
        bestSse = sse;
        bestFeature = f;
        bestThreshold = 0.5 * (sorted[i].x[f] + sorted[i + 1].x[f]);
      }
    }
  }
  if (bestFeature === -1) return { leafValue: meanY };
  return {
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: buildCartTree(
      rows.filter((r) => r.x[bestFeature] <= bestThreshold),
      depth + 1,
      maxDepth,
      minSamplesLeaf,
    ),
    right: buildCartTree(
      rows.filter((r) => r.x[bestFeature] > bestThreshold),
      depth + 1,
      maxDepth,
      minSamplesLeaf,
    ),
  };
}

function predictTree(node: TreeNode, x: number[]): number {
  if (node.leafValue !== undefined) return node.leafValue;
  return x[node.featureIdx!] <= node.threshold!
    ? predictTree(node.left!, x)
    : predictTree(node.right!, x);
}

function fitPredictRF(
  train: RowXY[],
  test: RowXY[],
  nEstimators = 60,
  maxDepth = 4,
  minSamplesLeaf = 6,
  seed = 42,
): number[] {
  const rng = mulberry32(seed);
  const n = train.length;
  const preds = new Array<number>(test.length).fill(0);
  for (let t = 0; t < nEstimators; t++) {
    const sample: RowXY[] = new Array(n);
    for (let i = 0; i < n; i++) sample[i] = train[Math.floor(rng() * n)];
    const tree = buildCartTree(sample, 0, maxDepth, minSamplesLeaf);
    for (let j = 0; j < test.length; j++) preds[j] += predictTree(tree, test[j].x);
  }
  return preds.map((s) => s / nEstimators);
}

function computeForecastMetrics(yTrue: number[], yPred: number[]) {
  const n = yTrue.length;
  let absSum = 0;
  let sqSum = 0;
  let apeSum = 0;
  for (let i = 0; i < n; i++) {
    const err = Math.abs(yTrue[i] - yPred[i]);
    absSum += err;
    sqSum += err * err;
    apeSum += yTrue[i] > 1e-6 ? (err / yTrue[i]) * 100 : 0;
  }
  return {
    mae_mm: Number((absSum / n).toFixed(3)),
    rmse_mm: Number(Math.sqrt(sqSum / n).toFixed(3)),
    mape_pct: Number((apeSum / n).toFixed(2)),
  };
}

function quantileSorted(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo]);
}

/**
 * Circular Block Bootstrap (5,000 replications, block length L) for paired
 * absolute-error difference d_t = |e_model,t| - |e_ref,t|.
 * Negative d_t means model beats reference.
 */
function blockBootstrapErrorDiff(
  absErrModel: number[],
  absErrRef: number[],
  blockLen = 5,
  nBoot = 5000,
  seed = 777,
) {
  const n = absErrModel.length;
  const diffs = absErrModel.map((e, i) => e - absErrRef[i]);
  const obsMean = diffs.reduce((a, b) => a + b, 0) / n;
  const rng = mulberry32(seed);
  const nBlocks = Math.ceil(n / blockLen);
  const bootMeans: number[] = new Array(nBoot);
  let countLeZero = 0;

  for (let b = 0; b < nBoot; b++) {
    let sum = 0;
    let count = 0;
    for (let k = 0; k < nBlocks && count < n; k++) {
      const start = Math.floor(rng() * n);
      for (let j = 0; j < blockLen && count < n; j++) {
        sum += diffs[(start + j) % n];
        count++;
      }
    }
    const m = sum / n;
    bootMeans[b] = m;
    if (m <= 0) countLeZero++;
  }

  bootMeans.sort((a, b) => a - b);
  return {
    delta_mae_mm: Number(obsMean.toFixed(3)),
    ci_low_mm: Number(quantileSorted(bootMeans, 0.025).toFixed(3)),
    ci_high_mm: Number(quantileSorted(bootMeans, 0.975).toFixed(3)),
    prob_beats_ref_pct: Number(((countLeZero / nBoot) * 100).toFixed(1)),
  };
}

// ---------------- Load Rainfall & Pre-31-May Astronomical Features ----------------

const rainRaw = Papa.parse<Record<string, string>>(
  fs.readFileSync(path.join(ASSETS_DIR, 'rainfall_clean_mm_6b4ab5ac.csv'), 'utf8'),
  { header: true, skipEmptyLines: 'greedy' },
).data.filter((r) => r.region && r.year);

const astroRaw = Papa.parse<Record<string, string>>(
  fs.readFileSync(path.join(ASSETS_DIR, 'astro_features_1871_2016.csv'), 'utf8'),
  { header: true, skipEmptyLines: 'greedy' },
).data.filter((r) => r.year);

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
  'gs_venus_combust_phalguna',
  'gs_five_sundays_caitra',
  'gs_jyestha_pratipada_score',
] as const;

const astroByYear = new Map<number, Record<string, number>>();
for (const r of astroRaw) {
  const rec: Record<string, number> = {};
  for (const col of ASTRO_COLS) rec[col] = Number(r[col]);
  astroByYear.set(Number(r.year), rec);
}

// Generate deterministic 16-dim matched Gaussian random features per year (10 seeds averaged)
const RANDOM_SEEDS = 10;
const randomNoiseBySeed: Map<number, number[]>[] = [];
for (let s = 0; s < RANDOM_SEEDS; s++) {
  const rng = mulberry32(5000 + s * 131);
  const map = new Map<number, number[]>();
  for (let y = 1871; y <= 2016; y++) {
    const vec: number[] = [];
    for (let k = 0; k < ASTRO_COLS.length; k++) vec.push(randn(rng));
    map.set(y, vec);
  }
  randomNoiseBySeed.push(map);
}

interface RainRow {
  region: string;
  year: number;
  JAN: number;
  FEB: number;
  MAR: number;
  APR: number;
  MAY: number;
  JJAS: number;
}

const rainData: RainRow[] = rainRaw.map((r) => ({
  region: r.region.trim(),
  year: Number(r.year),
  JAN: Number(r.JAN),
  FEB: Number(r.FEB),
  MAR: Number(r.MAR),
  APR: Number(r.APR),
  MAY: Number(r.MAY),
  JJAS: Number(r.JJAS),
}));

// ---------------- 1 & 2. Rolling-Origin CV (Expanding + Sliding) & 80/20 Holdout ----------------

const rollingCvSummary: Record<string, string | number>[] = [];
const holdout8020Summary: Record<string, string | number>[] = [];
const residualsAcfOut: Record<string, string | number>[] = [];

const ROLLING_START_YEAR = 1966; // 1966..2016 = 51 one-step-ahead out-of-sample years
const SLIDING_WIDTH = 50;
const HOLDOUT_8020_START = 1988; // 1874..1987 = 114 yrs (79.7%), 1988..2016 = 29 yrs (20.3%)

const MODEL_NAMES = [
  'Climatology',
  'Naïve Persistence',
  'Ridge ML',
  'Astro-Only Ridge',
  'Ridge + Astro Hybrid',
  'RF + Astro Hybrid',
  'Ridge + Random Control',
] as const;

for (const region of REGIONS) {
  const rows = rainData
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);

  const rainRows: RowXY[] = [];
  const astroRows: RowXY[] = [];
  const hybridRows: RowXY[] = [];
  const lag1ByYear = new Map<number, number>();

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
    const xAstro = ASTRO_COLS.map((c) => astro[c]);
    rainRows.push({ year: r.year, x: xRain, y: r.JJAS });
    astroRows.push({ year: r.year, x: xAstro, y: r.JJAS });
    hybridRows.push({ year: r.year, x: [...xRain, ...xAstro], y: r.JJAS });
    lag1ByYear.set(r.year, rows[i - 1].JJAS);
  }

  // Helper to evaluate a CV scheme ('Expanding Window' or 'Sliding Window (50 yr)')
  for (const scheme of ['Expanding Window', 'Sliding Window (50 yr)'] as const) {
    const testYears = rainRows
      .filter((r) => r.year >= ROLLING_START_YEAR)
      .map((r) => r.year);
    const yTrue = testYears.map(
      (yr) => rainRows.find((r) => r.year === yr)!.y,
    );

    const predsByModel: Record<string, number[]> = {
      Climatology: [],
      'Naïve Persistence': [],
      'Ridge ML': [],
      'Astro-Only Ridge': [],
      'Ridge + Astro Hybrid': [],
      'RF + Astro Hybrid': [],
      'Ridge + Random Control': [],
    };

    for (let idx = 0; idx < testYears.length; idx++) {
      const targetYear = testYears[idx];
      const minTrainYear =
        scheme === 'Expanding Window' ? 1874 : targetYear - SLIDING_WIDTH;

      const trRain = rainRows.filter(
        (r) => r.year >= minTrainYear && r.year < targetYear,
      );
      const teRain = [rainRows.find((r) => r.year === targetYear)!];

      const trAstro = astroRows.filter(
        (r) => r.year >= minTrainYear && r.year < targetYear,
      );
      const teAstro = [astroRows.find((r) => r.year === targetYear)!];

      const trHyb = hybridRows.filter(
        (r) => r.year >= minTrainYear && r.year < targetYear,
      );
      const teHyb = [hybridRows.find((r) => r.year === targetYear)!];

      // 1. Climatology (mean of training window)
      const climMean =
        trRain.reduce((acc, r) => acc + r.y, 0) / trRain.length;
      predsByModel['Climatology'].push(climMean);

      // 2. Naïve Persistence (y_{t-1})
      predsByModel['Naïve Persistence'].push(lag1ByYear.get(targetYear)!);

      // 3. Ridge ML
      predsByModel['Ridge ML'].push(fitPredictRidge(trRain, teRain, 10.0)[0]);

      // 4. Astro-Only Ridge
      predsByModel['Astro-Only Ridge'].push(
        fitPredictRidge(trAstro, teAstro, 10.0)[0],
      );

      // 5. Ridge + Astro Hybrid
      predsByModel['Ridge + Astro Hybrid'].push(
        fitPredictRidge(trHyb, teHyb, 10.0)[0],
      );

      // 6. RF + Astro Hybrid (60 bagged trees per rolling origin step for reproducible speed)
      predsByModel['RF + Astro Hybrid'].push(
        fitPredictRF(trHyb, teHyb, 60, 4, 6, 42 + idx)[0],
      );

      // 7. Ridge + Random Control (average prediction across 10 seeds? No, evaluate mean error across 10 seeds cleanly)
      // Store seed-0 prediction for residuals, and compute 10-seed average metrics below
      const trCtrl0 = trRain.map((r) => ({
        year: r.year,
        x: [...r.x, ...randomNoiseBySeed[0].get(r.year)!],
        y: r.y,
      }));
      const teCtrl0 = teRain.map((r) => ({
        year: r.year,
        x: [...r.x, ...randomNoiseBySeed[0].get(r.year)!],
        y: r.y,
      }));
      predsByModel['Ridge + Random Control'].push(
        fitPredictRidge(trCtrl0, teCtrl0, 10.0)[0],
      );
    }

    const climMetrics = computeForecastMetrics(
      yTrue,
      predsByModel['Climatology'],
    );
    const naiveMetrics = computeForecastMetrics(
      yTrue,
      predsByModel['Naïve Persistence'],
    );
    const climAbsErr = yTrue.map((y, i) =>
      Math.abs(y - predsByModel['Climatology'][i]),
    );

    for (const model of MODEL_NAMES) {
      let yPred = predsByModel[model];
      let m = computeForecastMetrics(yTrue, yPred);

      // For Ridge + Random Control, average MAE/RMSE/MAPE across all 10 deterministic noise seeds
      if (model === 'Ridge + Random Control') {
        let sumMae = 0;
        let sumRmse = 0;
        let sumMape = 0;
        for (let s = 0; s < RANDOM_SEEDS; s++) {
          const seedPreds: number[] = [];
          for (const targetYear of testYears) {
            const minTrainYear =
              scheme === 'Expanding Window' ? 1874 : targetYear - SLIDING_WIDTH;
            const trC = rainRows
              .filter((r) => r.year >= minTrainYear && r.year < targetYear)
              .map((r) => ({
                year: r.year,
                x: [...r.x, ...randomNoiseBySeed[s].get(r.year)!],
                y: r.y,
              }));
            const teRow = rainRows.find((r) => r.year === targetYear)!;
            const teC = [
              {
                year: teRow.year,
                x: [...teRow.x, ...randomNoiseBySeed[s].get(teRow.year)!],
                y: teRow.y,
              },
            ];
            seedPreds.push(fitPredictRidge(trC, teC, 10.0)[0]);
          }
          const sm = computeForecastMetrics(yTrue, seedPreds);
          sumMae += sm.mae_mm;
          sumRmse += sm.rmse_mm;
          sumMape += sm.mape_pct;
          if (s === 0) yPred = seedPreds;
        }
        m = {
          mae_mm: Number((sumMae / RANDOM_SEEDS).toFixed(3)),
          rmse_mm: Number((sumRmse / RANDOM_SEEDS).toFixed(3)),
          mape_pct: Number((sumMape / RANDOM_SEEDS).toFixed(2)),
        };
      }

      const skillNaive = Number(
        ((1 - m.rmse_mm / naiveMetrics.rmse_mm) * 100).toFixed(2),
      );
      const skillClim = Number(
        ((1 - m.rmse_mm / climMetrics.rmse_mm) * 100).toFixed(2),
      );

      const residuals = yTrue.map((y, i) => y - yPred[i]);
      const lb = ljungBoxDiagnostics(residuals, 10);

      const modelAbsErr = residuals.map((e) => Math.abs(e));
      const boot =
        model === 'Climatology'
          ? {
              delta_mae_mm: 0,
              ci_low_mm: 0,
              ci_high_mm: 0,
              prob_beats_ref_pct: 50,
            }
          : blockBootstrapErrorDiff(modelAbsErr, climAbsErr, 5, 5000, 900);

      rollingCvSummary.push({
        region,
        scheme,
        model,
        n_test_years: testYears.length,
        test_window: `${ROLLING_START_YEAR}–2016`,
        mae_mm: m.mae_mm,
        rmse_mm: m.rmse_mm,
        mape_pct: m.mape_pct,
        skill_vs_naive_pct: skillNaive,
        skill_vs_clim_pct: skillClim,
        beats_naive: m.rmse_mm < naiveMetrics.rmse_mm ? 'Yes' : 'No',
        beats_clim: m.rmse_mm < climMetrics.rmse_mm ? 'Yes' : 'No',
        boot_delta_mae_vs_clim_mm: boot.delta_mae_mm,
        boot_ci_low_mm: boot.ci_low_mm,
        boot_ci_high_mm: boot.ci_high_mm,
        boot_prob_beats_clim_pct: boot.prob_beats_ref_pct,
        resid_bias_mm: lb.bias_mm,
        resid_std_mm: lb.resid_std_mm,
        lag1_acf: lb.lag1_acf,
        lb_q5: lb.lb_q5,
        lb_p5: lb.lb_p5,
        lb_q10: lb.lb_q10,
        lb_p10: lb.lb_p10,
        white_noise_verdict: lb.white_noise_verdict,
      });

      if (scheme === 'Expanding Window') {
        for (let lag = 1; lag <= 10; lag++) {
          residualsAcfOut.push({
            region,
            model,
            lag,
            acf: lb.acf[lag - 1],
            ci_bound: Number((1.96 / Math.sqrt(testYears.length)).toFixed(4)),
            lb_q5: lb.lb_q5,
            lb_p5: lb.lb_p5,
            lb_q10: lb.lb_q10,
            lb_p10: lb.lb_p10,
          });
        }
      }
    }
  }

  // ---- 2. Out-of-Sample Holdout (Exact 80/20 Chronological Split: 1874–1987 train, 1988–2016 test) ----
  const trRain80 = rainRows.filter((r) => r.year < HOLDOUT_8020_START);
  const teRain20 = rainRows.filter((r) => r.year >= HOLDOUT_8020_START);
  const trAstro80 = astroRows.filter((r) => r.year < HOLDOUT_8020_START);
  const teAstro20 = astroRows.filter((r) => r.year >= HOLDOUT_8020_START);
  const trHyb80 = hybridRows.filter((r) => r.year < HOLDOUT_8020_START);
  const teHyb20 = hybridRows.filter((r) => r.year >= HOLDOUT_8020_START);
  const yTrue20 = teRain20.map((r) => r.y);
  const climMean80 =
    trRain80.reduce((acc, r) => acc + r.y, 0) / trRain80.length;

  const preds8020: Record<string, number[]> = {
    Climatology: yTrue20.map(() => climMean80),
    'Naïve Persistence': teRain20.map((r) => lag1ByYear.get(r.year)!),
    'Ridge ML': fitPredictRidge(trRain80, teRain20, 10.0),
    'Astro-Only Ridge': fitPredictRidge(trAstro80, teAstro20, 10.0),
    'Ridge + Astro Hybrid': fitPredictRidge(trHyb80, teHyb20, 10.0),
    'RF + Astro Hybrid': fitPredictRF(trHyb80, teHyb20, 180, 4, 6, 42),
    'Ridge + Random Control': fitPredictRidge(
      trRain80.map((r) => ({
        year: r.year,
        x: [...r.x, ...randomNoiseBySeed[0].get(r.year)!],
        y: r.y,
      })),
      teRain20.map((r) => ({
        year: r.year,
        x: [...r.x, ...randomNoiseBySeed[0].get(r.year)!],
        y: r.y,
      })),
      10.0,
    ),
  };

  const climM20 = computeForecastMetrics(yTrue20, preds8020['Climatology']);
  const naiveM20 = computeForecastMetrics(
    yTrue20,
    preds8020['Naïve Persistence'],
  );

  for (const model of MODEL_NAMES) {
    let m = computeForecastMetrics(yTrue20, preds8020[model]);
    if (model === 'Ridge + Random Control') {
      let sMae = 0;
      let sRmse = 0;
      let sMape = 0;
      for (let s = 0; s < RANDOM_SEEDS; s++) {
        const p = fitPredictRidge(
          trRain80.map((r) => ({
            year: r.year,
            x: [...r.x, ...randomNoiseBySeed[s].get(r.year)!],
            y: r.y,
          })),
          teRain20.map((r) => ({
            year: r.year,
            x: [...r.x, ...randomNoiseBySeed[s].get(r.year)!],
            y: r.y,
          })),
          10.0,
        );
        const sm = computeForecastMetrics(yTrue20, p);
        sMae += sm.mae_mm;
        sRmse += sm.rmse_mm;
        sMape += sm.mape_pct;
      }
      m = {
        mae_mm: Number((sMae / RANDOM_SEEDS).toFixed(3)),
        rmse_mm: Number((sRmse / RANDOM_SEEDS).toFixed(3)),
        mape_pct: Number((sMape / RANDOM_SEEDS).toFixed(2)),
      };
    }

    const res20 = yTrue20.map((y, i) => y - preds8020[model][i]);
    const lb20 = ljungBoxDiagnostics(res20, 10);

    holdout8020Summary.push({
      region,
      model,
      train_window: '1874–1987 (80%)',
      test_window: '1988–2016 (20%)',
      n_train: trRain80.length,
      n_test: teRain20.length,
      mae_mm: m.mae_mm,
      rmse_mm: m.rmse_mm,
      mape_pct: m.mape_pct,
      skill_vs_naive_pct: Number(
        ((1 - m.rmse_mm / naiveM20.rmse_mm) * 100).toFixed(2),
      ),
      skill_vs_clim_pct: Number(
        ((1 - m.rmse_mm / climM20.rmse_mm) * 100).toFixed(2),
      ),
      beats_naive: m.rmse_mm < naiveM20.rmse_mm ? 'Yes' : 'No',
      beats_clim: m.rmse_mm < climM20.rmse_mm ? 'Yes' : 'No',
      lb_q5: lb20.lb_q5,
      lb_p5: lb20.lb_p5,
      white_noise_verdict: lb20.white_noise_verdict,
    });
  }
}

// ---------------- 3. Circular Block Bootstrap (5,000 reps, L=5 yrs) on All 16 Rules ----------------

const allIndiaRain = rainData
  .filter((r) => r.region === 'All India')
  .sort((a, b) => a.year - b.year);
const allIndiaRef =
  allIndiaRain
    .filter((r) => r.year >= 1871 && r.year <= 1995)
    .reduce((a, r) => a + r.JJAS, 0) /
  allIndiaRain.filter((r) => r.year >= 1871 && r.year <= 1995).length;

const allIndiaSeries = allIndiaRain.map((r) => ({
  year: r.year,
  anomPct: (r.JJAS / allIndiaRef - 1) * 100,
  astro: astroByYear.get(r.year)!,
}));

const ruleAuditRaw = Papa.parse<Record<string, string>>(
  fs.readFileSync(path.join(ASSETS_DIR, 'astro_rule_audit.csv'), 'utf8'),
  { header: true, skipEmptyLines: 'greedy' },
).data.filter((r) => r.rule_id);

const RULE_PREDICATES: Record<string, (a: Record<string, number>) => boolean> = {
  'KP-08 / KP-09': (a) => a.caitra_benefic_score === 1,
  'KP-09 (Dry)': (a) => a.caitra_benefic_score === -1,
  'KP-07': (a) => a.phalguna_rohini_yoga === 1,
  'KP-11': (a) => a.mesa_time_score === 1,
  'NJ-023 (Samudra)': (a) => a.samudra_cakra_score >= 0.5,
  'NJ-023 (Parvata)': (a) => a.samudra_cakra_score === -1,
  'NJ-003 / NJ-005': (a) => a.saptanadi_water_balance > 0,
  'KP-18 / NJ-022': (a) => a.mars_ahead_of_sun === 1,
  'KP-18 / NM-006': (a) => a.saturn_mars_dry_naks >= 1,
  'NM-12.14': (a) => a.makara_weekday_benefic === 1,
  'BS-Ch.8': (a) => a.jupiter_sidereal_sin >= 0,
  'BS-9.37 / NJ-JP8': (a) => a.venus_jupiter_sep_cos < -0.5,
  'GS-004': (a) => a.gs_karttika_purnima_score === 1,
  'GS-064': (a) => a.gs_venus_combust_phalguna === 1,
  'GS-071': (a) => a.gs_five_sundays_caitra === 1,
  'GS-080': (a) => a.gs_jyestha_pratipada_score === 1,
};

const BLOCK_LEN = 5;
const N_BOOT = 5000;
const nYears = allIndiaSeries.length;
const nBlocksFull = Math.ceil(nYears / BLOCK_LEN);

const blockBootstrapRules = ruleAuditRaw.map((row, idx) => {
  const pred = RULE_PREDICATES[row.rule_id.trim()];
  const flags = allIndiaSeries.map((r) => (pred ? pred(r.astro) : false));
  const anoms = allIndiaSeries.map((r) => r.anomPct);
  const obsDiff = Number(row.diff_pct);

  // 1) Circular Block Bootstrap (paired blocks of (anom, flag)) for 95% CI preserving temporal dependence
  const rngCI = mulberry32(8100 + idx * 41);
  const ciDiffs: number[] = [];
  for (let b = 0; b < N_BOOT; b++) {
    let sA = 0;
    let cA = 0;
    let sI = 0;
    let cI = 0;
    let count = 0;
    for (let k = 0; k < nBlocksFull && count < nYears; k++) {
      const start = Math.floor(rngCI() * nYears);
      for (let j = 0; j < BLOCK_LEN && count < nYears; j++) {
        const pos = (start + j) % nYears;
        if (flags[pos]) {
          sA += anoms[pos];
          cA++;
        } else {
          sI += anoms[pos];
          cI++;
        }
        count++;
      }
    }
    if (cA > 0 && cI > 0) ciDiffs.push(sA / cA - sI / cI);
  }
  ciDiffs.sort((a, b) => a - b);
  const ciLow = ciDiffs.length > 0 ? quantileSorted(ciDiffs, 0.025) : 0;
  const ciHigh = ciDiffs.length > 0 ? quantileSorted(ciDiffs, 0.975) : 0;

  // 2) Circular Block-Resampled Null Test (resample rainfall blocks independently of flags -> exact block-preserving null p-value)
  const rngNull = mulberry32(9200 + idx * 53);
  let extreme = 0;
  for (let b = 0; b < N_BOOT; b++) {
    let sA = 0;
    let cA = 0;
    let sI = 0;
    let cI = 0;
    let count = 0;
    for (let k = 0; k < nBlocksFull && count < nYears; k++) {
      const start = Math.floor(rngNull() * nYears);
      for (let j = 0; j < BLOCK_LEN && count < nYears; j++) {
        const rainPos = (start + j) % nYears;
        if (flags[count]) {
          sA += anoms[rainPos];
          cA++;
        } else {
          sI += anoms[rainPos];
          cI++;
        }
        count++;
      }
    }
    const nullDiff = cA > 0 && cI > 0 ? sA / cA - sI / cI : 0;
    if (Math.abs(nullDiff) >= Math.abs(obsDiff) - 1e-12) extreme++;
  }
  const bootP = (extreme + 1) / (N_BOOT + 1);

  return {
    rule_id: row.rule_id.trim(),
    source_texts: row.source_texts.trim(),
    verse_ref: row.verse_ref.trim(),
    condition: row.condition.trim(),
    claimed_direction: row.claimed_direction.trim(),
    obs_diff_pct: obsDiff,
    block_len_yrs: BLOCK_LEN,
    n_replications: N_BOOT,
    boot_ci_low_pct: Number(ciLow.toFixed(2)),
    boot_ci_high_pct: Number(ciHigh.toFixed(2)),
    ci_includes_zero: ciLow <= 0 && ciHigh >= 0 ? 'Yes' : 'No',
    perm_p_value: Number(row.p_value),
    block_boot_p_value: Number(bootP.toFixed(4)),
    block_boot_fdr_q: 1.0,
  };
});

// Benjamini-Hochberg FDR on block-bootstrap p-values
const mRules = blockBootstrapRules.length;
const ord = blockBootstrapRules
  .map((r, i) => ({ i, p: r.block_boot_p_value }))
  .sort((a, b) => a.p - b.p);
let minQ = 1.0;
for (let rank = mRules; rank >= 1; rank--) {
  const idx = ord[rank - 1].i;
  const q = Math.min(minQ, (ord[rank - 1].p * mRules) / rank);
  minQ = q;
  blockBootstrapRules[idx].block_boot_fdr_q = Number(Math.min(1, q).toFixed(4));
}

// Write CSV outputs
fs.writeFileSync(
  path.join(ASSETS_DIR, 'validation_rolling_cv.csv'),
  Papa.unparse(rollingCvSummary) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'validation_holdout_80_20.csv'),
  Papa.unparse(holdout8020Summary) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'validation_residuals_acf.csv'),
  Papa.unparse(residualsAcfOut) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'validation_block_bootstrap_rules.csv'),
  Papa.unparse(blockBootstrapRules) + '\n',
  'utf8',
);

console.log('=== 1. EXPANDING WINDOW ROLLING-ORIGIN CV (1966–2016, All India) ===');
for (const r of rollingCvSummary.filter(
  (x) => x.region === 'All India' && x.scheme === 'Expanding Window',
)) {
  console.log(
    `${String(r.model).padEnd(23)} | MAE=${r.mae_mm} | RMSE=${r.rmse_mm} | MAPE=${r.mape_pct}% | SS_naive=${r.skill_vs_naive_pct}% | LB Q(5)=${r.lb_q5} (p=${r.lb_p5}) | Boot ΔMAE vs Clim=${r.boot_delta_mae_vs_clim_mm} [${r.boot_ci_low_mm}, ${r.boot_ci_high_mm}]`,
  );
}

console.log('\n=== 2. 80/20 CHRONOLOGICAL HOLDOUT (1988–2016, All India) ===');
for (const r of holdout8020Summary.filter((x) => x.region === 'All India')) {
  console.log(
    `${String(r.model).padEnd(23)} | MAE=${r.mae_mm} | RMSE=${r.rmse_mm} | MAPE=${r.mape_pct}% | SS_naive=${r.skill_vs_naive_pct}% | Beats Clim=${r.beats_clim} | LB p(5)=${r.lb_p5}`,
  );
}

console.log('\n=== 3. BLOCK BOOTSTRAP (5,000 reps, L=5 yrs) ON 16 RULES ===');
for (const r of blockBootstrapRules) {
  console.log(
    `${r.rule_id.padEnd(18)} | diff=${r.obs_diff_pct >= 0 ? '+' : ''}${r.obs_diff_pct}% | 95% CI=[${r.boot_ci_low_pct}%, ${r.boot_ci_high_pct}%] | block-p=${r.block_boot_p_value} | block-q=${r.block_boot_fdr_q}`,
  );
}
