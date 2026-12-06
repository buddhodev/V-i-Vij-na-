import type {
  HoldoutPrediction,
  RainfallRecord,
  RegionModelScore,
  TraditionalRule,
} from './loaders';
import {
  REGIONS,
  type ModelName,
  type RainfallClass,
  type RegionName,
} from './translations';

export const FEATURES = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'jj_lag1',
  'jj_lag2',
  'jj_lag3',
] as const;

export const BHS_ASTRO_FEATURES = [
  'bhs_lord',
  'jup_sin',
  'jup_cos',
  'ven_sin',
  'ven_cos',
  'garbha_ond',
  'megha_cyc',
] as const;

export const HYBRID_FEATURES = [...FEATURES, ...BHS_ASTRO_FEATURES] as const;

export type FeatureName = (typeof FEATURES)[number];
export type HybridFeatureName = (typeof HYBRID_FEATURES)[number];

export interface FeatureRow {
  year: number;
  x: number[];
  y: number;
}

export interface YearLordInfo {
  planet: 'Sun' | 'Moon' | 'Mars' | 'Mercury' | 'Jupiter' | 'Venus' | 'Saturn';
  bhsClaim: string;
  polarity: -1 | 0 | 1;
}

const YEAR_LORD_BY_REM: Record<number, YearLordInfo> = {
  1: {
    planet: 'Sun',
    bhsClaim: 'Moderate/scanty rain, mediocre crops',
    polarity: 0,
  },
  2: {
    planet: 'Moon',
    bhsClaim: 'Abundant rain, rich crops',
    polarity: 1,
  },
  3: {
    planet: 'Mars',
    bhsClaim: 'Scanty rain, fires, partial crop loss',
    polarity: -1,
  },
  4: {
    planet: 'Mercury',
    bhsClaim: 'Good rain with winds, fair crops',
    polarity: 1,
  },
  5: {
    planet: 'Jupiter',
    bhsClaim: 'Abundant rain, prosperity',
    polarity: 1,
  },
  6: {
    planet: 'Venus',
    bhsClaim: 'Abundant rain, earth full of crops',
    polarity: 1,
  },
  0: {
    planet: 'Saturn',
    bhsClaim: 'Strong winds, scanty rain, drought',
    polarity: -1,
  },
};

export const PLANET_ORDER: YearLordInfo['planet'][] = [
  'Sun',
  'Moon',
  'Mars',
  'Mercury',
  'Jupiter',
  'Venus',
  'Saturn',
];

const JUPITER_MONTH_NAMES = [
  'Kārttika (0°–30°)',
  'Mārgaśīrṣa (30°–60°)',
  'Pauṣa (60°–90°)',
  'Māgha (90°–120°)',
  'Phālguna (120°–150°)',
  'Caitra (150°–180°)',
  'Vaiśākha (180°–210°)',
  'Jyeṣṭha (210°–240°)',
  'Āṣāḍha (240°–270°)',
  'Śrāvaṇa (270°–300°)',
  'Bhādrapada (300°–330°)',
  'Āśvina (330°–360°)',
] as const;

/**
 * Deterministic Planetary Year-Lord (Varṣādhipati) using the documented
 * Śaka-year rule: ((Śaka_year × 3) + 2) mod 7, with Śaka_year = year − 78.
 */
export function getYearLord(year: number): YearLordInfo {
  const saka = year - 78;
  const rem = (((saka * 3 + 2) % 7) + 7) % 7;
  return YEAR_LORD_BY_REM[rem];
}

/**
 * Deterministic Jupiter sidereal mean longitude at May 31 of target year
 * (J2000 epoch, orbital period 11.862615 yr) for the 12-year Bṛhaspaticāra cycle.
 */
export function getJupiterLongitudeDeg(year: number): number {
  const raw = 34.3515 + (360 / 11.862615) * (year - 2000 + 151 / 365.25);
  return ((raw % 360) + 360) % 360;
}

/**
 * Deterministic Venus synodic phase at May 31 (period 583.9214 days)
 * capturing the periodic Śukracāra (Venus path) orbital cycle.
 */
