import type { RainfallRecord } from './loaders';
import type { ModelName, RegionName } from './translations';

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

export type FeatureName = (typeof FEATURES)[number];

interface FeatureRow {
  year: number;
  x: number[];
  y: number;
}

function buildRegionFeatures(
  rainfall: RainfallRecord[],
  region: RegionName,
): FeatureRow[] {
  const rows = rainfall
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);

  const out: FeatureRow[] = [];
  for (let i = 3; i < rows.length; i++) {
    const r = rows[i];
    out.push({
      year: r.year,
      x: [
        r.JAN,
        r.FEB,
        r.MAR,
        r.APR,
        r.MAY,
        rows[i - 1].JJAS,
        rows[i - 2].JJAS,
        rows[i - 3].JJAS,
      ],
      y: r.JJAS,
    });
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
  const d = FEATURES.length;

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

  // Build X_s^T X_s + alpha * I and X_s^T (y - yMean)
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

/** Deterministic PRNG (Mulberry32) for reproducible bagged CART trees. */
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

  const d = FEATURES.length;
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

export interface RidgeCoefficientItem {
  feature: FeatureName;
  coefficient: number;
}

/**
 * Computes exact standardized Ridge coefficients (alpha = 10.0) trained on
 * 1874–1995 for the selected region — matches sklearn make_pipeline(StandardScaler(), Ridge(alpha=10.0)).
 */
export function computeRidgeCoefficients(
  rainfall: RainfallRecord[],
  region: RegionName,
): RidgeCoefficientItem[] {
  const features = buildRegionFeatures(rainfall, region);
  const train = features.filter((r) => r.year >= 1874 && r.year <= 1995);
  const model = fitStandardizedRidge(train, 10.0);
  return FEATURES.map((feature, i) => ({
    feature,
    coefficient: model.coef[i],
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
  if (modelName !== 'Ridge ML' && modelName !== 'Random Forest ML') {
    return null;
  }
  const cacheKey = `${region}::${modelName}`;
  const cached = bandCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const features = buildRegionFeatures(rainfall, region);
  const train = features.filter((r) => r.year >= 1874 && r.year <= 1980);
  const val = features.filter((r) => r.year >= 1981 && r.year <= 1995);

  let errors: number[];
  if (modelName === 'Ridge ML') {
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