export function getVenusPhaseRad(year: number): number {
  const daysSinceJ2000 = (year - 2000) * 365.25 + 151;
  const phase = ((daysSinceJ2000 % 583.9214) + 583.9214) % 583.9214;
  return (phase / 583.9214) * 2 * Math.PI;
}

/**
 * Deterministic 4-year Megha (cloud pattern) cycle: (Śaka_year + 3) mod 4.
 * Saṁvarta (2) & Droṇa (0) -> +1, Āvarta (1) -> 0, Puṣkara (3) -> -1.
 */
export function getMeghaScore(year: number): number {
  const rem = (((year - 78 + 3) % 4) + 4) % 4;
  return rem === 2 || rem === 0 ? 1 : rem === 3 ? -1 : 0;
}

function classifyRisk(anomalyPct: number, threshold = 10.0): RainfallClass {
  if (anomalyPct < -threshold) return 'Below normal';
  if (anomalyPct > threshold) return 'Above normal';
  return 'Near normal';
}

function buildRegionFeatures(
  rainfall: RainfallRecord[],
  region: RegionName,
  mode: 'base' | 'hybrid' | 'randomControl' = 'base',
): FeatureRow[] {
  const rows = rainfall
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);

  const rand = mulberry32(2026);
  const noiseMatrix: number[][] = rows.map(() =>
    Array.from({ length: BHS_ASTRO_FEATURES.length }, () => {
      // Approximate standard normal via CLT sum of 6 uniforms
      let s = 0;
      for (let k = 0; k < 6; k++) s += rand();
      return (s - 3) * Math.sqrt(2);
    }),
  );

  const out: FeatureRow[] = [];
  for (let i = 3; i < rows.length; i++) {
    const r = rows[i];
    const base = [
      r.JAN,
      r.FEB,
      r.MAR,
      r.APR,
      r.MAY,
      rows[i - 1].JJAS,
      rows[i - 2].JJAS,
      rows[i - 3].JJAS,
    ];

    if (mode === 'base') {
      out.push({ year: r.year, x: base, y: r.JJAS });
    } else if (mode === 'hybrid') {
      const jRad = (getJupiterLongitudeDeg(r.year) * Math.PI) / 180;
      const vRad = getVenusPhaseRad(r.year);
      const bhs = [
        getYearLord(r.year).polarity,
        Math.sin(jRad),
        Math.cos(jRad),
        Math.sin(vRad),
        Math.cos(vRad),
        rows[i - 1].OND, // Mārgaśīrṣa–Pauṣa cloud-conception onset proxy (prev Oct–Dec)
        getMeghaScore(r.year),
      ];
      out.push({ year: r.year, x: [...base, ...bhs], y: r.JJAS });
    } else {
      out.push({ year: r.year, x: [...base, ...noiseMatrix[i]], y: r.JJAS });
    }
  }
  return out;
}

/** Solve A * w = b via Gaussian elimination with partial pivoting. */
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
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  const w = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * w[j];
    }
    w[i] = Math.abs(M[i][i]) < 1e-12 ? 0 : sum / M[i][i];
  }
  return w;
}

interface StandardizedRidgeModel {
  means: number[];
  stds: number[];
  yMean: number;
  coef: number[];
}

/**
 * Exact equivalent of sklearn.pipeline.make_pipeline(StandardScaler(), Ridge(alpha=10.0)).
 * Uses population standard deviation (ddof=0) and centered y.
 */
function fitStandardizedRidge(
  rows: FeatureRow[],
  alpha = 10.0,
): StandardizedRidgeModel {
  const n = rows.length;
  const d = rows[0]?.x.length ?? 0;

  const means = new Array<number>(d).fill(0);
  let yMean = 0;
  for (const r of rows) {
    yMean += r.y;
    for (let j = 0; j < d; j++) means[j] += r.x[j];
  }
  yMean /= n;
  for (let j = 0; j < d; j++) means[j] /= n;

  const stds = new Array<number>(d).fill(0);
  for (const r of rows) {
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

  for (const r of rows) {
    const xs = r.x.map((v, j) => (v - means[j]) / stds[j]);
    const yc = r.y - yMean;
    for (let i = 0; i < d; i++) {
      Xty[i] += xs[i] * yc;
      for (let j = 0; j < d; j++) {
        XtX[i][j] += xs[i] * xs[j];
      }
    }
  }
  for (let i = 0; i < d; i++) {
    XtX[i][i] += alpha;
  }

  const coef = solveLinearSystem(XtX, Xty);
  return { means, stds, yMean, coef };
}

function predictRidge(model: StandardizedRidgeModel, x: number[]): number {
  let pred = model.yMean;
  for (let j = 0; j < model.coef.length; j++) {
    pred += model.coef[j] * ((x[j] - model.means[j]) / model.stds[j]);
  }
  return pred;
}

/** Exact NumPy linear-interpolation quantile (method='linear'). */
function linearQuantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo]);
}

/** Deterministic PRNG (Mulberry32) for reproducible bagged CART trees and random controls. */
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

interface TreeNode {
  leafValue?: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function buildCartTree(
  rows: FeatureRow[],
  depth: number,
  maxDepth: number,
  minSamplesLeaf: number,
): TreeNode {
  const meanY = rows.reduce((acc, r) => acc + r.y, 0) / rows.length;
  if (depth >= maxDepth || rows.length < minSamplesLeaf * 2) {
    return { leafValue: meanY };
  }

  const d = rows[0]?.x.length ?? 0;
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
      const leftCount = i + 1;
      const rightCount = sorted.length - leftCount;
      if (leftCount < minSamplesLeaf || rightCount < minSamplesLeaf) continue;
      if (sorted[i].x[f] === sorted[i + 1].x[f]) continue;

      const rightSum = totalSum - leftSum;
      const rightSq = totalSq - leftSq;
      const leftSse = leftSq - (leftSum * leftSum) / leftCount;
      const rightSse = rightSq - (rightSum * rightSum) / rightCount;
      const sse = leftSse + rightSse;

      if (sse < bestSse) {
        bestSse = sse;
        bestFeature = f;
        bestThreshold = 0.5 * (sorted[i].x[f] + sorted[i + 1].x[f]);
      }
    }
  }

  if (bestFeature === -1) {
    return { leafValue: meanY };
  }

  const leftRows = rows.filter((r) => r.x[bestFeature] <= bestThreshold);
  const rightRows = rows.filter((r) => r.x[bestFeature] > bestThreshold);

  return {
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: buildCartTree(leftRows, depth + 1, maxDepth, minSamplesLeaf),
    right: buildCartTree(rightRows, depth + 1, maxDepth, minSamplesLeaf),
  };
}

function predictTree(node: TreeNode, x: number[]): number {
  if (node.leafValue !== undefined) return node.leafValue;
  return x[node.featureIdx!] <= node.threshold!
    ? predictTree(node.left!, x)
    : predictTree(node.right!, x);
}

function fitAndPredictRandomForest(
  trainRows: FeatureRow[],
  valRows: FeatureRow[],
  nEstimators = 180,
  maxDepth = 4,
  minSamplesLeaf = 6,
): number[] {
  const rand = mulberry32(42);
  const n = trainRows.length;
  const preds = new Array<number>(valRows.length).fill(0);

  for (let t = 0; t < nEstimators; t++) {
    const sample: FeatureRow[] = new Array(n);
    for (let i = 0; i < n; i++) {
      sample[i] = trainRows[Math.floor(rand() * n)];
    }
    const tree = buildCartTree(sample, 0, maxDepth, minSamplesLeaf);
    for (let j = 0; j < valRows.length; j++) {
      preds[j] += predictTree(tree, valRows[j].x);
    }
  }

  return preds.map((s) => s / nEstimators);
}

/** Exact sklearn-compatible Balanced Accuracy & Macro-F1. */
function computeClassificationMetrics(
  actual: RainfallClass[],
  predicted: RainfallClass[],
): { balancedAccuracy: number; macroF1: number } {
  const actualLabels = Array.from(new Set(actual));
  const unionLabels = Array.from(new Set([...actual, ...predicted]));

  let recallSum = 0;
  for (const label of actualLabels) {
    let tp = 0;
    let fn = 0;
    for (let i = 0; i < actual.length; i++) {
      if (actual[i] === label) {
        if (predicted[i] === label) tp++;
        else fn++;
      }
    }
    recallSum += tp + fn > 0 ? tp / (tp + fn) : 0;
  }
  const balancedAccuracy =
    actualLabels.length > 0 ? recallSum / actualLabels.length : 0;

  let f1Sum = 0;
  for (const label of unionLabels) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (let i = 0; i < actual.length; i++) {
      if (actual[i] === label && predicted[i] === label) tp++;
      else if (actual[i] !== label && predicted[i] === label) fp++;
      else if (actual[i] === label && predicted[i] !== label) fn++;
    }
    const denom = 2 * tp + fp + fn;
    f1Sum += denom > 0 ? (2 * tp) / denom : 0;
  }
  const macroF1 = unionLabels.length > 0 ? f1Sum / unionLabels.length : 0;

  return { balancedAccuracy, macroF1 };
}

/**
 * Evaluates the newly added Bṛhat Saṃhitā Astro-TEK hybrid models and matched
 * random-feature control on the exact untouched 1996–2016 holdout for all 6 regions.
 */
export function computeBhsHybridHoldout(rainfall: RainfallRecord[]): {
  predictions: HoldoutPrediction[];
  scores: RegionModelScore[];
} {
  const allPredictions: HoldoutPrediction[] = [];
  const allScores: RegionModelScore[] = [];

  for (const region of REGIONS) {
    const regRows = rainfall.filter((r) => r.region === region);
    const referenceMm = regRows[0]?.reference_mm ?? 0;
    if (referenceMm <= 0) continue;

    const hybridRows = buildRegionFeatures(rainfall, region, 'hybrid');
    const ctrlRows = buildRegionFeatures(rainfall, region, 'randomControl');

    const trainHyb = hybridRows.filter((r) => r.year >= 1874 && r.year <= 1995);
    const testHyb = hybridRows.filter((r) => r.year >= 1996 && r.year <= 2016);
    const trainCtrl = ctrlRows.filter((r) => r.year >= 1874 && r.year <= 1995);
    const testCtrl = ctrlRows.filter((r) => r.year >= 1996 && r.year <= 2016);

    const ridgeHybModel = fitStandardizedRidge(trainHyb, 10.0);
    const ridgeHybPreds = testHyb.map((r) => predictRidge(ridgeHybModel, r.x));

    const rfHybPreds = fitAndPredictRandomForest(trainHyb, testHyb, 180, 4, 6);

    const ridgeCtrlModel = fitStandardizedRidge(trainCtrl, 10.0);
    const ridgeCtrlPreds = testCtrl.map((r) =>
      predictRidge(ridgeCtrlModel, r.x),
    );

    const modelRuns: {
      name: ModelName;
      testRows: FeatureRow[];
      preds: number[];
    }[] = [
      { name: 'Ridge + Astro Hybrid', testRows: testHyb, preds: ridgeHybPreds },
      { name: 'RF + Astro Hybrid', testRows: testHyb, preds: rfHybPreds },
      {
        name: 'Ridge + Random Control',
        testRows: testCtrl,
        preds: ridgeCtrlPreds,
      },
    ];

    for (const run of modelRuns) {
      let absErrSum = 0;
      let sqErrSum = 0;
      const actualClasses: RainfallClass[] = [];
      const predClasses: RainfallClass[] = [];

      for (let i = 0; i < run.testRows.length; i++) {
        const obs = run.testRows[i].y;
        const pred = run.preds[i];
        const obsAnom = (obs / referenceMm - 1) * 100;
        const predAnom = (pred / referenceMm - 1) * 100;
        const aCls = classifyRisk(obsAnom);
        const pCls = classifyRisk(predAnom);
        actualClasses.push(aCls);
        predClasses.push(pCls);

        const diff = obs - pred;
        absErrSum += Math.abs(diff);
        sqErrSum += diff * diff;

        allPredictions.push({
          region,
          year: run.testRows[i].year,
          model: run.name,
          observed_mm: Number(obs.toFixed(4)),
          predicted_mm: Number(pred.toFixed(4)),
          observed_anomaly_pct: Number(obsAnom.toFixed(4)),
          predicted_anomaly_pct: Number(predAnom.toFixed(4)),
          actual_class: aCls,
          predicted_class: pCls,
          reference_mm: referenceMm,
        });
      }

      const n = run.testRows.length;
      const { balancedAccuracy, macroF1 } = computeClassificationMetrics(
        actualClasses,
        predClasses,
      );

      allScores.push({
        region,
        model: run.name,
        n_test_years: n,
        mae_mm: Number((absErrSum / n).toFixed(3)),
        rmse_mm: Number(Math.sqrt(sqErrSum / n).toFixed(3)),
        balanced_accuracy: Number(balancedAccuracy.toFixed(4)),
        macro_f1: Number(macroF1.toFixed(4)),
      });
    }
  }

  return { predictions: allPredictions, scores: allScores };
}

export interface RidgeCoefficientItem {
  feature: string;
  coefficient: number;
  isAstroTek?: boolean;
}

/**
 * Computes exact standardized Ridge coefficients (alpha = 10.0) trained on
 * 1874–1995 for the selected region (8 rainfall-only features).
 */
export function computeRidgeCoefficients(
  rainfall: RainfallRecord[],
  region: RegionName,
): RidgeCoefficientItem[] {
  const features = buildRegionFeatures(rainfall, region, 'base');
  const train = features.filter((r) => r.year >= 1874 && r.year <= 1995);
  const model = fitStandardizedRidge(train, 10.0);
  return FEATURES.map((feature, i) => ({
    feature,
    coefficient: model.coef[i],
    isAstroTek: false,
  }));
}

/**
 * Computes exact standardized Ridge + BHS Astro-TEK coefficients (15 features)
 * trained on 1874–1995 for the selected region.
 */
export function computeHybridRidgeCoefficients(
  rainfall: RainfallRecord[],
  region: RegionName,
): RidgeCoefficientItem[] {
  const features = buildRegionFeatures(rainfall, region, 'hybrid');
  const train = features.filter((r) => r.year >= 1874 && r.year <= 1995);
  const model = fitStandardizedRidge(train, 10.0);
  return HYBRID_FEATURES.map((feature, i) => ({
    feature,
    coefficient: model.coef[i],
    isAstroTek: i >= FEATURES.length,
  }));
}

const bandCache = new Map<string, number>();

/**
 * Approximate 80% absolute-error span from PRE-HOLDOUT 1981–1995 validation.
 * Not a calibrated prediction interval.
 */
export function computeValidationErrorBand(
  rainfall: RainfallRecord[],
  region: RegionName,
  modelName: ModelName,
): number | null {
  if (modelName === 'Climatology' || modelName === 'Persistence') {
    return null;
  }
  const cacheKey = `${region}::${modelName}`;
  const cached = bandCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const mode =
    modelName === 'Ridge + Astro Hybrid' ||
    modelName === 'RF + Astro Hybrid' ||
    modelName === 'Astro-Only Ridge'
      ? 'hybrid'
      : modelName === 'Ridge + Random Control'
        ? 'randomControl'
        : 'base';

  const features = buildRegionFeatures(rainfall, region, mode);
  const train = features.filter((r) => r.year >= 1874 && r.year <= 1980);
  const val = features.filter((r) => r.year >= 1981 && r.year <= 1995);

  let errors: number[];
  if (
    modelName === 'Ridge ML' ||
    modelName === 'Ridge + Astro Hybrid' ||
    modelName === 'Astro-Only Ridge' ||
    modelName === 'Ridge + Random Control'
  ) {
    const model = fitStandardizedRidge(train, 10.0);
    errors = val.map((r) => Math.abs(r.y - predictRidge(model, r.x)));
  } else {
    const preds = fitAndPredictRandomForest(train, val, 180, 4, 6);
    errors = val.map((r, i) => Math.abs(r.y - preds[i]));
  }

  const q80 = linearQuantile(errors, 0.8);
  bandCache.set(cacheKey, q80);
  return q80;
}

/* ---------- Exact Statistical Helpers (Log-Gamma, Incomplete Beta, F & t p-values) ---------- */

function logGamma(z: number): number {
  const c = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.001208650973866179, -0.000005395239384953,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += c[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-7;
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

function regIncompleteBeta(a: number, b: number, x: number): number {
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

function oneWayAnova(groups: number[][]): { fStat: number; pValue: number } {
  const nonEmpty = groups.filter((g) => g.length > 0);
  const k = nonEmpty.length;
  const all = nonEmpty.flat();
  const n = all.length;
  if (k < 2 || n <= k) return { fStat: 0, pValue: 1 };

  const grandMean = all.reduce((a, b) => a + b, 0) / n;
  let ssBetween = 0;
  let ssWithin = 0;
  for (const g of nonEmpty) {
    const gm = g.reduce((a, b) => a + b, 0) / g.length;
    ssBetween += g.length * (gm - grandMean) ** 2;
    for (const v of g) ssWithin += (v - gm) ** 2;
  }
  const df1 = k - 1;
  const df2 = n - k;
  const msBetween = ssBetween / df1;
  const msWithin = ssWithin / df2;
  if (msWithin <= 1e-12) return { fStat: 0, pValue: 1 };

  const fStat = msBetween / msWithin;
  const x = df2 / (df2 + df1 * fStat);
  const pValue = regIncompleteBeta(df2 / 2, df1 / 2, x);
  return { fStat, pValue };
}

function pearsonCorr(
  xs: number[],
  ys: number[],
): { r: number; pValue: number; n: number } {
  const n = Math.min(xs.length, ys.length);
  if (n < 4) return { r: 0, pValue: 1, n };
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  if (dx <= 1e-12 || dy <= 1e-12) return { r: 0, pValue: 1, n };
  const r = num / Math.sqrt(dx * dy);
  const r2 = Math.min(0.999999, r * r);
  const df = n - 2;
  const t2 = (r2 * df) / (1 - r2);
  const pValue = regIncompleteBeta(df / 2, 0.5, df / (df + t2));
  return { r, pValue, n };
}

/* ---------- Empirical Bṛhat Saṃhitā Hypothesis Audit (1871–2016) ---------- */

export interface YearLordAuditRow {
  planet: YearLordInfo['planet'];
  bhsClaim: string;
  polarity: -1 | 0 | 1;
  n: number;
  meanJjasMm: number;
  meanAnomalyPct: number;
  belowCount: number;
  aboveCount: number;
}

export interface JupiterSectorAuditRow {
  sector: number;
  label: string;
  n: number;
  meanJjasMm: number;
  meanAnomalyPct: number;
}

export interface GarbhaLagAuditRow {
  id: string;
  label: string;
  bhsHypothesis: string;
  r: number;
  pValue: number;
  n: number;
}

export interface BhsEmpiricalAudit {
  region: RegionName;
  totalYears: number;
  yearLords: YearLordAuditRow[];
  yearLordAnova: { fStat: number; pValue: number };
  jupiterSectors: JupiterSectorAuditRow[];
  jupiterAnova: { fStat: number; pValue: number };
  garbhaLags: GarbhaLagAuditRow[];
}

export function computeBhsEmpiricalAudit(
  rainfall: RainfallRecord[],
  region: RegionName,
): BhsEmpiricalAudit {
  const rows = rainfall
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);

  const lordBuckets = new Map<YearLordInfo['planet'], RainfallRecord[]>();
  for (const p of PLANET_ORDER) lordBuckets.set(p, []);
  for (const r of rows) {
    const info = getYearLord(r.year);
    lordBuckets.get(info.planet)!.push(r);
  }

  const yearLords: YearLordAuditRow[] = PLANET_ORDER.map((planet) => {
    const list = lordBuckets.get(planet)!;
    const info = Object.values(YEAR_LORD_BY_REM).find(
      (v) => v.planet === planet,
    )!;
    const n = list.length;
    const meanJjasMm = n > 0 ? list.reduce((a, r) => a + r.JJAS, 0) / n : 0;
    const meanAnomalyPct =
      n > 0 ? list.reduce((a, r) => a + r.anomaly_pct, 0) / n : 0;
    const belowCount = list.filter((r) => r.anomaly_pct < -10).length;
    const aboveCount = list.filter((r) => r.anomaly_pct > 10).length;
    return {
      planet,
      bhsClaim: info.bhsClaim,
      polarity: info.polarity,
      n,
      meanJjasMm,
      meanAnomalyPct,
      belowCount,
      aboveCount,
    };
  });

  const yearLordAnova = oneWayAnova(
    PLANET_ORDER.map((p) =>
      lordBuckets.get(p)!.map((r) => r.anomaly_pct),
    ),
  );

  // 12-year Bṛhaspaticāra Jupiter sector audit
  const jupBuckets: RainfallRecord[][] = Array.from({ length: 12 }, () => []);
  for (const r of rows) {
    const sec = Math.floor(getJupiterLongitudeDeg(r.year) / 30) % 12;
    jupBuckets[sec].push(r);
  }
  const jupiterSectors: JupiterSectorAuditRow[] = jupBuckets.map((list, idx) => {
    const n = list.length;
    return {
      sector: idx + 1,
      label: JUPITER_MONTH_NAMES[idx],
      n,
      meanJjasMm: n > 0 ? list.reduce((a, r) => a + r.JJAS, 0) / n : 0,
      meanAnomalyPct:
        n > 0 ? list.reduce((a, r) => a + r.anomaly_pct, 0) / n : 0,
    };
  });
  const jupiterAnova = oneWayAnova(
    jupBuckets.map((list) => list.map((r) => r.anomaly_pct)),
  );

  // Garbha 195-day gestation & pre-monsoon lag correlation audit
  const prevOndXs = rows.slice(0, -1).map((r) => r.OND);
  const nextJjasYs = rows.slice(1).map((r) => r.JJAS);
  const prevJjasXs = rows.slice(0, -1).map((r) => r.JJAS);

  const cPrevOnd = pearsonCorr(prevOndXs, nextJjasYs);
  const cJf = pearsonCorr(
    rows.map((r) => r.JF),
    rows.map((r) => r.JJAS),
  );
  const cMam = pearsonCorr(
    rows.map((r) => r.MAM),
    rows.map((r) => r.JJAS),
  );
  const cLag1 = pearsonCorr(prevJjasXs, nextJjasYs);

  const garbhaLags: GarbhaLagAuditRow[] = [
    {
      id: 'prev_OND',
      label: 'Previous Oct–Dec (OND) → JJAS',
      bhsHypothesis: 'Mārgaśīrṣa garbha conception onset (~195 days before June)',
      ...cPrevOnd,
    },
    {
      id: 'JF',
      label: 'Winter Jan–Feb (JF) → JJAS',
      bhsHypothesis: 'Pauṣa–Māgha gestation rain / garbha-srāva premature discharge test',
      ...cJf,
    },
    {
      id: 'MAM',
      label: 'Pre-Monsoon Mar–May (MAM) → JJAS',
      bhsHypothesis: 'Phālguna–Vaiśākha pre-monsoon rain vs monsoon delivery',
      ...cMam,
    },
    {
      id: 'prev_JJAS',
      label: 'Previous Monsoon (JJAS t−1) → JJAS',
      bhsHypothesis: 'Year-to-year monsoon persistence benchmark',
      ...cLag1,
    },
  ];

  return {
    region,
    totalYears: rows.length,
    yearLords,
    yearLordAnova,
    jupiterSectors,
    jupiterAnova,
    garbhaLags,
  };
}

export type RuleTestability =
  | 'tested_in_platform'
  | 'needs_daily_obs'
  | 'qualitative_standard';

export function classifyRuleTestability(rule: TraditionalRule): RuleTestability {
  const cat = rule.methodCategory.toLowerCase();
  const sub = rule.methodSubCategory.toLowerCase();
  const crit = rule.criteria.toLowerCase();

  if (
    cat.includes('year-lord') ||
    cat.includes('bṛhaspaticāra') ||
    cat.includes('śukracāra') ||
    sub.includes('samvatsara') ||
    sub.includes('cloud pattern') ||
    (cat.includes('garbha') &&
      (sub.includes('month of rain') ||
        sub.includes('premature discharge') ||
        sub.includes('start of cloud-conception')))
  ) {
    return 'tested_in_platform';
  }

  if (
    cat.includes('measurement') ||
    cat.includes('ritual') ||
    cat.includes('portent') ||
    sub.includes('human') ||
    sub.includes('animal') ||
    crit.includes('weighing of seeds') ||
    crit.includes('weighing of water')
  ) {
    return 'qualitative_standard';
  }

  return 'needs_daily_obs';
}
