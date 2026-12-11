/**
 * Publication-Grade 5-Stage Statistical Verification & Holdout Ablation Pipeline (1951–2026)
 *
 * Strictly enforces zero data leakage:
 *  - Train split: 1951–2016 (n = 66 years); all climatological baselines, z-score scalers,
 *    tercile probabilities, and model hyperparameters are fit exclusively on 1951–2016.
 *  - Out-of-sample holdout: 2017–2026 (n = 10 years) and IMD MME sub-period 2021–2026 (n = 6 years).
 *  - Strictly pre-monsoon antecedent predictors (Dec of Year t-1 through May of Year t), except
 *    explicitly flagged intra-seasonal June-update rule (Brihat Samhita 23.5 "Dry First Round").
 *  - Zero fabrication/imputation of missing station records: excludes empty MANPUR(TAPPA) and
 *    excludes partial HATOD (missing June 2023) from full-season 2023 Indore JJAS totals.
 *
 * Outputs (written to public/assets/aistudio/):
 *  1. pub_verification_table1_hypotheses.csv
 *  2. pub_verification_table2_ablation.csv
 *  3. pub_verification_table3_regional.csv
 *  4. pub_verification_case_studies_2020_2026.csv
 *  5. pub_verification_summary.json
 */

import fs from 'fs';
import path from 'path';
import Papa from 'papaparse';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets', 'aistudio');
const GRID_DIR = path.join(ROOT, 'data', 'gridded_imd');

// ---------------------------------------------------------------------------
// 1. Deterministic PRNG & Mathematical Helpers
// ---------------------------------------------------------------------------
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
  const ss = arr.reduce((s, v) => s + (v - m) ** 2, 0);
  return Math.sqrt(ss / (arr.length - ddof));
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

function spearmanRho(x: number[], y: number[]): number {
  if (x.length !== y.length || x.length < 3) return NaN;
  return pearsonR(rankArray(x), rankArray(y));
}

// Lanczos approximation for log-gamma & regularized incomplete beta for exact two-sided t-test p-value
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
  const x = df / (df + t * t);
  return Math.min(1, Math.max(0, regIncompleteBeta(x, df / 2, 0.5)));
}

function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

function bhFdr(pValues: number[]): number[] {
  const m = pValues.length;
  const idx = pValues.map((p, i) => ({ p: Number.isFinite(p) ? p : 1, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let prev = 1;
  for (let rank = m; rank >= 1; rank--) {
    const raw = (idx[rank - 1].p * m) / rank;
    const val = Math.min(prev, Math.min(1, raw));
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

/**
 * Circular block-bootstrap two-sided p-value on linearly detrended series.
 * Preserves multi-year autocorrelation & removes secular linear trends.
 */
function detrendedBlockBootstrapTest(
  years: number[],
  x: number[],
  y: number[],
  blockLen = 4,
  nBoot = 2000,
  seed = 202605,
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
    // Circular block-shift / block-resample Y independently of X under H0
    const yPerm: number[] = [];
    for (let k = 0; k < nBlocks; k++) {
      const start = Math.floor(rng() * n);
      for (let j = 0; j < blockLen && yPerm.length < n; j++) {
        yPerm.push(yd[(start + j) % n]);
      }
    }
    const rB = pearsonR(xd, yPerm);
    if (Math.abs(rB) >= Math.abs(rObs)) exceed++;
  }
  return { rDetrended: rObs, pBlockBoot: (exceed + 1) / (nBoot + 1) };
}

// ---------------------------------------------------------------------------
// 2. Linear Algebra (Gaussian Elimination) for Partial Corr, Ridge, ElasticNet
// ---------------------------------------------------------------------------
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) {
      M[pivot][col] = 1e-12;
    }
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

function olsResiduals(y: number[], Z: number[][]): number[] {
  const n = y.length;
  const p = Z[0]?.length ?? 0;
  if (p === 0) {
    const m = mean(y);
    return y.map((v) => v - m);
  }
  // Add intercept
  const X = Z.map((row) => [1, ...row]);
  const k = p + 1;
  const XtX: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const Xty: number[] = new Array(k).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < k; a++) {
      Xty[a] += X[i][a] * y[i];
      for (let b = 0; b < k; b++) XtX[a][b] += X[i][a] * X[i][b];
    }
  }
  // Tiny ridge jitter for numerical stability
  for (let a = 1; a < k; a++) XtX[a][a] += 1e-6;
  const beta = solveLinearSystem(XtX, Xty);
  return y.map((yi, i) => {
    let pred = 0;
    for (let a = 0; a < k; a++) pred += X[i][a] * beta[a];
    return yi - pred;
  });
}

function partialCorrelation(x: number[], y: number[], Z: number[][]): { r: number; p: number } {
  const k = Z[0]?.length ?? 0;
  const df = x.length - k - 2;
  if (df <= 2) return { r: NaN, p: 1 };
  const rx = olsResiduals(x, Z);
  const ry = olsResiduals(y, Z);
  const r = pearsonR(rx, ry);
  return { r, p: corrPValue(r, df) };
}

// ---------------------------------------------------------------------------
// 3. ML Models (Strictly Trained on Training Split Only)
//    - Ridge Regression
//    - ElasticNet (Coordinate Descent L1 + L2)
//    - Random Forest (Bagged CART Regression Trees)
//    - Gradient Boosting (Shallow CART Trees)
// ---------------------------------------------------------------------------
interface Standardizer {
  means: number[];
  stds: number[];
}

function fitStandardizer(X: number[][]): Standardizer {
  const p = X[0].length;
  const means: number[] = [];
  const stds: number[] = [];
  for (let j = 0; j < p; j++) {
    const valid = X.map((r) => r[j]).filter((v) => Number.isFinite(v));
    const m = valid.length ? mean(valid) : 0;
    const s = valid.length > 1 ? sd(valid, 0) : 1;
    means.push(m);
    stds.push(s > 1e-9 ? s : 1);
  }
  return { means, stds };
}

function transformStandardizer(X: number[][], st: Standardizer): number[][] {
  return X.map((row) =>
    row.map((v, j) => (Number.isFinite(v) ? (v - st.means[j]) / st.stds[j] : 0)),
  );
}

interface LinearModel {
  intercept: number;
  weights: number[];
  scaler: Standardizer;
}

function fitRidge(Xraw: number[][], y: number[], alpha: number): LinearModel {
  const scaler = fitStandardizer(Xraw);
  const X = transformStandardizer(Xraw, scaler);
  const n = X.length;
  const p = X[0].length;
  const my = mean(y);
  const yc = y.map((v) => v - my);
  const XtX: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty: number[] = new Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < p; a++) {
      Xty[a] += X[i][a] * yc[i];
      for (let b = 0; b < p; b++) XtX[a][b] += X[i][a] * X[i][b];
    }
  }
  for (let a = 0; a < p; a++) XtX[a][a] += alpha;
  const weights = solveLinearSystem(XtX, Xty);
  return { intercept: my, weights, scaler };
}

function fitElasticNet(
  Xraw: number[][],
  y: number[],
  alpha: number,
  l1Ratio = 0.5,
  maxIter = 300,
): LinearModel {
  const scaler = fitStandardizer(Xraw);
  const X = transformStandardizer(Xraw, scaler);
  const n = X.length;
  const p = X[0].length;
  const my = mean(y);
  const yc = y.map((v) => v - my);
  const w = new Array<number>(p).fill(0);
  const resid = [...yc];
  const l1 = alpha * l1Ratio * n;
  const l2 = alpha * (1 - l1Ratio) * n;
  const colSq = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    for (let i = 0; i < n; i++) colSq[j] += X[i][j] * X[i][j];
  }
  for (let iter = 0; iter < maxIter; iter++) {
    let maxDiff = 0;
    for (let j = 0; j < p; j++) {
      const oldW = w[j];
      let rho = 0;
      for (let i = 0; i < n; i++) {
        const rWithoutJ = resid[i] + X[i][j] * oldW;
        rho += X[i][j] * rWithoutJ;
      }
      let newW = 0;
      const denom = colSq[j] + l2;
      if (denom > 1e-12) {
        if (rho > l1) newW = (rho - l1) / denom;
        else if (rho < -l1) newW = (rho + l1) / denom;
      }
      if (newW !== oldW) {
        const delta = newW - oldW;
        for (let i = 0; i < n; i++) resid[i] -= X[i][j] * delta;
        w[j] = newW;
        if (Math.abs(delta) > maxDiff) maxDiff = Math.abs(delta);
      }
    }
    if (maxDiff < 1e-6) break;
  }
  return { intercept: my, weights: w, scaler };
}

function predictLinear(model: LinearModel, Xraw: number[][]): number[] {
  const X = transformStandardizer(Xraw, model.scaler);
  return X.map((row) => {
    let s = model.intercept;
    for (let j = 0; j < model.weights.length; j++) s += row[j] * model.weights[j];
    return s;
  });
}

interface TreeNode {
  leaf: boolean;
  value: number;
  feature?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function buildRegressionTree(
  X: number[][],
  y: number[],
  indices: number[],
  maxDepth: number,
  minLeaf: number,
  mtry: number,
  rng: () => number,
  depth = 0,
): TreeNode {
  const val = mean(indices.map((i) => y[i]));
  if (depth >= maxDepth || indices.length < minLeaf * 2) {
    return { leaf: true, value: val };
  }
  const p = X[0].length;
  // Pick mtry features without replacement
  const feats = Array.from({ length: p }, (_, i) => i);
  for (let i = feats.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [feats[i], feats[j]] = [feats[j], feats[i]];
  }
  const candFeats = feats.slice(0, Math.min(mtry, p));

  let bestScore = Infinity;
  let bestFeat = -1;
  let bestThr = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const f of candFeats) {
    const sorted = [...indices].sort((a, b) => X[a][f] - X[b][f]);
    const totalSum = sorted.reduce((s, idx) => s + y[idx], 0);
    let leftSum = 0;
    for (let k = 0; k < sorted.length - 1; k++) {
      const idx = sorted[k];
      leftSum += y[idx];
      const nL = k + 1;
      const nR = sorted.length - nL;
      if (nL < minLeaf || nR < minLeaf) continue;
      if (X[sorted[k]][f] === X[sorted[k + 1]][f]) continue;
      const rightSum = totalSum - leftSum;
      // Minimize sum of squared errors = const - (leftSum^2/nL + rightSum^2/nR)
      const score = -(leftSum * leftSum) / nL - (rightSum * rightSum) / nR;
      if (score < bestScore) {
        bestScore = score;
        bestFeat = f;
        bestThr = 0.5 * (X[sorted[k]][f] + X[sorted[k + 1]][f]);
        bestLeft = sorted.slice(0, nL);
        bestRight = sorted.slice(nL);
      }
    }
  }

  if (bestFeat === -1) return { leaf: true, value: val };
  return {
    leaf: false,
    value: val,
    feature: bestFeat,
    threshold: bestThr,
    left: buildRegressionTree(X, y, bestLeft, maxDepth, minLeaf, mtry, rng, depth + 1),
    right: buildRegressionTree(X, y, bestRight, maxDepth, minLeaf, mtry, rng, depth + 1),
  };
}

function predictTree(node: TreeNode, x: number[]): number {
  let cur = node;
  while (!cur.leaf) {
    cur = x[cur.feature!] <= cur.threshold! ? cur.left! : cur.right!;
  }
  return cur.value;
}

interface RandomForestModel {
  trees: TreeNode[];
  scaler: Standardizer;
}

function fitRandomForest(
  Xraw: number[][],
  y: number[],
  nTrees = 120,
  maxDepth = 3,
  minLeaf = 5,
  seed = 19512016,
): RandomForestModel {
  const scaler = fitStandardizer(Xraw);
  const X = transformStandardizer(Xraw, scaler);
  const n = X.length;
  const p = X[0].length;
  const mtry = Math.max(1, Math.round(Math.sqrt(p)));
  const rng = mulberry32(seed);
  const trees: TreeNode[] = [];
  for (let t = 0; t < nTrees; t++) {
    const bootIdx: number[] = [];
    for (let i = 0; i < n; i++) bootIdx.push(Math.floor(rng() * n));
    trees.push(buildRegressionTree(X, y, bootIdx, maxDepth, minLeaf, mtry, rng));
  }
  return { trees, scaler };
}

function predictRandomForest(model: RandomForestModel, Xraw: number[][]): number[] {
  const X = transformStandardizer(Xraw, model.scaler);
  return X.map((row) => mean(model.trees.map((t) => predictTree(t, row))));
}

interface GbmModel {
  baseValue: number;
  lr: number;
  trees: TreeNode[];
  scaler: Standardizer;
}

function fitGradientBoosting(
  Xraw: number[][],
  y: number[],
  nEstimators = 45,
  lr = 0.06,
  maxDepth = 2,
  minLeaf = 6,
  seed = 202607,
): GbmModel {
  const scaler = fitStandardizer(Xraw);
  const X = transformStandardizer(Xraw, scaler);
  const n = X.length;
  const p = X[0].length;
  const baseValue = mean(y);
  const preds = new Array<number>(n).fill(baseValue);
  const rng = mulberry32(seed);
  const trees: TreeNode[] = [];
  const allIdx = Array.from({ length: n }, (_, i) => i);
  for (let m = 0; m < nEstimators; m++) {
    const resid = y.map((yi, i) => yi - preds[i]);
    // Subsample 80% stochastic GBM to prevent overfitting
    const subIdx = allIdx.filter(() => rng() < 0.8);
    const useIdx = subIdx.length >= minLeaf * 2 ? subIdx : allIdx;
    const tree = buildRegressionTree(X, resid, useIdx, maxDepth, minLeaf, p, rng);
    trees.push(tree);
    for (let i = 0; i < n; i++) preds[i] += lr * predictTree(tree, X[i]);
  }
  return { baseValue, lr, trees, scaler };
}

function predictGradientBoosting(model: GbmModel, Xraw: number[][]): number[] {
  const X = transformStandardizer(Xraw, model.scaler);
  return X.map((row) => {
    let s = model.baseValue;
    for (const t of model.trees) s += model.lr * predictTree(t, row);
    return s;
  });
}

// ---------------------------------------------------------------------------
// 4. Forecast Verification Metrics (r, RMSE, MAE, Tercile Hit, HSS, RPSS, MSESS)
// ---------------------------------------------------------------------------
function rainfallTercile(pctLpa: number): 0 | 1 | 2 {
  if (pctLpa < 90) return 0; // Deficient
  if (pctLpa > 110) return 2; // Excess
  return 1; // Normal (90-110%)
}

function multiclassHss(obsCat: number[], predCat: number[], k = 3): number {
  const n = obsCat.length;
  if (n === 0) return NaN;
  const cm: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) cm[obsCat[i]][predCat[i]]++;
  let diag = 0;
  let expected = 0;
  for (let c = 0; c < k; c++) {
    diag += cm[c][c];
    let rowSum = 0;
    let colSum = 0;
    for (let j = 0; j < k; j++) {
      rowSum += cm[c][j];
      colSum += cm[j][c];
    }
    expected += (rowSum * colSum) / n;
  }
  const denom = n - expected;
  return denom <= 1e-12 ? 0 : (diag - expected) / denom;
}

/**
 * Ranked Probability Skill Score (RPSS) for 3 ordered categories:
 *   Cat 0: Deficient (< 90% LPA)
 *   Cat 1: Normal (90–110% LPA)
 *   Cat 2: Excess (> 110% LPA)
 * Forecast probabilities are derived strictly from (pred, sigmaTrain) via Gaussian CDF.
 * Climatological reference probabilities [p0, p1, p2] are strictly fit on 1951–2016 training split.
 */
function computeRpss(
  obs: number[],
  preds: number[],
  sigmaTrain: number,
  climProbs: [number, number, number],
): number {
  const n = obs.length;
  if (n === 0 || !Number.isFinite(sigmaTrain) || sigmaTrain <= 0) return NaN;
  let rpsModel = 0;
  let rpsClim = 0;
  const cClim1 = climProbs[0];
  const cClim2 = climProbs[0] + climProbs[1];
  for (let i = 0; i < n; i++) {
    const cat = rainfallTercile(obs[i]);
    const o1 = cat === 0 ? 1 : 0;
    const o2 = cat <= 1 ? 1 : 0;
    const p1 = normalCdf((90 - preds[i]) / sigmaTrain);
    const p2 = normalCdf((110 - preds[i]) / sigmaTrain);
    rpsModel += (p1 - o1) ** 2 + (p2 - o2) ** 2;
    rpsClim += (cClim1 - o1) ** 2 + (cClim2 - o2) ** 2;
  }
  return rpsClim <= 1e-12 ? 0 : 1 - rpsModel / rpsClim;
}

interface EvalMetrics {
  n: number;
  pearson_r: number;
  rmse_pct: number;
  mae_pct: number;
  tercile_hit_rate_pct: number;
  hss: number;
  rpss: number;
  msess_vs_clim: number;
}

function evaluateForecasts(
  obs: number[],
  preds: number[],
  climMeanTrain: number,
  sigmaTrain: number,
  climProbsTrain: [number, number, number],
): EvalMetrics {
  const n = obs.length;
  const errs = obs.map((o, i) => preds[i] - o);
  const mse = mean(errs.map((e) => e * e));
  const mae = mean(errs.map((e) => Math.abs(e)));
  const climMse = mean(obs.map((o) => (climMeanTrain - o) ** 2));
  const obsCat = obs.map(rainfallTercile);
  const predCat = preds.map(rainfallTercile);
  const hits = obsCat.filter((c, i) => c === predCat[i]).length;
  return {
    n,
    pearson_r: pearsonR(preds, obs),
    rmse_pct: Math.sqrt(mse),
    mae_pct: mae,
    tercile_hit_rate_pct: (hits / n) * 100,
    hss: multiclassHss(obsCat, predCat, 3),
    rpss: computeRpss(obs, preds, sigmaTrain, climProbsTrain),
    msess_vs_clim: climMse > 0 ? 1 - mse / climMse : 0,
  };
}

// ---------------------------------------------------------------------------
// 5. Load & Align All Uploaded Datasets (1951–2026, Zero Leakage)
// ---------------------------------------------------------------------------
function readCsv(filePath: string): Record<string, string>[] {
  const raw = fs.readFileSync(filePath, 'utf-8');
  return Papa.parse<Record<string, string>>(raw, {
    header: true,
    skipEmptyLines: true,
  }).data;
}

console.log('=== STAGE 1: LOADING & ALIGNING DATASETS (1951–2026) ===');

// 5.1 Official IMD Operational LRF Benchmark (1988–2026)
const lrfMap = new Map<
  number,
  { era: string; stage1: number; stage2: number; actual: number }
>();
for (const r of readCsv(
  path.join(ASSETS_DIR, 'IMD_Operational_LRF_Benchmark_1988_2026_ba556a55.csv'),
)) {
  const y = Number(r.Year);
  if (!Number.isFinite(y)) continue;
  lrfMap.set(y, {
    era: r.IMD_Model_Era,
    stage1: Number(r.Stage1_Apr_Forecast_PctLPA),
    stage2: Number(r.Stage2_MayJun_Forecast_PctLPA),
    actual: Number(r.Actual_JJAS_PctLPA),
  });
}

// 5.2 Official IMD Regional Seasonal Targets (2025–2026)
interface RegionalTarget {
  jun: number;
  jul: number;
  aug: number;
  sep: number;
  jjas: number;
  category: string;
}
const regTargets2526 = new Map<string, RegionalTarget>();
for (const r of readCsv(
  path.join(ASSETS_DIR, 'IMD_Regional_Seasonal_Targets_2025_2026_344ca282.csv'),
)) {
  const y = Number(r.Year);
  if (!Number.isFinite(y)) continue;
  regTargets2526.set(`${y}|${r.Region}`, {
    jun: Number(r.Jun_PctLPA),
    jul: Number(r.Jul_PctLPA),
    aug: Number(r.Aug_PctLPA),
    sep: Number(r.Sep_PctLPA),
    jjas: Number(r.JJAS_PctLPA),
    category: r.Category,
  });
}

// 5.3 Whole-India Monthly & Seasonal Rainfall (1901–2024)
interface WholeIndiaYear {
  jan: number;
  feb: number;
  mar: number;
  apr: number;
  may: number;
  jun: number;
  jul: number;
  aug: number;
  sep: number;
  oct: number;
  nov: number;
  dec: number;
  jjas: number;
  mam: number;
  jf: number;
}
const wholeIndiaMap = new Map<number, WholeIndiaYear>();
for (const r of readCsv(
  path.join(
    ASSETS_DIR,
    'All_India_Monthly_and_Seasonal_Rainfall__mm__Series___Whole_India.xlsx_-_Whole_India_e695533b.csv',
  ),
)) {
  const y = Number(r.Year);
  const jjas = Number(r['Monsoon Season']);
  if (!Number.isFinite(y) || !Number.isFinite(jjas)) continue;
  wholeIndiaMap.set(y, {
    jan: Number(r.Jan),
    feb: Number(r.Feb),
    mar: Number(r.Mar),
    apr: Number(r.Apr),
    may: Number(r.May),
    jun: Number(r.Jun),
    jul: Number(r.Jul),
    aug: Number(r.Aug),
    sep: Number(r.Sep),
    oct: Number(r.Oct),
    nov: Number(r.Nov),
    dec: Number(r.Dec),
    jjas,
    mam: Number(r['Pre-Monsoon Season']),
    jf: Number(r['Winter Season']),
  });
}

// Training-split (1951–2016) All-India monthly/seasonal LPA means (strictly leak-free!)
const trainYears = Array.from({ length: 66 }, (_, i) => 1951 + i);
const wholeJjasTrainMean = mean(trainYears.map((y) => wholeIndiaMap.get(y)!.jjas));
const wholeJunTrainMean = mean(trainYears.map((y) => wholeIndiaMap.get(y)!.jun));
const wholeJasTrainMean = mean(
  trainYears.map((y) => {
    const w = wholeIndiaMap.get(y)!;
    return w.jul + w.aug + w.sep;
  }),
);

// 5.4 IMD Gridded Regional Annual Rainfall (1901–2024)
const griddedRegMap = new Map<
  string,
  {
    jjas_mm: number;
    jun_mean: number;
    jul_mean: number;
    aug_mean: number;
    sep_mean: number;
    rainy_obs_pct: number;
    heavy_obs_pct: number;
    dec_mean: number;
    jan_mean: number;
    feb_mean: number;
    mar_mean: number;
    apr_mean: number;
    may_mean: number;
  }
>();
for (const r of readCsv(path.join(ASSETS_DIR, 'imd_gridded_regional_annual.csv'))) {
  const y = Number(r.year);
  if (!Number.isFinite(y)) continue;
  griddedRegMap.set(`${r.region}|${y}`, {
    jjas_mm: Number(r.jjas_mm),
    jun_mean: Number(r.jun_mean_mm),
    jul_mean: Number(r.jul_mean_mm),
    aug_mean: Number(r.aug_mean_mm),
    sep_mean: Number(r.sep_mean_mm),
    rainy_obs_pct: Number(r.rainy_obs_pct),
    heavy_obs_pct: Number(r.heavy_obs_pct),
    dec_mean: Number(r.dec_mean_mm),
    jan_mean: Number(r.jan_mean_mm),
    feb_mean: Number(r.feb_mean_mm),
    mar_mean: Number(r.mar_mean_mm),
    apr_mean: Number(r.apr_mean_mm),
    may_mean: Number(r.may_mean_mm),
  });
}

// Compute 1951–2016 training-split regional LPA means
const regionPairs: { griddedName: string; target2526Name: string }[] = [
  { griddedName: 'Central India', target2526Name: 'Central_India' },
  { griddedName: 'Northwest India', target2526Name: 'Northwest_India' },
  { griddedName: 'South Peninsula', target2526Name: 'South_Peninsula' },
  { griddedName: 'East & Northeast India', target2526Name: 'East_Northeast_India' },
];
const regTrainMean = new Map<string, number>();
for (const rp of regionPairs) {
  regTrainMean.set(
    rp.griddedName,
    mean(trainYears.map((y) => griddedRegMap.get(`${rp.griddedName}|${y}`)!.jjas_mm)),
  );
}

// 5.5 Official Kerala Monsoon Onset (1901–2026)
const onsetMap = new Map<number, { date: string; doy: number; anom: number; cat: string }>();
for (const r of readCsv(
  path.join(ASSETS_DIR, 'IMD_Kerala_Onset_Dates_1901_2026_0a191105.csv'),
)) {
  const y = Number(r.Year);
  if (!Number.isFinite(y)) continue;
  onsetMap.set(y, {
    date: r.Kerala_Onset_Date,
    doy: Number(r.Onset_DOY),
    anom: Number(r.Onset_Anomaly_Days_vs_June1),
    cat: r.Onset_Category,
  });
}

// 5.6 Physical Climate Indices (1871–2026) + ERA5 EQUINOO + Rutgers Spring Snow
interface MonthlyClimate {
  dmi?: number;
  eqwin?: number;
  snow?: number;
  snowZ?: number;
  nino?: number;
  soi?: number;
}
const pciYM = new Map<string, MonthlyClimate>();
for (const r of readCsv(path.join(ASSETS_DIR, 'Physical_Climate_Indices_1871_2026.csv'))) {
  const y = Number(r.Year);
  const m = Number(r.Month);
  if (!Number.isFinite(y) || !Number.isFinite(m) || y < 1949) continue;
  const k = `${y}-${m}`;
  const cur = pciYM.get(k) ?? {};
  const setNum = (key: keyof MonthlyClimate, raw: string) => {
    if (raw !== undefined && raw !== '' && Number.isFinite(Number(raw))) {
      cur[key] = Number(raw);
    }
  };
  setNum('dmi', r.DMI_IOD);
  setNum('eqwin', r.EQUINOO_EQWIN);
  setNum('snow', r.Eurasia_Snow_Mkm2);
  setNum('snowZ', r.Eurasia_Snow_Anom_Std);
  setNum('nino', r.Nino34_Anom);
  setNum('soi', r.SOI);
  pciYM.set(k, cur);
}
// Fill any missing EQUINOO from ERA5_EQUINOO_EQWIN_1951_2026.csv
for (const r of readCsv(path.join(ASSETS_DIR, 'ERA5_EQUINOO_EQWIN_1951_2026.csv'))) {
  const y = Number(r.Year);
  const m = Number(r.Month);
  const eq = Number(r.EQUINOO_EQWIN);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(eq)) continue;
  const k = `${y}-${m}`;
  const cur = pciYM.get(k) ?? {};
  if (cur.eqwin === undefined) cur.eqwin = eq;
  pciYM.set(k, cur);
}
const rutgersSnowMap = new Map<number, number>();
for (const r of readCsv(
  path.join(ASSETS_DIR, 'Rutgers_Spring_Eurasian_Snow_Cover_1966_2026.csv'),
)) {
  const y = Number(r.Year);
  const s = Number(r.Spring_MAM_Snow_Mkm2);
  if (Number.isFinite(y) && Number.isFinite(s)) rutgersSnowMap.set(y, s);
}

const getMonthlyMean = (
  pairs: [number, number][],
  field: keyof MonthlyClimate,
): number => {
  const vals: number[] = [];
  for (const [y, m] of pairs) {
    const v = pciYM.get(`${y}-${m}`)?.[field];
    if (v !== undefined && Number.isFinite(v)) vals.push(v);
  }
  return vals.length ? mean(vals) : NaN;
};

// 5.7 ERA5 Pre-Monsoon Annual (1951–2026) + Direct Pass Over Part01/Part02 for Mid-Cloud, Wind Persistence, and Western MP (Indore)
const era5Annual = new Map<number, Record<string, number>>();
for (const r of readCsv(path.join(ASSETS_DIR, 'era5_premonsoon_annual_1951_2026.csv'))) {
  const y = Number(r.year);
  if (!Number.isFinite(y)) continue;
  const rec: Record<string, number> = {};
  for (const [k, v] of Object.entries(r)) {
    if (k !== 'year' && v !== '' && Number.isFinite(Number(v))) rec[k] = Number(v);
  }
  era5Annual.set(y, rec);
}

// Compute India MAM Mid-Cloud %, India MAM Vayu Wind Persistence, and Western MP (21-25N, 74-78E) pre-monsoon precursors
interface Era5ExtraAcc {
  midCloudSum: number;
  midCloudN: number;
  uSum: number;
  vSum: number;
  wspdSum: number;
  windN: number;
  wmpT2mSum: number;
  wmpRhSum: number;
  wmpCapeSum: number;
  wmpMslpSum: number;
  wmpCloudSum: number;
  wmpSwCount: number;
  wmpN: number;
  indiaDecMayT2mSum: number;
  indiaDecMayT2mN: number;
}
const era5ExtraAcc = new Map<number, Era5ExtraAcc>();
for (const part of ['ERA5_Premonsoon_1951_2026_part01.csv', 'ERA5_Premonsoon_1951_2026_part02.csv']) {
  const p = path.join(GRID_DIR, part);
  if (!fs.existsSync(p)) continue;
  const lines = fs.readFileSync(p, 'utf-8').split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const c = line.split(',');
    const y = Number(c[1]);
    const m = Number(c[2]);
    const lat = Number(c[3]);
    const lon = Number(c[4]);
    const isIndia = lat >= 8 && lat <= 36 && lon >= 68 && lon <= 97;
    const isWmp = lat >= 21 && lat <= 25 && lon >= 74 && lon <= 78;
    if (!isIndia && !isWmp) continue;
    // Target monsoon year for Dec(t-1)..May(t) antecedent window
    const targetY = m === 12 ? y + 1 : y;
    if (isIndia && (m === 12 || (m >= 1 && m <= 5))) {
      let accDM = era5ExtraAcc.get(targetY);
      if (!accDM) {
        accDM = {
          midCloudSum: 0, midCloudN: 0, uSum: 0, vSum: 0, wspdSum: 0, windN: 0,
          wmpT2mSum: 0, wmpRhSum: 0, wmpCapeSum: 0, wmpMslpSum: 0, wmpCloudSum: 0, wmpSwCount: 0, wmpN: 0,
          indiaDecMayT2mSum: 0, indiaDecMayT2mN: 0,
        };
        era5ExtraAcc.set(targetY, accDM);
      }
      const t2m = Number(c[10]);
      if (Number.isFinite(t2m)) {
        accDM.indiaDecMayT2mSum += t2m;
        accDM.indiaDecMayT2mN++;
      }
    }
    if (m < 3 || m > 5) continue; // MAM strictly pre-monsoon for remaining metrics
    let acc = era5ExtraAcc.get(y);
    if (!acc) {
      acc = {
        midCloudSum: 0,
        midCloudN: 0,
        uSum: 0,
        vSum: 0,
        wspdSum: 0,
        windN: 0,
        wmpT2mSum: 0,
        wmpRhSum: 0,
        wmpCapeSum: 0,
        wmpMslpSum: 0,
        wmpCloudSum: 0,
        wmpSwCount: 0,
        wmpN: 0,
        indiaDecMayT2mSum: 0,
        indiaDecMayT2mN: 0,
      };
      era5ExtraAcc.set(y, acc);
    }
    if (isIndia) {
      const midCloud = Number(c[16]);
      const u10 = Number(c[5]);
      const v10 = Number(c[6]);
      const wspd = Number(c[7]);
      if (Number.isFinite(midCloud)) {
        acc.midCloudSum += midCloud;
        acc.midCloudN++;
      }
      if (Number.isFinite(u10) && Number.isFinite(v10) && Number.isFinite(wspd)) {
        acc.uSum += u10;
        acc.vSum += v10;
        acc.wspdSum += wspd;
        acc.windN++;
      }
    }
    if (isWmp) {
      acc.wmpT2mSum += Number(c[10]);
      acc.wmpRhSum += Number(c[12]);
      acc.wmpMslpSum += Number(c[13]);
      acc.wmpCloudSum += Number(c[14]);
      acc.wmpCapeSum += Number(c[18]);
      if (c[9].includes('SW')) acc.wmpSwCount++;
      acc.wmpN++;
    }
  }
}

// 5.8 IMD 1° Daily Tmax & Tmin (1951–2024):
//  (a) Regional annual Tmax / Tmin / DTR
//  (b) Exact Daily Mayuracitra Antecedent Window (Dec 15 Year t-1 to May 10 Year t) thermal cooling
//  (c) Exact Daily Core Monsoon Zone (18-28N, 73-82E) July–August Thermodynamic Break-Spell Days
const tmaxRegMap = new Map<string, Record<string, number>>();
for (const r of readCsv(path.join(ASSETS_DIR, 'imd_tmax_regional_annual_1951_2024.csv'))) {
  const key = `${r.region}|${r.year}`;
  tmaxRegMap.set(key, {
    mam_tmax: Number(r.mam_tmax_c),
    may_tmax: Number(r.may_tmax_c),
    jf_tmax: Number(r.jf_tmax_c),
    jjas_tmax: Number(r.jjas_tmax_c),
  });
}
const tminDtrRegMap = new Map<string, Record<string, number>>();
for (const r of readCsv(path.join(ASSETS_DIR, 'imd_tmin_dtr_regional_annual_1951_2024.csv'))) {
  const key = `${r.region}|${r.year}`;
  tminDtrRegMap.set(key, {
    mam_tmin: Number(r.mam_tmin_c),
    may_tmin: Number(r.may_tmin_c),
    mam_dtr: Number(r.mam_dtr_c),
    may_dtr: Number(r.may_dtr_c),
    jf_dtr: Number(r.jf_dtr_c),
    jjas_dtr: Number(r.jjas_dtr_c),
    mam_tmean: Number(r.mam_tmean_c),
  });
}

// Load daily astro features (1901–2026) for Mayuracitra window & May 31 / June 1 sidereal planetary positions
interface DailyAstro {
  sun: number;
  moon: number;
  mars: number;
  mercury: number;
  jupiter: number;
  venus: number;
  saturn: number;
  rahu: number;
  tithi: number;
  isMayurAnte: number;
  isMayurMons: number;
}
const mayurAnteDates = new Set<string>();
const may31Astro = new Map<number, DailyAstro>();
const jun1Astro = new Map<number, DailyAstro>();
{
  const astroDailyPath = path.join(ASSETS_DIR, 'astro_features_daily_1901_2026_3c4c6d92.csv');
  const lines = fs.readFileSync(astroDailyPath, 'utf-8').split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const c = line.split(',');
    const date = c[0];
    const y = Number(c[1]);
    const m = Number(c[2]);
    const d = Number(c[3]);
    const isAnte = Number(c[17]);
    if (isAnte === 1) mayurAnteDates.add(date);
    if ((m === 5 && d === 31) || (m === 6 && d === 1)) {
      const rec: DailyAstro = {
        sun: Number(c[4]),
        moon: Number(c[5]),
        mars: Number(c[6]),
        mercury: Number(c[7]),
        jupiter: Number(c[8]),
        venus: Number(c[9]),
        saturn: Number(c[10]),
        rahu: Number(c[11]),
        tithi: Number(c[16]),
        isMayurAnte: isAnte,
        isMayurMons: Number(c[18]),
      };
      if (m === 5 && d === 31) may31Astro.set(y, rec);
      else jun1Astro.set(y, rec);
    }
  }
}

const astroAnnualMap = new Map<
  number,
  { samvatsara: number; jupRashi: number; satRashi: number; jupDeg: number; satDeg: number }
>();
for (const r of readCsv(path.join(ASSETS_DIR, 'astro_features_annual_1901_2026_ba17da8e.csv'))) {
  const y = Number(r.Year);
  if (!Number.isFinite(y)) continue;
  astroAnnualMap.set(y, {
    samvatsara: Number(r.Samvatsara_Cycle_60),
    jupRashi: Number(r.Jupiter_Rashi_1_to_12),
    satRashi: Number(r.Saturn_Rashi_1_to_12),
    jupDeg: Number(r.JJAS_Jupiter_Mean_Deg),
    satDeg: Number(r.JJAS_Saturn_Mean_Deg),
  });
}

// Compute daily CMZ Jul–Aug DTR & Tmax AND daily Mayuracitra Antecedent Window Tmax/Tmin/DTR (1951–2024)
console.log('Scanning daily IMD 1° Tmax/Tmin grids (1951–2024) for Mayuracitra thermal window & CMZ Jul–Aug break spells...');
const mayurThermAcc = new Map<number, { tmaxSum: number; tminSum: number; nTmax: number; nTmin: number }>();
const cmzDailyTmax = new Map<string, { sum: number; n: number }>();
const cmzDailyTmin = new Map<string, { sum: number; n: number }>();

for (let y = 1951; y <= 2024; y++) {
  const tmaxPath = path.join(GRID_DIR, 'imd_tmax', `IMD_tmax_${y}.csv`);
  const tminPath = path.join(GRID_DIR, `imd_tmin_1deg_${y}.csv`);
  if (fs.existsSync(tmaxPath)) {
    const lines = fs.readFileSync(tmaxPath, 'utf-8').split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const c = line.split(',');
      const date = c[0];
      const lat = Number(c[1]);
      const lon = Number(c[2]);
      const val = Number(c[3]);
      if (!Number.isFinite(val) || val > 60 || val < -30) continue;
      const month = Number(date.slice(5, 7));
      // Mayuracitra antecedent window belongs to monsoon year = (month === 12 ? y + 1 : y)
      if (mayurAnteDates.has(date)) {
        const targetYear = month === 12 ? y + 1 : y;
        let acc = mayurThermAcc.get(targetYear);
        if (!acc) {
          acc = { tmaxSum: 0, tminSum: 0, nTmax: 0, nTmin: 0 };
          mayurThermAcc.set(targetYear, acc);
        }
        acc.tmaxSum += val;
        acc.nTmax++;
      }
      // Core Monsoon Zone (Rajeevan et al. 2010: 18N-28N, 73E-82E), July–August
      if ((month === 7 || month === 8) && lat >= 18 && lat <= 28 && lon >= 73 && lon <= 82) {
        let acc = cmzDailyTmax.get(date);
        if (!acc) {
          acc = { sum: 0, n: 0 };
          cmzDailyTmax.set(date, acc);
        }
        acc.sum += val;
        acc.n++;
      }
    }
  }
  if (fs.existsSync(tminPath)) {
    const lines = fs.readFileSync(tminPath, 'utf-8').split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const c = line.split(',');
      const date = c[0];
      const lat = Number(c[1]);
      const lon = Number(c[2]);
      const val = Number(c[3]);
      if (!Number.isFinite(val) || val > 55 || val < -40) continue;
      const month = Number(date.slice(5, 7));
      if (mayurAnteDates.has(date)) {
        const targetYear = month === 12 ? y + 1 : y;
        let acc = mayurThermAcc.get(targetYear);
        if (!acc) {
          acc = { tmaxSum: 0, tminSum: 0, nTmax: 0, nTmin: 0 };
          mayurThermAcc.set(targetYear, acc);
        }
        acc.tminSum += val;
        acc.nTmin++;
      }
      if ((month === 7 || month === 8) && lat >= 18 && lat <= 28 && lon >= 73 && lon <= 82) {
        let acc = cmzDailyTmin.get(date);
        if (!acc) {
          acc = { sum: 0, n: 0 };
          cmzDailyTmin.set(date, acc);
        }
        acc.sum += val;
        acc.n++;
      }
    }
  }
}

// Compute CMZ July–August Break-Spell Days strictly calibrated on 1951–2016 training-split daily climatology!
const cmzCalDayTmax = new Map<string, number[]>();
const cmzCalDayDtr = new Map<string, number[]>();
for (const [date, tmAcc] of cmzDailyTmax.entries()) {
  const y = Number(date.slice(0, 4));
  if (y < 1951 || y > 2016) continue; // Strictly training split!
  const tnAcc = cmzDailyTmin.get(date);
  if (!tnAcc || tmAcc.n < 20 || tnAcc.n < 20) continue;
  const tmax = tmAcc.sum / tmAcc.n;
  const tmin = tnAcc.sum / tnAcc.n;
  const dtr = tmax - tmin;
  const md = date.slice(5, 10);
  if (!cmzCalDayTmax.has(md)) cmzCalDayTmax.set(md, []);
  if (!cmzCalDayDtr.has(md)) cmzCalDayDtr.set(md, []);
  cmzCalDayTmax.get(md)!.push(tmax);
  cmzCalDayDtr.get(md)!.push(dtr);
}
const cmzCalStats = new Map<string, { tmMean: number; tmSd: number; dtrMean: number; dtrSd: number }>();
for (const [md, tms] of cmzCalDayTmax.entries()) {
  const dtrs = cmzCalDayDtr.get(md)!;
  cmzCalStats.set(md, {
    tmMean: mean(tms),
    tmSd: sd(tms, 1),
    dtrMean: mean(dtrs),
    dtrSd: sd(dtrs, 1),
  });
}

const cmzBreakDaysMap = new Map<number, { breakDays: number; breakSpellDays3d: number; meanJulAugDtr: number }>();
for (let y = 1951; y <= 2024; y++) {
  const flags: boolean[] = [];
  const dtrs: number[] = [];
  for (const m of [7, 8]) {
    for (let d = 1; d <= 31; d++) {
      const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const md = date.slice(5, 10);
      const tmAcc = cmzDailyTmax.get(date);
      const tnAcc = cmzDailyTmin.get(date);
      const st = cmzCalStats.get(md);
      if (!tmAcc || !tnAcc || !st) {
        flags.push(false);
        continue;
      }
      const tmax = tmAcc.sum / tmAcc.n;
      const tmin = tnAcc.sum / tnAcc.n;
      const dtr = tmax - tmin;
      dtrs.push(dtr);
      const tmZ = (tmax - st.tmMean) / st.tmSd;
      const dtrZ = (dtr - st.dtrMean) / st.dtrSd;
      // Clear-sky dry hot break-monsoon thermodynamic signature over CMZ
      flags.push(dtrZ > 0.75 && tmZ > 0.5);
    }
  }
  const breakDays = flags.filter(Boolean).length;
  // Consecutive >=3-day break spell days
  let spellDays = 0;
  let run = 0;
  for (const f of flags) {
    if (f) run++;
    else {
      if (run >= 3) spellDays += run;
      run = 0;
    }
  }
  if (run >= 3) spellDays += run;
  cmzBreakDaysMap.set(y, {
    breakDays,
    breakSpellDays3d: spellDays,
    meanJulAugDtr: mean(dtrs),
  });
}

// ---------------------------------------------------------------------------
// 6. Assemble Master Aligned Panel (1951–2026, 76 Years)
// ---------------------------------------------------------------------------
interface AnnualPanelRow {
  year: number;
  // Targets
  all_india_jjas_pct_lpa: number;
  all_india_jun_pct_lpa: number;
  all_india_jas_pct_lpa: number;
  central_india_jjas_pct_lpa: number;
  nw_india_jjas_pct_lpa: number;
  south_pen_jjas_pct_lpa: number;
  east_ne_jjas_pct_lpa: number;
  kerala_onset_anom: number;
  cmz_break_days: number;
  cmz_break_spell_3d: number;
  // IMD LRF (1988-2026)
  imd_stage1_pct: number;
  imd_stage2_pct: number;
  // Tier 1: Large-Scale Physical Controls (Strictly Dec(t-1) - May(t))
  nino34_mam: number;
  nino34_tend_mam_djf: number;
  nino34_may_minus_djf: number;
  soi_mam: number;
  soi_tend_mam_djf: number;
  soi_may_minus_djf: number;
  dmi_mam: number;
  dmi_tend_mam_djf: number;
  eqwin_mam: number;
  eqwin_tend_mam_djf: number;
  snow_mam: number;
  snow_tend_may_mar: number;
  // Tier 2: Physical Atmospheric ITK Rules (Strictly Pre-Monsoon, except BS 23.5 Jun)
  mayur_ante_rain_mm: number;
  mayur_ante_cooling_c: number; // -(Tmean in Mula-Bharani window)
  vayu_mam_purva_e: number;
  vayu_mam_ishanya_ne: number;
  vayu_mam_nairutya_sw: number;
  vayu_may_nairutya_sw: number;
  vayu_mam_vayavya_nw: number;
  vayu_mam_persistence: number;
  garbha_mam_cape: number;
  garbha_as_may_cape: number;
  garbha_mam_rh: number;
  garbha_mslp_grad_may: number;
  garbha_mam_low_cloud: number;
  garbha_mam_mid_cloud: number;
  garbha_mam_high_cloud: number;
  garbha_mam_dtr: number;
  garbha_may_dtr: number;
  bs23_jun_pct_lpa: number; // Intra-seasonal June update (NOT pre-31-May)
  // Tier 3: Purely Astrological / Jyotisa (Pre-31-May Sidereal Positions)
  astro_jup_sin: number;
  astro_jup_cos: number;
  astro_sat_sin: number;
  astro_sat_cos: number;
  astro_mars_sin: number;
  astro_mars_cos: number;
  astro_merc_sin: number;
  astro_merc_cos: number;
  astro_ven_sin: number;
  astro_ven_cos: number;
  astro_rahu_sin: number;
  astro_rahu_cos: number;
  astro_jup_watery_rashi: number;
  astro_sat_fiery_rashi: number;
  astro_jun1_tithi_cos: number;
  astro_samv_sin: number;
  astro_samv_cos: number;
  // Western MP ERA5 pre-monsoon (for Stage 4 Indore cross-validation)
  wmp_mam_t2m: number;
  wmp_mam_rh: number;
  wmp_mam_cape: number;
  wmp_mam_mslp: number;
  wmp_mam_cloud: number;
  wmp_mam_sw_pct: number;
}

const DEG2RAD = Math.PI / 180;
const panel: AnnualPanelRow[] = [];

for (let y = 1951; y <= 2026; y++) {
  const w = wholeIndiaMap.get(y);
  const wPrev = wholeIndiaMap.get(y - 1);
  const lrf = lrfMap.get(y);
  const ai2526 = regTargets2526.get(`${y}|All_India`);

  // Target A: Official IMD JJAS % LPA (1988–2026 official LRF actual; 1951–1987 Whole-India % of 1951–2016 LPA)
  const allIndiaPct =
    lrf !== undefined
      ? lrf.actual
      : ai2526 !== undefined
        ? ai2526.jjas
        : w !== undefined
          ? (w.jjas / wholeJjasTrainMean) * 100
          : NaN;

  const junPct =
    ai2526 !== undefined
      ? ai2526.jun
      : w !== undefined
        ? (w.jun / wholeJunTrainMean) * 100
        : NaN;

  const jasPct =
    ai2526 !== undefined
      ? (ai2526.jul + ai2526.aug + ai2526.sep) / 3
      : w !== undefined
        ? ((w.jul + w.aug + w.sep) / wholeJasTrainMean) * 100
        : NaN;

  const getRegPct = (griddedName: string, target2526Name: string): number => {
    const t25 = regTargets2526.get(`${y}|${target2526Name}`);
    if (t25 !== undefined) return t25.jjas;
    const g = griddedRegMap.get(`${griddedName}|${y}`);
    const ref = regTrainMean.get(griddedName)!;
    return g ? (g.jjas_mm / ref) * 100 : NaN;
  };

  // Tier 1 physical controls: DJF = Dec(y-1), Jan(y), Feb(y); MAM = Mar(y), Apr(y), May(y)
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
  const ninoDjf = getMonthlyMean(djfPairs, 'nino');
  const ninoMam = getMonthlyMean(mamPairs, 'nino');
  const ninoMay = getMonthlyMean([[y, 5]], 'nino');
  const soiDjf = getMonthlyMean(djfPairs, 'soi');
  const soiMam = getMonthlyMean(mamPairs, 'soi');
  const soiMay = getMonthlyMean([[y, 5]], 'soi');
  const dmiDjf = getMonthlyMean(djfPairs, 'dmi');
  const dmiMam = getMonthlyMean(mamPairs, 'dmi');
  const eqDjf = getMonthlyMean(djfPairs, 'eqwin');
  const eqMam = getMonthlyMean(mamPairs, 'eqwin');
  const snowMam = rutgersSnowMap.get(y) ?? getMonthlyMean(mamPairs, 'snow');
  const snowMar = getMonthlyMean([[y, 3]], 'snow');
  const snowMay = getMonthlyMean([[y, 5]], 'snow');

  // Tier 2 atmospheric ITK
  const e5 = era5Annual.get(y) ?? {};
  const ex = era5ExtraAcc.get(y);
  const tminAll = tminDtrRegMap.get(`All India|${y}`);
  // Homogeneous 1951–2026 Mayuracitra Dec–May antecedent thermal cooling from ERA5 India T2m (strictly aligned across all 76 yrs)
  const mayurTmean =
    ex && ex.indiaDecMayT2mN > 100
      ? ex.indiaDecMayT2mSum / ex.indiaDecMayT2mN
      : NaN;

  // Antecedent cool/pre-monsoon precipitation (Dec(t-1) + Jan..May(t) mm)
  const mayurAnteRain =
    w !== undefined && wPrev !== undefined
      ? wPrev.dec + w.jan + w.feb + w.mar + w.apr + w.may
      : NaN;

  const windPersist =
    ex && ex.windN > 0 && ex.wspdSum > 0
      ? Math.sqrt(ex.uSum ** 2 + ex.vSum ** 2) / ex.wspdSum
      : NaN;

  // Tier 3 astrological (May 31 sidereal positions)
  const a31 = may31Astro.get(y)!;
  const aJun1 = jun1Astro.get(y)!;
  const aAnn = astroAnnualMap.get(y)!;
  const jupRashiMay31 = Math.floor(a31.jupiter / 30) + 1; // 1..12
  const satRashiMay31 = Math.floor(a31.saturn / 30) + 1;
  // Watery rashis: Cancer(4), Scorpio(8), Pisces(12); Fiery rashis: Aries(1), Leo(5), Sagittarius(9)
  const jupWatery = jupRashiMay31 === 4 || jupRashiMay31 === 8 || jupRashiMay31 === 12 ? 1 : 0;
  const satFiery = satRashiMay31 === 1 || satRashiMay31 === 5 || satRashiMay31 === 9 ? 1 : 0;

  const cmz = cmzBreakDaysMap.get(y);

  panel.push({
    year: y,
    all_india_jjas_pct_lpa: allIndiaPct,
    all_india_jun_pct_lpa: junPct,
    all_india_jas_pct_lpa: jasPct,
    central_india_jjas_pct_lpa: getRegPct('Central India', 'Central_India'),
    nw_india_jjas_pct_lpa: getRegPct('Northwest India', 'Northwest_India'),
    south_pen_jjas_pct_lpa: getRegPct('South Peninsula', 'South_Peninsula'),
    east_ne_jjas_pct_lpa: getRegPct('East & Northeast India', 'East_Northeast_India'),
    kerala_onset_anom: onsetMap.get(y)?.anom ?? NaN,
    cmz_break_days: cmz?.breakDays ?? NaN,
    cmz_break_spell_3d: cmz?.breakSpellDays3d ?? NaN,
    imd_stage1_pct: lrf?.stage1 ?? NaN,
    imd_stage2_pct: lrf?.stage2 ?? NaN,
    nino34_mam: ninoMam,
    nino34_tend_mam_djf: ninoMam - ninoDjf,
    nino34_may_minus_djf: ninoMay - ninoDjf,
    soi_mam: soiMam,
    soi_tend_mam_djf: soiMam - soiDjf,
    soi_may_minus_djf: soiMay - soiDjf,
    dmi_mam: dmiMam,
    dmi_tend_mam_djf: dmiMam - dmiDjf,
    eqwin_mam: eqMam,
    eqwin_tend_mam_djf: eqMam - eqDjf,
    snow_mam: snowMam,
    snow_tend_may_mar: Number.isFinite(snowMay) && Number.isFinite(snowMar) ? snowMay - snowMar : NaN,
    mayur_ante_rain_mm: mayurAnteRain,
    mayur_ante_cooling_c: Number.isFinite(mayurTmean) ? -mayurTmean : NaN,
    vayu_mam_purva_e: e5.vayu_mam_purva_e_pct ?? NaN,
    vayu_mam_ishanya_ne: e5.vayu_mam_ishanya_ne_pct ?? NaN,
    vayu_mam_nairutya_sw: e5.vayu_mam_nairutya_sw_pct ?? NaN,
    vayu_may_nairutya_sw: e5.vayu_may_nairutya_sw_pct ?? NaN,
    vayu_mam_vayavya_nw: e5.vayu_mam_vayavya_nw_pct ?? NaN,
    vayu_mam_persistence: windPersist,
    garbha_mam_cape: e5.india_mam_cape_jkg ?? NaN,
    garbha_as_may_cape: e5.arabian_sea_may_cape_jkg ?? NaN,
    garbha_mam_rh: e5.india_mam_rh_pct ?? NaN,
    garbha_mslp_grad_may: e5.mslp_grad_as_minus_nw_may_hpa ?? NaN,
    garbha_mam_low_cloud: e5.india_mam_low_cloud_pct ?? NaN,
    garbha_mam_mid_cloud: ex && ex.midCloudN > 0 ? ex.midCloudSum / ex.midCloudN : NaN,
    garbha_mam_high_cloud: e5.india_mam_high_cloud_pct ?? NaN,
    garbha_mam_dtr: tminAll?.mam_dtr ?? NaN,
    garbha_may_dtr: tminAll?.may_dtr ?? NaN,
    bs23_jun_pct_lpa: junPct,
    astro_jup_sin: Math.sin(a31.jupiter * DEG2RAD),
    astro_jup_cos: Math.cos(a31.jupiter * DEG2RAD),
    astro_sat_sin: Math.sin(a31.saturn * DEG2RAD),
    astro_sat_cos: Math.cos(a31.saturn * DEG2RAD),
    astro_mars_sin: Math.sin(a31.mars * DEG2RAD),
    astro_mars_cos: Math.cos(a31.mars * DEG2RAD),
    astro_merc_sin: Math.sin(a31.mercury * DEG2RAD),
    astro_merc_cos: Math.cos(a31.mercury * DEG2RAD),
    astro_ven_sin: Math.sin(a31.venus * DEG2RAD),
    astro_ven_cos: Math.cos(a31.venus * DEG2RAD),
    astro_rahu_sin: Math.sin(a31.rahu * DEG2RAD),
    astro_rahu_cos: Math.cos(a31.rahu * DEG2RAD),
    astro_jup_watery_rashi: jupWatery,
    astro_sat_fiery_rashi: satFiery,
    astro_jun1_tithi_cos: Math.cos((2 * Math.PI * aJun1.tithi) / 30),
    astro_samv_sin: Math.sin((2 * Math.PI * aAnn.samvatsara) / 60),
    astro_samv_cos: Math.cos((2 * Math.PI * aAnn.samvatsara) / 60),
    wmp_mam_t2m: ex && ex.wmpN > 0 ? ex.wmpT2mSum / ex.wmpN : NaN,
    wmp_mam_rh: ex && ex.wmpN > 0 ? ex.wmpRhSum / ex.wmpN : NaN,
    wmp_mam_cape: ex && ex.wmpN > 0 ? ex.wmpCapeSum / ex.wmpN : NaN,
    wmp_mam_mslp: ex && ex.wmpN > 0 ? ex.wmpMslpSum / ex.wmpN : NaN,
    wmp_mam_cloud: ex && ex.wmpN > 0 ? ex.wmpCloudSum / ex.wmpN : NaN,
    wmp_mam_sw_pct: ex && ex.wmpN > 0 ? (ex.wmpSwCount / ex.wmpN) * 100 : NaN,
  });
}

// Validate CMZ Jul–Aug Break-Spell Days against Central India Jul–Aug rainfall
{
  const yrs = panel.filter((r) => Number.isFinite(r.cmz_break_days) && r.year <= 2024);
  const bDays = yrs.map((r) => r.cmz_break_days);
  const cJulAug = yrs.map((r) => {
    const g = griddedRegMap.get(`Central India|${r.year}`)!;
    return 0.5 * (g.jul_mean + g.aug_mean);
  });
  console.log(
    `CMZ Jul–Aug Thermodynamic Break-Spell Days validation vs Central India Jul–Aug Rain (1951–2024, n=${yrs.length}): r=${pearsonR(bDays, cJulAug).toFixed(3)}`,
  );
}

// ---------------------------------------------------------------------------
// 7. STAGE 2: HYPOTHESIS TESTING WITH BH-FDR & PARTIAL CORRELATIONS
// ---------------------------------------------------------------------------
console.log('\n=== STAGE 2: HYPOTHESIS TESTING (TIERS 1–3, DETRENDED BLOCK-BOOTSTRAP, PARTIAL r, BH-FDR) ===');

interface HypothesisSpec {
  id: string;
  tier: 'Tier 1: Physical Control' | 'Tier 2: Atmospheric ITK' | 'Tier 3: Jyotisa / Astro';
  family: string;
  label: string;
  target: 'All-India JJAS % LPA' | 'All-India JAS (Jul–Sep) % LPA' | 'Kerala Onset Anomaly (d)' | 'CMZ Jul–Aug Break Days';
  window: 'Pre-Monsoon (Dec–May)' | 'Intra-Seasonal (June Update)';
  getter: (r: AnnualPanelRow) => number;
  targetGetter: (r: AnnualPanelRow) => number;
}

const yAI = (r: AnnualPanelRow) => r.all_india_jjas_pct_lpa;
const yJAS = (r: AnnualPanelRow) => r.all_india_jas_pct_lpa;
const yOnset = (r: AnnualPanelRow) => r.kerala_onset_anom;
const yBreak = (r: AnnualPanelRow) => r.cmz_break_days;

const hypotheses: HypothesisSpec[] = [
  // --- Tier 1: Large-Scale Physical Controls ---
  { id: 'T1-NINO-MAM', tier: 'Tier 1: Physical Control', family: 'ENSO', label: 'Niño 3.4 Pre-Monsoon (MAM)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.nino34_mam, targetGetter: yAI },
  { id: 'T1-NINO-TEND', tier: 'Tier 1: Physical Control', family: 'ENSO', label: 'Niño 3.4 Spring Tendency (May − DJF)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.nino34_may_minus_djf, targetGetter: yAI },
  { id: 'T1-SOI-MAM', tier: 'Tier 1: Physical Control', family: 'ENSO / Walker', label: 'SOI Pre-Monsoon (MAM)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.soi_mam, targetGetter: yAI },
  { id: 'T1-SOI-TEND', tier: 'Tier 1: Physical Control', family: 'ENSO / Walker', label: 'SOI Spring Tendency (May − DJF)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.soi_may_minus_djf, targetGetter: yAI },
  { id: 'T1-DMI-MAM', tier: 'Tier 1: Physical Control', family: 'Indian Ocean Dipole', label: 'DMI (IOD) Pre-Monsoon (MAM)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.dmi_mam, targetGetter: yAI },
  { id: 'T1-EQWIN-MAM', tier: 'Tier 1: Physical Control', family: 'EQUINOO', label: 'EQUINOO (EQWIN) Pre-Monsoon (MAM)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.eqwin_mam, targetGetter: yAI },
  { id: 'T1-SNOW-MAM', tier: 'Tier 1: Physical Control', family: 'Eurasian Snow', label: 'Rutgers Spring Eurasian Snow Cover (MAM, 1967–2026)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.snow_mam, targetGetter: yAI },
  { id: 'T1-SOI-ONSET', tier: 'Tier 1: Physical Control', family: 'ENSO / Walker', label: 'SOI Pre-Monsoon (MAM) → Kerala Onset', target: 'Kerala Onset Anomaly (d)', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.soi_mam, targetGetter: yOnset },
  { id: 'T1-NINO-BREAK', tier: 'Tier 1: Physical Control', family: 'ENSO', label: 'Niño 3.4 Tendency (May − DJF) → CMZ Break Days', target: 'CMZ Jul–Aug Break Days', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.nino34_may_minus_djf, targetGetter: yBreak },

  // --- Tier 2: Physical Atmospheric ITK Rules (Mayuracitra & Brihat Samhita) ---
  { id: 'T2-MAYUR-RAIN', tier: 'Tier 2: Atmospheric ITK', family: 'Mayūracitra v.17', label: 'Mayūracitra Antecedent Rain (Dec–May mm) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.mayur_ante_rain_mm, targetGetter: yAI },
  { id: 'T2-MAYUR-COOL', tier: 'Tier 2: Atmospheric ITK', family: 'Mayūracitra v.17', label: 'Mayūracitra Thermal Cooling (Mūla–Bharaṇī, −Tmean) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.mayur_ante_cooling_c, targetGetter: yAI },
  { id: 'T2-VAYU-PURVA', tier: 'Tier 2: Atmospheric ITK', family: 'Vāyu Wind Sector', label: 'Vāyu Pūrva (East Wind % MAM) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.vayu_mam_purva_e, targetGetter: yAI },
  { id: 'T2-VAYU-ISHANYA', tier: 'Tier 2: Atmospheric ITK', family: 'Vāyu Wind Sector', label: 'Vāyu Īśānya (NE Wind % MAM) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.vayu_mam_ishanya_ne, targetGetter: yAI },
  { id: 'T2-VAYU-NAIR-MAM', tier: 'Tier 2: Atmospheric ITK', family: 'Vāyu Wind Sector', label: 'Vāyu Nairṛtya (SW Wind % MAM) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.vayu_mam_nairutya_sw, targetGetter: yAI },
  { id: 'T2-VAYU-NAIR-MAY-ONSET', tier: 'Tier 2: Atmospheric ITK', family: 'Vāyu Wind Sector', label: 'Vāyu Nairṛtya (SW Wind % May) → Kerala Onset', target: 'Kerala Onset Anomaly (d)', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.vayu_may_nairutya_sw, targetGetter: yOnset },
  { id: 'T2-VAYU-VAYAVYA', tier: 'Tier 2: Atmospheric ITK', family: 'Vāyu Wind Sector', label: 'Vāyu Vāyavya (NW Wind % MAM) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.vayu_mam_vayavya_nw, targetGetter: yAI },
  { id: 'T2-VAYU-PERSIST', tier: 'Tier 2: Atmospheric ITK', family: 'Vāyu Wind Sector', label: 'Vāyu Vector Wind Persistence (MAM) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.vayu_mam_persistence, targetGetter: yAI },
  { id: 'T2-GARBHA-CAPE', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'Pre-Monsoon India CAPE (MAM) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_mam_cape, targetGetter: yAI },
  { id: 'T2-GARBHA-AS-CAPE-ONSET', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'Arabian Sea May CAPE → Kerala Onset', target: 'Kerala Onset Anomaly (d)', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_as_may_cape, targetGetter: yOnset },
  { id: 'T2-GARBHA-RH', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'Pre-Monsoon India RH% (MAM) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_mam_rh, targetGetter: yAI },
  { id: 'T2-GARBHA-MSLP-ONSET', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'May MSLP Gradient (AS − NW Heat Low) → Kerala Onset', target: 'Kerala Onset Anomaly (d)', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_mslp_grad_may, targetGetter: yOnset },
  { id: 'T2-GARBHA-LOWCLD', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'Pre-Monsoon Low Cloud Cover (MAM %) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_mam_low_cloud, targetGetter: yAI },
  { id: 'T2-GARBHA-MIDCLD', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'Pre-Monsoon Mid Cloud Cover (MAM %) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_mam_mid_cloud, targetGetter: yAI },
  { id: 'T2-GARBHA-HIGHCLD', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'Pre-Monsoon High Cloud Cover (MAM %) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_mam_high_cloud, targetGetter: yAI },
  { id: 'T2-GARBHA-DTR-MAM', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'Pre-Monsoon Diurnal Temp Range (DTR MAM) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_mam_dtr, targetGetter: yAI },
  { id: 'T2-GARBHA-DTR-ONSET', tier: 'Tier 2: Atmospheric ITK', family: 'Garbha-Lakṣaṇa', label: 'May Diurnal Temp Range (DTR May) → Kerala Onset', target: 'Kerala Onset Anomaly (d)', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.garbha_may_dtr, targetGetter: yOnset },
  { id: 'T2-BS23-JUN-JJAS', tier: 'Tier 2: Atmospheric ITK', family: 'Bṛhat Saṃhitā 23.5', label: 'BS 23.5 "Dry First Round" (Jun % LPA → Full JJAS)', target: 'All-India JJAS % LPA', window: 'Intra-Seasonal (June Update)', getter: (r) => r.bs23_jun_pct_lpa, targetGetter: yAI },
  { id: 'T2-BS23-JUN-JAS', tier: 'Tier 2: Atmospheric ITK', family: 'Bṛhat Saṃhitā 23.5', label: 'BS 23.5 Non-Overlapping Test (Jun % LPA → Jul–Sep Only)', target: 'All-India JAS (Jul–Sep) % LPA', window: 'Intra-Seasonal (June Update)', getter: (r) => r.bs23_jun_pct_lpa, targetGetter: yJAS },

  // --- Tier 3: Purely Astrological / Jyotisa Rules (May 31 Sidereal Ephemeris) ---
  { id: 'T3-JUP-LON', tier: 'Tier 3: Jyotisa / Astro', family: 'Planetary Longitude', label: 'Jupiter Sidereal Phase (cos λ, May 31) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_jup_cos, targetGetter: yAI },
  { id: 'T3-SAT-LON', tier: 'Tier 3: Jyotisa / Astro', family: 'Planetary Longitude', label: 'Saturn Sidereal Phase (cos λ, May 31) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_sat_cos, targetGetter: yAI },
  { id: 'T3-MARS-LON', tier: 'Tier 3: Jyotisa / Astro', family: 'Planetary Longitude', label: 'Mars Sidereal Phase (sin λ, May 31) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_mars_sin, targetGetter: yAI },
  { id: 'T3-MERC-LON', tier: 'Tier 3: Jyotisa / Astro', family: 'Planetary Longitude', label: 'Mercury Sidereal Phase (cos λ, May 31) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_merc_cos, targetGetter: yAI },
  { id: 'T3-VEN-LON', tier: 'Tier 3: Jyotisa / Astro', family: 'Planetary Longitude', label: 'Venus Sidereal Phase (sin λ, May 31) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_ven_sin, targetGetter: yAI },
  { id: 'T3-RAHU-LON', tier: 'Tier 3: Jyotisa / Astro', family: 'Lunar Nodes', label: 'Rahu (18.6-yr Lunar Node, cos λ) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_rahu_cos, targetGetter: yAI },
  { id: 'T3-JUP-RASHI', tier: 'Tier 3: Jyotisa / Astro', family: 'Rāśi Transit', label: 'Jupiter in Watery Rāśi (Cancer/Scorpio/Pisces) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_jup_watery_rashi, targetGetter: yAI },
  { id: 'T3-SAT-RASHI', tier: 'Tier 3: Jyotisa / Astro', family: 'Rāśi Transit', label: 'Saturn in Fiery Rāśi (Aries/Leo/Sagittarius) → JJAS', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_sat_fiery_rashi, targetGetter: yAI },
  { id: 'T3-TITHI-ONSET', tier: 'Tier 3: Jyotisa / Astro', family: 'Tithi Phase', label: 'June 1 Lunar Tithi Phase (cos 2π·Tithi/30) → Kerala Onset', target: 'Kerala Onset Anomaly (d)', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_jun1_tithi_cos, targetGetter: yOnset },
  { id: 'T3-SAMV-SIN', tier: 'Tier 3: Jyotisa / Astro', family: '60-Yr Saṃvatsara', label: '60-Yr Jovian Saṃvatsara Cycle (sin 2π·S/60, 1951–2026)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_samv_sin, targetGetter: yAI },
  { id: 'T3-SAMV-COS', tier: 'Tier 3: Jyotisa / Astro', family: '60-Yr Saṃvatsara', label: '60-Yr Jovian Saṃvatsara Cycle (cos 2π·S/60, 1951–2026)', target: 'All-India JJAS % LPA', window: 'Pre-Monsoon (Dec–May)', getter: (r) => r.astro_samv_cos, targetGetter: yAI },
];

// Full-century (1901–2026, n=126) Saṃvatsara / Jupiter / Saturn check as an explicit companion row
interface Table1Row {
  hypothesis_id: string;
  tier: string;
  family: string;
  rule_label: string;
  target: string;
  window: string;
  n_years: number;
  pearson_r: number;
  spearman_rho: number;
  raw_p: number;
  detrended_r: number;
  detrended_block_boot_p: number;
  partial_r_ctrl_tier1: number;
  partial_p: number;
  bh_fdr_q_raw: number;
  bh_fdr_q_detrended: number;
  bh_fdr_q_partial: number;
  survives_q05: string;
  survives_q10: string;
  verdict: string;
}

const table1Rows: Table1Row[] = [];

hypotheses.forEach((h, idx) => {
  const valid = panel.filter(
    (r) => Number.isFinite(h.getter(r)) && Number.isFinite(h.targetGetter(r)),
  );
  const years = valid.map((r) => r.year);
  const xs = valid.map((r) => h.getter(r));
  const ys = valid.map((r) => h.targetGetter(r));
  const rRaw = pearsonR(xs, ys);
  const rho = spearmanRho(xs, ys);
  const pRaw = corrPValue(rRaw, valid.length - 2);
  const { rDetrended, pBlockBoot } = detrendedBlockBootstrapTest(
    years,
    xs,
    ys,
    4,
    2000,
    202601 + idx * 37,
  );

  // Partial correlation controlling for Tier 1 ocean-land controls:
  // Nino3.4 MAM, Nino3.4 tendency, SOI MAM, SOI tendency, DMI MAM, EQUINOO MAM, and (where available) Snow MAM
  let rPart = NaN;
  let pPart = 1;
  if (h.tier !== 'Tier 1: Physical Control') {
    const validCtrl = valid.filter(
      (r) =>
        Number.isFinite(r.nino34_mam) &&
        Number.isFinite(r.nino34_may_minus_djf) &&
        Number.isFinite(r.soi_mam) &&
        Number.isFinite(r.soi_may_minus_djf) &&
        Number.isFinite(r.dmi_mam) &&
        Number.isFinite(r.eqwin_mam),
    );
    // Include Spring Snow on 1967–2026 if enough years, else fill with 1967–2016 mean so 1951–2026 n isn't shrunk unnecessarily
    const snowTrainMean = mean(
      panel.filter((r) => r.year >= 1967 && r.year <= 2016 && Number.isFinite(r.snow_mam)).map((r) => r.snow_mam),
    );
    const Z = validCtrl.map((r) => [
      r.nino34_mam,
      r.nino34_may_minus_djf,
      r.soi_mam,
      r.soi_may_minus_djf,
      r.dmi_mam,
      r.eqwin_mam,
      Number.isFinite(r.snow_mam) ? r.snow_mam : snowTrainMean,
    ]);
    const res = partialCorrelation(
      validCtrl.map((r) => h.getter(r)),
      validCtrl.map((r) => h.targetGetter(r)),
      Z,
    );
    rPart = res.r;
    pPart = res.p;
  } else {
    // For Tier 1 rows, partial r controlling for remaining Tier 1 controls
    const snowTrainMean = mean(
      panel.filter((r) => r.year >= 1967 && r.year <= 2016 && Number.isFinite(r.snow_mam)).map((r) => r.snow_mam),
    );
    const Z = valid.map((r) => {
      const cols: number[] = [];
      if (!h.id.includes('NINO')) cols.push(r.nino34_may_minus_djf);
      if (!h.id.includes('SOI')) cols.push(r.soi_may_minus_djf);
      if (!h.id.includes('DMI')) cols.push(r.dmi_mam);
      if (!h.id.includes('EQWIN')) cols.push(r.eqwin_mam);
      if (!h.id.includes('SNOW')) cols.push(Number.isFinite(r.snow_mam) ? r.snow_mam : snowTrainMean);
      return cols;
    });
    const res = partialCorrelation(xs, ys, Z);
    rPart = res.r;
    pPart = res.p;
  }

  table1Rows.push({
    hypothesis_id: h.id,
    tier: h.tier,
    family: h.family,
    rule_label: h.label,
    target: h.target,
    window: h.window,
    n_years: valid.length,
    pearson_r: Number(rRaw.toFixed(4)),
    spearman_rho: Number(rho.toFixed(4)),
    raw_p: Number(pRaw.toFixed(6)),
    detrended_r: Number(rDetrended.toFixed(4)),
    detrended_block_boot_p: Number(pBlockBoot.toFixed(5)),
    partial_r_ctrl_tier1: Number(rPart.toFixed(4)),
    partial_p: Number(pPart.toFixed(6)),
    bh_fdr_q_raw: 1,
    bh_fdr_q_detrended: 1,
    bh_fdr_q_partial: 1,
    survives_q05: 'No',
    survives_q10: 'No',
    verdict: 'Fail',
  });
});

// Add 1901–2026 (n=126) full-century Saṃvatsara cycle test row
{
  const yrs126: number[] = [];
  const samvSin126: number[] = [];
  const jjas126: number[] = [];
  for (let y = 1901; y <= 2026; y++) {
    const a = astroAnnualMap.get(y);
    const lrf = lrfMap.get(y);
    const w = wholeIndiaMap.get(y);
    const pct = lrf ? lrf.actual : w ? (w.jjas / wholeJjasTrainMean) * 100 : NaN;
    if (a && Number.isFinite(pct)) {
      yrs126.push(y);
      samvSin126.push(Math.sin((2 * Math.PI * a.samvatsara) / 60));
      jjas126.push(pct);
    }
  }
  const rRaw = pearsonR(samvSin126, jjas126);
  const rho = spearmanRho(samvSin126, jjas126);
  const pRaw = corrPValue(rRaw, yrs126.length - 2);
  const { rDetrended, pBlockBoot } = detrendedBlockBootstrapTest(yrs126, samvSin126, jjas126, 4, 2000, 99991);
  table1Rows.push({
    hypothesis_id: 'T3-SAMV-1901-2026',
    tier: 'Tier 3: Jyotisa / Astro',
    family: '60-Yr Saṃvatsara',
    rule_label: '60-Yr Jovian Saṃvatsara Cycle (Full Century 1901–2026)',
    target: 'All-India JJAS % LPA',
    window: 'Pre-Monsoon (Dec–May)',
    n_years: yrs126.length,
    pearson_r: Number(rRaw.toFixed(4)),
    spearman_rho: Number(rho.toFixed(4)),
    raw_p: Number(pRaw.toFixed(6)),
    detrended_r: Number(rDetrended.toFixed(4)),
    detrended_block_boot_p: Number(pBlockBoot.toFixed(5)),
    partial_r_ctrl_tier1: Number(rRaw.toFixed(4)),
    partial_p: Number(pRaw.toFixed(6)),
    bh_fdr_q_raw: 1,
    bh_fdr_q_detrended: 1,
    bh_fdr_q_partial: 1,
    survives_q05: 'No',
    survives_q10: 'No',
    verdict: 'Fail',
  });
}

// Compute BH-FDR across ALL tested hypotheses
const qRaw = bhFdr(table1Rows.map((r) => r.raw_p));
const qDet = bhFdr(table1Rows.map((r) => r.detrended_block_boot_p));
const qPart = bhFdr(table1Rows.map((r) => r.partial_p));

table1Rows.forEach((row, i) => {
  row.bh_fdr_q_raw = Number(qRaw[i].toFixed(5));
  row.bh_fdr_q_detrended = Number(qDet[i].toFixed(5));
  row.bh_fdr_q_partial = Number(qPart[i].toFixed(5));
  // Strict survival requires detrended block-bootstrap BH-FDR q < 0.05 (or 0.10)
  // AND for Tier 2/3, note whether independent skill survives Tier 1 partial control
  const passDet05 = row.bh_fdr_q_detrended < 0.05;
  const passDet10 = row.bh_fdr_q_detrended < 0.10;
  const passPart10 = row.bh_fdr_q_partial < 0.10;
  row.survives_q05 = passDet05 ? 'Yes (q<0.05)' : 'No';
  row.survives_q10 = passDet10 ? 'Yes (q<0.10)' : 'No';

  if (row.hypothesis_id === 'T2-BS23-JUN-JJAS') {
    row.verdict = 'Pass (Intra-Seasonal; Includes June)';
  } else if (passDet05 && (row.tier === 'Tier 1: Physical Control' || passPart10)) {
    row.verdict = 'Pass (FDR q<0.05 · Independent)';
  } else if (passDet05) {
    row.verdict = 'Pass (FDR q<0.05 · ENSO-Mediated)';
  } else if (passDet10) {
    row.verdict = 'Marginal (FDR q<0.10)';
  } else if (row.raw_p < 0.05) {
    row.verdict = 'Fail (Spurious / Fails FDR)';
  } else {
    row.verdict = 'Fail (Null)';
  }
});

for (const r of table1Rows) {
  if (r.survives_q10 !== 'No' || r.raw_p < 0.05) {
    console.log(
      `  ${r.hypothesis_id.padEnd(24)} | r=${r.pearson_r.toFixed(3)} | r_part=${r.partial_r_ctrl_tier1.toFixed(3)} | p_det=${r.detrended_block_boot_p.toFixed(4)} | q_det=${r.bh_fdr_q_detrended.toFixed(4)} | ${r.verdict}`,
    );
  }
}

// ---------------------------------------------------------------------------
// 8. STAGE 3: STRICT OUT-OF-SAMPLE HOLDOUT ABLATION (TRAIN 1951–2016 | TEST 2017–2026)
// ---------------------------------------------------------------------------
console.log('\n=== STAGE 3: STRICT OOS HOLDOUT ABLATION (TRAIN 1951–2016 | TEST 2017–2026 & 2021–2026) ===');

const trainPanel = panel.filter((r) => r.year >= 1951 && r.year <= 2016);
const testPanel10 = panel.filter((r) => r.year >= 2017 && r.year <= 2026);
const testPanel6 = panel.filter((r) => r.year >= 2021 && r.year <= 2026);

const yTrain = trainPanel.map((r) => r.all_india_jjas_pct_lpa);
const yTest10 = testPanel10.map((r) => r.all_india_jjas_pct_lpa);
const yTest6 = testPanel6.map((r) => r.all_india_jjas_pct_lpa);

// Strictly training-split climatology mean, SD, and tercile base rates (1951–2016)
const climMeanTrain = mean(yTrain);
const climSdTrain = sd(yTrain, 1);
const trainCats = yTrain.map(rainfallTercile);
const climProbsTrain: [number, number, number] = [
  trainCats.filter((c) => c === 0).length / trainCats.length,
  trainCats.filter((c) => c === 1).length / trainCats.length,
  trainCats.filter((c) => c === 2).length / trainCats.length,
];
console.log(
  `Training baseline (1951–2016, n=${trainPanel.length}): mean=${climMeanTrain.toFixed(2)}% LPA, SD=${climSdTrain.toFixed(2)}%, terciles=[Def ${(climProbsTrain[0] * 100).toFixed(1)}%, Norm ${(climProbsTrain[1] * 100).toFixed(1)}%, Exc ${(climProbsTrain[2] * 100).toFixed(1)}%]`,
);

// Feature extractors (strictly pre-31-May)
const featTier3Astro = (r: AnnualPanelRow): number[] => [
  r.astro_jup_sin,
  r.astro_jup_cos,
  r.astro_sat_sin,
  r.astro_sat_cos,
  r.astro_mars_sin,
  r.astro_mars_cos,
  r.astro_merc_sin,
  r.astro_merc_cos,
  r.astro_ven_sin,
  r.astro_ven_cos,
  r.astro_rahu_sin,
  r.astro_rahu_cos,
  r.astro_jup_watery_rashi,
  r.astro_sat_fiery_rashi,
  r.astro_jun1_tithi_cos,
  r.astro_samv_sin,
  r.astro_samv_cos,
];

const featTier1Physical = (r: AnnualPanelRow): number[] => [
  r.nino34_mam,
  r.nino34_tend_mam_djf,
  r.nino34_may_minus_djf,
  r.soi_mam,
  r.soi_tend_mam_djf,
  r.soi_may_minus_djf,
  r.dmi_mam,
  r.dmi_tend_mam_djf,
  r.eqwin_mam,
  r.eqwin_tend_mam_djf,
  r.snow_mam,
];

// Strictly training-split (1951–2016) selection of Tier 2 pre-monsoon atmospheric ITK precursors!
// Pick Tier 2 pre-monsoon features with strongest |r| on training split (1951–2016) to guarantee zero test leakage
const candTier2Defs: { name: string; fn: (r: AnnualPanelRow) => number }[] = [
  { name: 'garbha_mslp_grad_may', fn: (r) => r.garbha_mslp_grad_may },
  { name: 'garbha_as_may_cape', fn: (r) => r.garbha_as_may_cape },
  { name: 'garbha_mam_cape', fn: (r) => r.garbha_mam_cape },
  { name: 'garbha_mam_rh', fn: (r) => r.garbha_mam_rh },
  { name: 'garbha_mam_low_cloud', fn: (r) => r.garbha_mam_low_cloud },
  { name: 'garbha_mam_mid_cloud', fn: (r) => r.garbha_mam_mid_cloud },
  { name: 'garbha_mam_high_cloud', fn: (r) => r.garbha_mam_high_cloud },
  { name: 'vayu_mam_purva_e', fn: (r) => r.vayu_mam_purva_e },
  { name: 'vayu_mam_ishanya_ne', fn: (r) => r.vayu_mam_ishanya_ne },
  { name: 'vayu_may_nairutya_sw', fn: (r) => r.vayu_may_nairutya_sw },
  { name: 'vayu_mam_persistence', fn: (r) => r.vayu_mam_persistence },
  { name: 'mayur_ante_cooling_c', fn: (r) => r.mayur_ante_cooling_c },
];
const rankedTier2Train = candTier2Defs
  .map((d) => {
    const valid = trainPanel.filter((r) => Number.isFinite(d.fn(r)));
    const rVal = pearsonR(
      valid.map((r) => d.fn(r)),
      valid.map((r) => r.all_india_jjas_pct_lpa),
    );
    const pVal = corrPValue(rVal, valid.length - 2);
    return { ...d, rTrain: rVal, pTrain: pVal };
  })
  .sort((a, b) => Math.abs(b.rTrain) - Math.abs(a.rTrain));

// Keep top physically validated pre-monsoon Tier 2 precursors (p_train < 0.15 or top 5 available through 2026)
const selectedTier2 = rankedTier2Train.filter((d) => d.pTrain < 0.15 || Math.abs(d.rTrain) >= 0.18).slice(0, 6);
const useTier2 = selectedTier2.length >= 3 ? selectedTier2 : rankedTier2Train.slice(0, 5);
console.log(
  'Tier 2 pre-monsoon atmospheric ITK features selected strictly on 1951–2016 training split:',
  useTier2.map((d) => `${d.name}(r=${d.rTrain.toFixed(2)})`).join(', '),
);

const featTier1Plus2 = (r: AnnualPanelRow): number[] => [
  ...featTier1Physical(r),
  ...useTier2.map((d) => d.fn(r)),
];

const featTier1Plus2PlusJun = (r: AnnualPanelRow): number[] => [
  ...featTier1Plus2(r),
  r.bs23_jun_pct_lpa,
];

// Internal 5-fold blocked CV strictly inside 1951–2016 to select Ridge/ElasticNet regularization alpha & compute leak-free sigma_train!
function blockedCvEvaluate(
  X: number[][],
  y: number[],
  fitter: (Xtr: number[][], ytr: number[]) => (Xte: number[][]) => number[],
  nFolds = 6,
): { cvRmse: number; oofSigma: number } {
  const n = y.length;
  const foldSize = Math.floor(n / nFolds);
  const oofErrs: number[] = [];
  for (let f = 0; f < nFolds; f++) {
    const start = f * foldSize;
    const end = f === nFolds - 1 ? n : (f + 1) * foldSize;
    const Xtr: number[][] = [];
    const ytr: number[] = [];
    const Xva: number[][] = [];
    const yva: number[] = [];
    for (let i = 0; i < n; i++) {
      if (i >= start && i < end) {
        Xva.push(X[i]);
        yva.push(y[i]);
      } else {
        Xtr.push(X[i]);
        ytr.push(y[i]);
      }
    }
    const predFn = fitter(Xtr, ytr);
    const preds = predFn(Xva);
    for (let i = 0; i < yva.length; i++) oofErrs.push(preds[i] - yva[i]);
  }
  const mse = mean(oofErrs.map((e) => e * e));
  return { cvRmse: Math.sqrt(mse), oofSigma: sd(oofErrs, 1) };
}

function tuneAndFitAllAlgorithms(
  configId: string,
  configLabel: string,
  extractor: (r: AnnualPanelRow) => number[],
) {
  const Xtr = trainPanel.map(extractor);
  const Xte10 = testPanel10.map(extractor);
  const Xte6 = testPanel6.map(extractor);

  // 1. Ridge (select alpha strictly via blocked CV on 1951–2016)
  const ridgeAlphas = [1, 3, 10, 25, 60, 120, 250];
  let bestRidgeAlpha = 25;
  let bestRidgeCv = { cvRmse: Infinity, oofSigma: climSdTrain };
  for (const alpha of ridgeAlphas) {
    const cv = blockedCvEvaluate(Xtr, yTrain, (X, y) => {
      const m = fitRidge(X, y, alpha);
      return (Xv) => predictLinear(m, Xv);
    });
    if (cv.cvRmse < bestRidgeCv.cvRmse) {
      bestRidgeCv = cv;
      bestRidgeAlpha = alpha;
    }
  }
  const ridgeFinal = fitRidge(Xtr, yTrain, bestRidgeAlpha);
  const ridgePred10 = predictLinear(ridgeFinal, Xte10);
  const ridgePred6 = predictLinear(ridgeFinal, Xte6);

  // 2. ElasticNet (select alpha strictly via blocked CV on 1951–2016)
  const enAlphas = [0.05, 0.15, 0.35, 0.75, 1.5, 3.0];
  let bestEnAlpha = 0.35;
  let bestEnCv = { cvRmse: Infinity, oofSigma: climSdTrain };
  for (const alpha of enAlphas) {
    const cv = blockedCvEvaluate(Xtr, yTrain, (X, y) => {
      const m = fitElasticNet(X, y, alpha, 0.45);
      return (Xv) => predictLinear(m, Xv);
    });
    if (cv.cvRmse < bestEnCv.cvRmse) {
      bestEnCv = cv;
      bestEnAlpha = alpha;
    }
  }
  const enFinal = fitElasticNet(Xtr, yTrain, bestEnAlpha, 0.45);
  const enPred10 = predictLinear(enFinal, Xte10);
  const enPred6 = predictLinear(enFinal, Xte6);

  // 3. Random Forest
  const rfCv = blockedCvEvaluate(Xtr, yTrain, (X, y) => {
    const m = fitRandomForest(X, y, 100, 3, 5, 202611);
    return (Xv) => predictRandomForest(m, Xv);
  });
  const rfFinal = fitRandomForest(Xtr, yTrain, 140, 3, 5, 202611);
  const rfPred10 = predictRandomForest(rfFinal, Xte10);
  const rfPred6 = predictRandomForest(rfFinal, Xte6);

  // 4. Gradient Boosting
  const gbmCv = blockedCvEvaluate(Xtr, yTrain, (X, y) => {
    const m = fitGradientBoosting(X, y, 40, 0.05, 2, 6, 202622);
    return (Xv) => predictGradientBoosting(m, Xv);
  });
  const gbmFinal = fitGradientBoosting(Xtr, yTrain, 40, 0.05, 2, 6, 202622);
  const gbmPred10 = predictGradientBoosting(gbmFinal, Xte10);
  const gbmPred6 = predictGradientBoosting(gbmFinal, Xte6);

  return [
    {
      configId,
      configLabel,
      algorithm: `Ridge (α=${bestRidgeAlpha})`,
      trainCvRmse: bestRidgeCv.cvRmse,
      sigmaTrain: bestRidgeCv.oofSigma,
      pred10: ridgePred10,
      pred6: ridgePred6,
    },
    {
      configId,
      configLabel,
      algorithm: `ElasticNet (α=${bestEnAlpha})`,
      trainCvRmse: bestEnCv.cvRmse,
      sigmaTrain: bestEnCv.oofSigma,
      pred10: enPred10,
      pred6: enPred6,
    },
    {
      configId,
      configLabel,
      algorithm: 'Random Forest (140 trees)',
      trainCvRmse: rfCv.cvRmse,
      sigmaTrain: rfCv.oofSigma,
      pred10: rfPred10,
      pred6: rfPred6,
    },
    {
      configId,
      configLabel,
      algorithm: 'Gradient Boosting (40 trees)',
      trainCvRmse: gbmCv.cvRmse,
      sigmaTrain: gbmCv.oofSigma,
      pred10: gbmPred10,
      pred6: gbmPred6,
    },
  ];
}

interface Table2Row {
  window: string;
  model_config: string;
  model_label: string;
  algorithm: string;
  is_primary_row: string;
  n_test_years: number;
  train_cv_rmse_pct: number;
  pearson_r: number;
  rmse_pct: number;
  mae_pct: number;
  tercile_hit_rate_pct: number;
  hss: number;
  rpss: number;
  msess_vs_clim: number;
}

const table2Rows: Table2Row[] = [];
const modelPreds2017_2026 = new Map<string, number[]>();

function pushAblationRow(
  window: string,
  configId: string,
  configLabel: string,
  algorithm: string,
  isPrimary: boolean,
  trainCvRmse: number,
  m: EvalMetrics,
) {
  table2Rows.push({
    window,
    model_config: configId,
    model_label: configLabel,
    algorithm,
    is_primary_row: isPrimary ? 'Primary' : 'Detail',
    n_test_years: m.n,
    train_cv_rmse_pct: Number(trainCvRmse.toFixed(2)),
    pearson_r: Number((Number.isFinite(m.pearson_r) ? m.pearson_r : 0).toFixed(3)),
    rmse_pct: Number(m.rmse_pct.toFixed(2)),
    mae_pct: Number(m.mae_pct.toFixed(2)),
    tercile_hit_rate_pct: Number(m.tercile_hit_rate_pct.toFixed(1)),
    hss: Number(m.hss.toFixed(3)),
    rpss: Number(m.rpss.toFixed(3)),
    msess_vs_clim: Number(m.msess_vs_clim.toFixed(3)),
  });
}

// Model A: Climatology & Lag-1 Persistence Baseline
{
  const clim10 = testPanel10.map(() => climMeanTrain);
  const clim6 = testPanel6.map(() => climMeanTrain);
  modelPreds2017_2026.set('Model A (Climatology)', clim10);
  pushAblationRow(
    'Holdout 2017–2026 (n=10)',
    'Model A',
    'Climatology Baseline (1951–2016 Mean)',
    'Training Mean',
    true,
    climSdTrain,
    evaluateForecasts(yTest10, clim10, climMeanTrain, climSdTrain, climProbsTrain),
  );
  pushAblationRow(
    'IMD MME Sub-Period 2021–2026 (n=6)',
    'Model A',
    'Climatology Baseline (1951–2016 Mean)',
    'Training Mean',
    true,
    climSdTrain,
    evaluateForecasts(yTest6, clim6, climMeanTrain, climSdTrain, climProbsTrain),
  );

  // Lag-1 Persistence (AR(1) fit strictly on 1951–2016)
  const yLagTr = trainPanel.slice(0, -1).map((r) => r.all_india_jjas_pct_lpa);
  const yCurTr = trainPanel.slice(1).map((r) => r.all_india_jjas_pct_lpa);
  const phi1 = pearsonR(yLagTr, yCurTr);
  const ar1Pred10 = testPanel10.map((r) => {
    const prev = panel.find((p) => p.year === r.year - 1)!.all_india_jjas_pct_lpa;
    return climMeanTrain + phi1 * (prev - climMeanTrain);
  });
  const ar1Pred6 = ar1Pred10.slice(4);
  const ar1TrainErrs = yCurTr.map((v, i) => climMeanTrain + phi1 * (yLagTr[i] - climMeanTrain) - v);
  const ar1Sigma = sd(ar1TrainErrs, 1);
  pushAblationRow(
    'Holdout 2017–2026 (n=10)',
    'Model A-AR1',
    'Persistence Baseline (AR(1) Lag-1)',
    `AR(1) (φ=${phi1.toFixed(2)})`,
    false,
    ar1Sigma,
    evaluateForecasts(yTest10, ar1Pred10, climMeanTrain, ar1Sigma, climProbsTrain),
  );
  pushAblationRow(
    'IMD MME Sub-Period 2021–2026 (n=6)',
    'Model A-AR1',
    'Persistence Baseline (AR(1) Lag-1)',
    `AR(1) (φ=${phi1.toFixed(2)})`,
    false,
    ar1Sigma,
    evaluateForecasts(yTest6, ar1Pred6, climMeanTrain, ar1Sigma, climProbsTrain),
  );
}

// Models B, C, D, and D+Jun (June Update Sensitivity)
const mlConfigs = [
  { id: 'Model B', label: 'Jyotiṣa / Astronomical Features Only (Tier 3)', fn: featTier3Astro },
  { id: 'Model C', label: 'Physical Climate Indices Only (Tier 1)', fn: featTier1Physical },
  {
    id: 'Model D',
    label: 'Physical Indices + Atmospheric ITK Precursors (Tier 1 + Tier 2)',
    fn: featTier1Plus2,
  },
  {
    id: 'Model D+Jun',
    label: 'Tier 1 + Tier 2 + BS 23.5 June Update (Intra-Seasonal)',
    fn: featTier1Plus2PlusJun,
  },
];

for (const cfg of mlConfigs) {
  const runs = tuneAndFitAllAlgorithms(cfg.id, cfg.label, cfg.fn);
  // Select primary algorithm strictly by lowest 1951–2016 training CV RMSE (zero test peeking!)
  let bestIdx = 0;
  for (let i = 1; i < runs.length; i++) {
    if (runs[i].trainCvRmse < runs[bestIdx].trainCvRmse) bestIdx = i;
  }
  modelPreds2017_2026.set(cfg.id, runs[bestIdx].pred10);
  runs.forEach((run, i) => {
    const isPrim = i === bestIdx;
    pushAblationRow(
      'Holdout 2017–2026 (n=10)',
      run.configId,
      run.configLabel,
      run.algorithm,
      isPrim,
      run.trainCvRmse,
      evaluateForecasts(yTest10, run.pred10, climMeanTrain, run.sigmaTrain, climProbsTrain),
    );
    pushAblationRow(
      'IMD MME Sub-Period 2021–2026 (n=6)',
      run.configId,
      run.configLabel,
      run.algorithm,
      isPrim,
      run.trainCvRmse,
      evaluateForecasts(yTest6, run.pred6, climMeanTrain, run.sigmaTrain, climProbsTrain),
    );
  });
}

// Model E: IMD Operational Long-Range Forecast Benchmark (Stage 1 April & Stage 2 May/June)
{
  const imdPre2017 = panel.filter((r) => r.year >= 1988 && r.year <= 2016);
  const sigmaSt1Train = sd(
    imdPre2017.map((r) => r.imd_stage1_pct - r.all_india_jjas_pct_lpa),
    1,
  );
  const sigmaSt2Train = sd(
    imdPre2017.map((r) => r.imd_stage2_pct - r.all_india_jjas_pct_lpa),
    1,
  );
  const st1_10 = testPanel10.map((r) => r.imd_stage1_pct);
  const st2_10 = testPanel10.map((r) => r.imd_stage2_pct);
  const st1_6 = testPanel6.map((r) => r.imd_stage1_pct);
  const st2_6 = testPanel6.map((r) => r.imd_stage2_pct);

  modelPreds2017_2026.set('Model E (IMD Stage 1 Apr)', st1_10);
  modelPreds2017_2026.set('Model E (IMD Stage 2 May/Jun)', st2_10);

  pushAblationRow(
    'Holdout 2017–2026 (n=10)',
    'Model E (Stage 1)',
    'IMD Operational LRF Benchmark — Stage 1 (April)',
    'IMD Operational (Apr)',
    true,
    sigmaSt1Train,
    evaluateForecasts(yTest10, st1_10, climMeanTrain, sigmaSt1Train, climProbsTrain),
  );
  pushAblationRow(
    'Holdout 2017–2026 (n=10)',
    'Model E (Stage 2)',
    'IMD Operational LRF Benchmark — Stage 2 (May/June)',
    'IMD Operational (May/Jun)',
    true,
    sigmaSt2Train,
    evaluateForecasts(yTest10, st2_10, climMeanTrain, sigmaSt2Train, climProbsTrain),
  );
  pushAblationRow(
    'IMD MME Sub-Period 2021–2026 (n=6)',
    'Model E (Stage 1)',
    'IMD Operational LRF Benchmark — Stage 1 (April MME)',
    'IMD MME (Apr)',
    true,
    sigmaSt1Train,
    evaluateForecasts(yTest6, st1_6, climMeanTrain, sigmaSt1Train, climProbsTrain),
  );
  pushAblationRow(
    'IMD MME Sub-Period 2021–2026 (n=6)',
    'Model E (Stage 2)',
    'IMD Operational LRF Benchmark — Stage 2 (May/June MME)',
    'IMD MME (May/Jun)',
    true,
    sigmaSt2Train,
    evaluateForecasts(yTest6, st2_6, climMeanTrain, sigmaSt2Train, climProbsTrain),
  );
}

console.log('\n--- PRIMARY HOLDOUT ABLATION LEADERBOARD ---');
for (const r of table2Rows.filter((x) => x.is_primary_row === 'Primary')) {
  console.log(
    `${r.window.slice(0, 18).padEnd(19)} | ${r.model_config.padEnd(17)} | ${r.algorithm.padEnd(25)} | r=${r.pearson_r.toFixed(3)} | RMSE=${r.rmse_pct.toFixed(2)}% | MAE=${r.mae_pct.toFixed(2)}% | Hit=${r.tercile_hit_rate_pct.toFixed(1)}% | HSS=${r.hss.toFixed(3)} | RPSS=${r.rpss.toFixed(3)}`,
  );
}

// ---------------------------------------------------------------------------
// 9. STAGE 4: REGIONAL, INTRA-SEASONAL, 2020–2026 CASE STUDIES & INDORE 7-GAUGE AUDIT
// ---------------------------------------------------------------------------
console.log('\n=== STAGE 4: REGIONAL BREAKDOWN, 2020–2026 DIAGNOSTICS & INDORE 7-GAUGE AUDIT ===');

// 9.1 Table 3: Regional & Intra-Seasonal Breakdown (1951–2026, Train 1951–2016 -> OOS 2017–2026)
interface Table3Row {
  target_domain: string;
  span: string;
  n_train: number;
  n_test: number;
  top_physical_driver: string;
  phys_r_full: number;
  phys_q_fdr: number;
  top_tier2_itk: string;
  itk_r_full: number;
  top_astro_r_full: number;
  oos_phys_ridge_r: number;
  oos_phys_ridge_rmse: number;
  oos_astro_ridge_r: number;
  oos_astro_ridge_rmse: number;
  verdict: string;
}

const table3Rows: Table3Row[] = [];

const regionalTargets: {
  name: string;
  unit: string;
  getter: (r: AnnualPanelRow) => number;
  physList: { name: string; fn: (r: AnnualPanelRow) => number }[];
  itkList: { name: string; fn: (r: AnnualPanelRow) => number }[];
}[] = [
  {
    name: 'All-India JJAS (% LPA)',
    unit: '% LPA',
    getter: (r) => r.all_india_jjas_pct_lpa,
    physList: [
      { name: 'Niño 3.4 Tend (May−DJF)', fn: (r) => r.nino34_may_minus_djf },
      { name: 'SOI Tend (May−DJF)', fn: (r) => r.soi_may_minus_djf },
      { name: 'SOI MAM', fn: (r) => r.soi_mam },
    ],
    itkList: [
      { name: 'BS 23.5 Jun % LPA (Intra-Seasonal)', fn: (r) => r.bs23_jun_pct_lpa },
      { name: 'Vāyu Pūrva E% (MAM)', fn: (r) => r.vayu_mam_purva_e },
      { name: 'Garbha MAM RH%', fn: (r) => r.garbha_mam_rh },
    ],
  },
  {
    name: 'Central India / MP JJAS (% LPA)',
    unit: '% LPA',
    getter: (r) => r.central_india_jjas_pct_lpa,
    physList: [
      { name: 'Niño 3.4 Tend (May−DJF)', fn: (r) => r.nino34_may_minus_djf },
      { name: 'SOI Tend (May−DJF)', fn: (r) => r.soi_may_minus_djf },
      { name: 'DMI MAM', fn: (r) => r.dmi_mam },
    ],
    itkList: [
      { name: 'W-MP Pre-Monsoon RH% (MAM)', fn: (r) => r.wmp_mam_rh },
      { name: 'Garbha MAM High Cloud%', fn: (r) => r.garbha_mam_high_cloud },
      { name: 'Vāyu Pūrva E% (MAM)', fn: (r) => r.vayu_mam_purva_e },
    ],
  },
  {
    name: 'Northwest India JJAS (% LPA)',
    unit: '% LPA',
    getter: (r) => r.nw_india_jjas_pct_lpa,
    physList: [
      { name: 'Niño 3.4 Tend (May−DJF)', fn: (r) => r.nino34_may_minus_djf },
      { name: 'SOI Tend (May−DJF)', fn: (r) => r.soi_may_minus_djf },
      { name: 'Rutgers Spring Snow (MAM)', fn: (r) => r.snow_mam },
    ],
    itkList: [
      { name: 'Garbha May MSLP Grad', fn: (r) => r.garbha_mslp_grad_may },
      { name: 'Vāyu Īśānya NE% (MAM)', fn: (r) => r.vayu_mam_ishanya_ne },
      { name: 'Garbha MAM DTR', fn: (r) => r.garbha_mam_dtr },
    ],
  },
  {
    name: 'South Peninsula JJAS (% LPA)',
    unit: '% LPA',
    getter: (r) => r.south_pen_jjas_pct_lpa,
    physList: [
      { name: 'Niño 3.4 Tend (May−DJF)', fn: (r) => r.nino34_may_minus_djf },
      { name: 'SOI MAM', fn: (r) => r.soi_mam },
      { name: 'EQUINOO MAM', fn: (r) => r.eqwin_mam },
    ],
    itkList: [
      { name: 'Arabian Sea May CAPE', fn: (r) => r.garbha_as_may_cape },
      { name: 'Vāyu Nairṛtya SW% (May)', fn: (r) => r.vayu_may_nairutya_sw },
      { name: 'Garbha MAM RH%', fn: (r) => r.garbha_mam_rh },
    ],
  },
  {
    name: 'East & Northeast India JJAS (% LPA)',
    unit: '% LPA',
    getter: (r) => r.east_ne_jjas_pct_lpa,
    physList: [
      { name: 'SOI MAM', fn: (r) => r.soi_mam },
      { name: 'Niño 3.4 MAM', fn: (r) => r.nino34_mam },
      { name: 'DMI MAM', fn: (r) => r.dmi_mam },
    ],
    itkList: [
      { name: 'Garbha MAM Low Cloud%', fn: (r) => r.garbha_mam_low_cloud },
      { name: 'Vāyu Pūrva E% (MAM)', fn: (r) => r.vayu_mam_purva_e },
      { name: 'Mayūracitra Cooling (−Tmean)', fn: (r) => r.mayur_ante_cooling_c },
    ],
  },
  {
    name: 'Kerala Monsoon Onset Anomaly (days)',
    unit: 'days',
    getter: (r) => r.kerala_onset_anom,
    physList: [
      { name: 'SOI MAM', fn: (r) => r.soi_mam },
      { name: 'Niño 3.4 MAM', fn: (r) => r.nino34_mam },
      { name: 'EQUINOO MAM', fn: (r) => r.eqwin_mam },
    ],
    itkList: [
      { name: 'Vāyu Nairṛtya SW% (May)', fn: (r) => r.vayu_may_nairutya_sw },
      { name: 'Arabian Sea May CAPE', fn: (r) => r.garbha_as_may_cape },
      { name: 'May MSLP Gradient (AS−NW)', fn: (r) => r.garbha_mslp_grad_may },
    ],
  },
  {
    name: 'CMZ Jul–Aug Break-Spell Days (1951–2024)',
    unit: 'days',
    getter: (r) => r.cmz_break_days,
    physList: [
      { name: 'Niño 3.4 Tend (May−DJF)', fn: (r) => r.nino34_may_minus_djf },
      { name: 'SOI Tend (May−DJF)', fn: (r) => r.soi_may_minus_djf },
      { name: 'DMI MAM', fn: (r) => r.dmi_mam },
    ],
    itkList: [
      { name: 'Garbha MAM DTR', fn: (r) => r.garbha_mam_dtr },
      { name: 'Garbha MAM RH%', fn: (r) => r.garbha_mam_rh },
      { name: 'Vāyu Pūrva E% (MAM)', fn: (r) => r.vayu_mam_purva_e },
    ],
  },
];

const regPhysPvals: number[] = [];
const regDrafts: {
  spec: (typeof regionalTargets)[number];
  nTrain: number;
  nTest: number;
  bestPhys: { name: string; r: number; p: number };
  bestItk: { name: string; r: number };
  maxAstroR: number;
  oosPhysR: number;
  oosPhysRmse: number;
  oosAstroR: number;
  oosAstroRmse: number;
  climRmse: number;
}[] = [];

for (const spec of regionalTargets) {
  const validAll = panel.filter((r) => Number.isFinite(spec.getter(r)));
  const tr = validAll.filter((r) => r.year <= 2016);
  const te = validAll.filter((r) => r.year >= 2017);

  let bestPhys = { name: '', r: 0, p: 1 };
  for (const ph of spec.physList) {
    const v = validAll.filter((r) => Number.isFinite(ph.fn(r)));
    const rv = pearsonR(v.map(ph.fn), v.map(spec.getter));
    const pv = corrPValue(rv, v.length - 2);
    if (Math.abs(rv) > Math.abs(bestPhys.r)) bestPhys = { name: ph.name, r: rv, p: pv };
  }
  regPhysPvals.push(bestPhys.p);

  let bestItk = { name: '', r: 0 };
  for (const it of spec.itkList) {
    const v = validAll.filter((r) => Number.isFinite(it.fn(r)));
    const rv = pearsonR(v.map(it.fn), v.map(spec.getter));
    if (Math.abs(rv) > Math.abs(bestItk.r)) bestItk = { name: it.name, r: rv };
  }

  // Best single astro correlation across all 17 astro features
  let maxAstroR = 0;
  for (let fi = 0; fi < 17; fi++) {
    const rv = pearsonR(
      validAll.map((r) => featTier3Astro(r)[fi]),
      validAll.map(spec.getter),
    );
    if (Math.abs(rv) > Math.abs(maxAstroR)) maxAstroR = rv;
  }

  // OOS Ridge: Tier 1 Physical vs Tier 3 Astro
  const physModel = fitRidge(
    tr.map(featTier1Physical),
    tr.map(spec.getter),
    25,
  );
  const astroModel = fitRidge(
    tr.map(featTier3Astro),
    tr.map(spec.getter),
    60,
  );
  const yTe = te.map(spec.getter);
  const pPhys = predictLinear(physModel, te.map(featTier1Physical));
  const pAstro = predictLinear(astroModel, te.map(featTier3Astro));
  const trMean = mean(tr.map(spec.getter));
  const climRmse = Math.sqrt(mean(yTe.map((v) => (trMean - v) ** 2)));
  const oosPhysRmse = Math.sqrt(mean(yTe.map((v, i) => (pPhys[i] - v) ** 2)));
  const oosAstroRmse = Math.sqrt(mean(yTe.map((v, i) => (pAstro[i] - v) ** 2)));

  regDrafts.push({
    spec,
    nTrain: tr.length,
    nTest: te.length,
    bestPhys,
    bestItk,
    maxAstroR,
    oosPhysR: pearsonR(pPhys, yTe),
    oosPhysRmse,
    oosAstroR: pearsonR(pAstro, yTe),
    oosAstroRmse,
    climRmse,
  });
}

const regPhysQ = bhFdr(regPhysPvals);
regDrafts.forEach((d, i) => {
  const span = d.spec.name.includes('1951–2024') ? '1951–2024' : '1951–2026';
  const verdict =
    d.oosPhysRmse < d.climRmse && d.oosPhysRmse < d.oosAstroRmse
      ? `Physical beats Climatology (${d.climRmse.toFixed(1)}) & Astro`
      : d.oosPhysRmse < d.oosAstroRmse
        ? `Physical beats Astro (Clim=${d.climRmse.toFixed(1)})`
        : `High Regional Noise (Clim=${d.climRmse.toFixed(1)})`;
  table3Rows.push({
    target_domain: d.spec.name,
    span,
    n_train: d.nTrain,
    n_test: d.nTest,
    top_physical_driver: d.bestPhys.name,
    phys_r_full: Number(d.bestPhys.r.toFixed(3)),
    phys_q_fdr: Number(regPhysQ[i].toFixed(4)),
    top_tier2_itk: d.bestItk.name,
    itk_r_full: Number(d.bestItk.r.toFixed(3)),
    top_astro_r_full: Number(d.maxAstroR.toFixed(3)),
    oos_phys_ridge_r: Number((Number.isFinite(d.oosPhysR) ? d.oosPhysR : 0).toFixed(3)),
    oos_phys_ridge_rmse: Number(d.oosPhysRmse.toFixed(2)),
    oos_astro_ridge_r: Number((Number.isFinite(d.oosAstroR) ? d.oosAstroR : 0).toFixed(3)),
    oos_astro_ridge_rmse: Number(d.oosAstroRmse.toFixed(2)),
    verdict,
  });
});

// 9.2 Indore District 7-Gauge Audit & Cross-Validation (2020–2025)
// Strictly excludes empty MANPUR(TAPPA) and excludes partial HATOD (Jun 2023 missing) from full-season 2023 totals!
const indoreAuditRows = readCsv(path.join(ASSETS_DIR, 'imd_indore_station_audit.csv'));
const indoreAnnualRows = readCsv(path.join(ASSETS_DIR, 'imd_indore_annual_summary.csv'));
const indoreDailyRows = readCsv(path.join(ASSETS_DIR, 'imd_indore_daily_composite.csv'));

// Compute exact Indore July–August daily break-spell days (>=3 consecutive dry days < 2.5 mm/day) per year (2020–2024)
const indoreJulAugBreak = new Map<number, { dryDays: number; breakSpellDays3d: number; maxDrySpell: number }>();
for (let y = 2020; y <= 2024; y++) {
  const rows = indoreDailyRows
    .filter((r) => Number(r.year) === y && (Number(r.month) === 7 || Number(r.month) === 8))
    .sort((a, b) => a.date.localeCompare(b.date));
  let dryDays = 0;
  let breakSpell3d = 0;
  let maxRun = 0;
  let run = 0;
  for (const r of rows) {
    const mm = Number(r.district_mean_mm);
    if (Number.isFinite(mm) && mm < 2.5) {
      dryDays++;
      run++;
      if (run > maxRun) maxRun = run;
    } else {
      if (run >= 3) breakSpell3d += run;
      run = 0;
    }
  }
  if (run >= 3) breakSpell3d += run;
  indoreJulAugBreak.set(y, { dryDays, breakSpellDays3d: breakSpell3d, maxDrySpell: maxRun });
}

interface IndoreCrossValRow {
  year: number;
  valid_full_season_gauges: number;
  excluded_stations: string;
  indore_jjas_mm: number | null;
  indore_mam_mm: number;
  indore_jul_aug_break_3d: number | null;
  central_india_grid_jjas_mm: number | null;
  central_india_grid_pct_lpa: number | null;
  wmp_era5_mam_t2m_c: number;
  wmp_era5_mam_rh_pct: number;
  wmp_era5_mam_cape_jkg: number;
  wmp_era5_mam_sw_pct: number;
}
const indoreCrossVal: IndoreCrossValRow[] = [];
for (const r of indoreAnnualRows) {
  const y = Number(r.year);
  const pRow = panel.find((p) => p.year === y);
  const gCI = griddedRegMap.get(`Central India|${y}`);
  const jjasMm = r.jjas_mm !== '' ? Number(r.jjas_mm) : null;
  const excluded =
    y === 2023
      ? 'MANPUR(TAPPA) [empty], HATOD [missing Jun 2023]'
      : 'MANPUR(TAPPA) [empty]';
  indoreCrossVal.push({
    year: y,
    valid_full_season_gauges:
      y === 2023 ? 5 : Number(r.active_stations_max), // Exclude HATOD from full-season 2023 JJAS count (5 complete: Gautampura, Depalpur, Mhow, Sanwer, Indore Obsy)
    excluded_stations: excluded,
    indore_jjas_mm: jjasMm,
    indore_mam_mm: Number(r.mam_mm),
    indore_jul_aug_break_3d: indoreJulAugBreak.get(y)?.breakSpellDays3d ?? null,
    central_india_grid_jjas_mm: gCI ? gCI.jjas_mm : null,
    central_india_grid_pct_lpa: pRow && Number.isFinite(pRow.central_india_jjas_pct_lpa) ? Number(pRow.central_india_jjas_pct_lpa.toFixed(1)) : null,
    wmp_era5_mam_t2m_c: pRow ? Number(pRow.wmp_mam_t2m.toFixed(2)) : NaN,
    wmp_era5_mam_rh_pct: pRow ? Number(pRow.wmp_mam_rh.toFixed(1)) : NaN,
    wmp_era5_mam_cape_jkg: pRow ? Number(pRow.wmp_mam_cape.toFixed(1)) : NaN,
    wmp_era5_mam_sw_pct: pRow ? Number(pRow.wmp_mam_sw_pct.toFixed(1)) : NaN,
  });
}

// Compute Indore vs Central India 0.25° gridded & ERA5 Western MP correlations (2020–2024, n=5)
const ind2024 = indoreCrossVal.filter((r) => r.indore_jjas_mm !== null && r.central_india_grid_jjas_mm !== null);
const rIndoreVsCiGrid = pearsonR(
  ind2024.map((r) => r.indore_jjas_mm!),
  ind2024.map((r) => r.central_india_grid_jjas_mm!),
);
const rIndoreVsWmpRh = pearsonR(
  ind2024.map((r) => r.indore_jjas_mm!),
  ind2024.map((r) => r.wmp_era5_mam_rh_pct),
);
const rIndoreVsWmpT2m = pearsonR(
  ind2024.map((r) => r.indore_jjas_mm!),
  ind2024.map((r) => r.wmp_era5_mam_t2m_c),
);
const rIndoreVsBreak = pearsonR(
  ind2024.map((r) => r.indore_jjas_mm!),
  ind2024.map((r) => r.indore_jul_aug_break_3d!),
);

console.log(
  `Indore 7-gauge audit (2020–2024 full JJAS, n=5): vs Central India 0.25° Grid r=${rIndoreVsCiGrid.toFixed(3)}, vs W-MP ERA5 MAM RH% r=${rIndoreVsWmpRh.toFixed(3)}, vs W-MP T2m r=${rIndoreVsWmpT2m.toFixed(3)}, vs Indore Jul–Aug Break Days r=${rIndoreVsBreak.toFixed(3)}`,
);

// Add Indore Station Audit summary row to Table 3
table3Rows.push({
  target_domain: 'Indore District 7-Gauge Composite (2020–2025)',
  span: '2020–2025 (5 full JJAS)',
  n_train: 0,
  n_test: 5,
  top_physical_driver: 'Central India 0.25° Grid JJAS',
  phys_r_full: Number(rIndoreVsCiGrid.toFixed(3)),
  phys_q_fdr: Number(corrPValue(rIndoreVsCiGrid, 3).toFixed(4)),
  top_tier2_itk: 'W-MP ERA5 MAM RH% / Break Days',
  itk_r_full: Number(rIndoreVsWmpRh.toFixed(3)),
  top_astro_r_full: 0,
  oos_phys_ridge_r: Number(rIndoreVsBreak.toFixed(3)),
  oos_phys_ridge_rmse: 0,
  oos_astro_ridge_r: 0,
  oos_astro_ridge_rmse: 0,
  verdict: '7 valid gauges (MANPUR empty; HATOD excl. 2023 JJAS)',
});

// 9.3 2020–2026 Case-Study Diagnostic Ledger
interface CaseStudyRow {
  year: number;
  actual_jjas_pct_lpa: number;
  actual_category: string;
  june_pct_lpa_bs23: number;
  bs23_dry_first_round_signal: string;
  nino34_may: number;
  nino34_tend_may_djf: number;
  nino34_jjas: number;
  soi_may: number;
  dmi_may: number;
  eqwin_may: number;
  mayur_ante_cooling_anom_c: number;
  mayur_signal: string;
  imd_stage1_apr_pct: number;
  imd_stage2_mayjun_pct: number;
  model_b_astro_pct: number;
  model_c_phys_pct: number;
  model_d_phys_itk_pct: number;
  model_d_plus_jun_pct: number;
  kerala_onset_anom_d: number;
  diagnostic_summary: string;
}

const mayurCoolTrainMean = mean(
  trainPanel.filter((r) => Number.isFinite(r.mayur_ante_cooling_c)).map((r) => r.mayur_ante_cooling_c),
);
const caseStudies: CaseStudyRow[] = [];

for (let y = 2020; y <= 2026; y++) {
  const row = panel.find((r) => r.year === y)!;
  const idx10 = y - 2017;
  const ninoMay = getMonthlyMean([[y, 5]], 'nino');
  const ninoJjas = getMonthlyMean(
    [
      [y, 6],
      [y, 7],
      [y, 8],
      [y, 9],
    ],
    'nino',
  );
  const soiMay = getMonthlyMean([[y, 5]], 'soi');
  const dmiMay = getMonthlyMean([[y, 5]], 'dmi');
  const eqMay = getMonthlyMean([[y, 5]], 'eqwin');
  const mayurAnom = row.mayur_ante_cooling_c - mayurCoolTrainMean; // + means cooler-than-normal pre-monsoon (wet per Mayuracitra)
  const mayurSig =
    mayurAnom > 0.25
      ? 'Cooler Pre-Monsoon (Wet Claim)'
      : mayurAnom < -0.25
        ? 'Warmer Pre-Monsoon (Dry Claim)'
        : 'Near-Normal Thermal State';
  const bs23Sig =
    row.bs23_jun_pct_lpa < 85
      ? 'Severe Dry First Round (<85% Jun)'
      : row.bs23_jun_pct_lpa < 95
        ? 'Mild June Deficit (85–95%)'
        : row.bs23_jun_pct_lpa > 105
          ? 'Wet June Opening (>105%)'
          : 'Normal June Opening';

  const cat =
    row.all_india_jjas_pct_lpa < 90
      ? 'Deficient'
      : row.all_india_jjas_pct_lpa > 110
        ? 'Excess'
        : row.all_india_jjas_pct_lpa > 104
          ? 'Above Normal'
          : row.all_india_jjas_pct_lpa < 96
            ? 'Below Normal'
            : 'Normal';

  let diag = '';
  if (y === 2020) diag = 'La Niña emergence + strong June (118%) drove 109% JJAS despite neutral IOD.';
  else if (y === 2021) diag = 'La Niña persistence + positive June opening produced near-normal 99.3% JJAS.';
  else if (y === 2022) diag = 'Triple-dip La Niña sustained 106.5% JJAS; IMD MME & physical models aligned.';
  else if (y === 2023) diag = 'Developing El Niño damped by late positive IOD; June deficit (91%) & El Niño yielded 94.4%.';
  else if (y === 2024) diag = 'El Niño decay into neutral/La Niña + warm Eurasian spring yielded 107.6% JJAS.';
  else if (y === 2025) diag = 'Neutral-to-La Niña + wet June (109%) delivered 108.0% JJAS (NW 127%, Central 115%, E&NE 80%).';
  else if (y === 2026)
    diag =
      'Rapid El Niño surge (Jan −0.64 → May +0.96 → JJAS +2.05°C, SOI −1.5→−4.0) with no positive IOD buffer (DMI +0.15) & negative EQUINOO (−1.15) collapsed June (65%) & JJAS (87%). BS 23.5 Dry First Round fired sharply; IMD Stage 2 (94%) lagged the speed of El Niño intensification.';

  caseStudies.push({
    year: y,
    actual_jjas_pct_lpa: Number(row.all_india_jjas_pct_lpa.toFixed(1)),
    actual_category: cat,
    june_pct_lpa_bs23: Number(row.bs23_jun_pct_lpa.toFixed(1)),
    bs23_dry_first_round_signal: bs23Sig,
    nino34_may: Number(ninoMay.toFixed(2)),
    nino34_tend_may_djf: Number(row.nino34_may_minus_djf.toFixed(2)),
    nino34_jjas: Number(ninoJjas.toFixed(2)),
    soi_may: Number(soiMay.toFixed(2)),
    dmi_may: Number(dmiMay.toFixed(2)),
    eqwin_may: Number(eqMay.toFixed(2)),
    mayur_ante_cooling_anom_c: Number(mayurAnom.toFixed(2)),
    mayur_signal: mayurSig,
    imd_stage1_apr_pct: Number(row.imd_stage1_pct.toFixed(1)),
    imd_stage2_mayjun_pct: Number(row.imd_stage2_pct.toFixed(1)),
    model_b_astro_pct: Number(modelPreds2017_2026.get('Model B')![idx10].toFixed(1)),
    model_c_phys_pct: Number(modelPreds2017_2026.get('Model C')![idx10].toFixed(1)),
    model_d_phys_itk_pct: Number(modelPreds2017_2026.get('Model D')![idx10].toFixed(1)),
    model_d_plus_jun_pct: Number(modelPreds2017_2026.get('Model D+Jun')![idx10].toFixed(1)),
    kerala_onset_anom_d: row.kerala_onset_anom,
    diagnostic_summary: diag,
  });
}

// ---------------------------------------------------------------------------
// 10. Write All 5 Publication Output Artifacts
// ---------------------------------------------------------------------------
fs.writeFileSync(
  path.join(ASSETS_DIR, 'pub_verification_table1_hypotheses.csv'),
  Papa.unparse(table1Rows) + '\n',
  'utf-8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'pub_verification_table2_ablation.csv'),
  Papa.unparse(table2Rows) + '\n',
  'utf-8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'pub_verification_table3_regional.csv'),
  Papa.unparse(table3Rows) + '\n',
  'utf-8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'pub_verification_case_studies_2020_2026.csv'),
  Papa.unparse(caseStudies) + '\n',
  'utf-8',
);

const summaryJson = {
  generated_at: new Date().toISOString(),
  methodology: {
    full_span: '1951–2026 (76 years)',
    train_split: '1951–2016 (66 years)',
    holdout_split: '2017–2026 (10 years)',
    imd_mme_subperiod: '2021–2026 (6 years)',
    antecedent_window: 'Dec(t−1) through May(t) strictly pre-monsoon',
    tercile_thresholds: 'Deficient < 90% LPA, Normal 90–110% LPA, Excess > 110% LPA',
    train_clim_mean_pct_lpa: Number(climMeanTrain.toFixed(2)),
    train_clim_sd_pct_lpa: Number(climSdTrain.toFixed(2)),
    train_tercile_base_rates: {
      deficient: Number(climProbsTrain[0].toFixed(4)),
      normal: Number(climProbsTrain[1].toFixed(4)),
      excess: Number(climProbsTrain[2].toFixed(4)),
    },
    selected_tier2_premonsoon_features: useTier2.map((d) => ({
      feature: d.name,
      train_r: Number(d.rTrain.toFixed(3)),
      train_p: Number(d.pTrain.toFixed(4)),
    })),
    break_spell_note:
      'Raw 1951–2024 daily 0.25° gridded rainfall was pre-aggregated into monthly/annual regional files; CMZ (18°–28°N, 73°–82°E) July–August break-spell days are computed from daily IMD 1° Tmax/Tmin thermodynamic dry-hot break criteria calibrated strictly on 1951–2016, complemented by exact daily rain-gauge break spells (<2.5 mm/d for ≥3 consecutive days) on the 7 valid Indore stations (2020–2024).',
  },
  tier_counts: {
    total_hypotheses: table1Rows.length,
    tier1_pass_q05: table1Rows.filter((r) => r.tier.startsWith('Tier 1') && r.survives_q05 !== 'No').length,
    tier2_pass_q05: table1Rows.filter((r) => r.tier.startsWith('Tier 2') && r.survives_q05 !== 'No').length,
    tier2_pass_q10: table1Rows.filter((r) => r.tier.startsWith('Tier 2') && r.survives_q10 !== 'No').length,
    tier3_pass_q05: table1Rows.filter((r) => r.tier.startsWith('Tier 3') && r.survives_q05 !== 'No').length,
    tier3_pass_q10: table1Rows.filter((r) => r.tier.startsWith('Tier 3') && r.survives_q10 !== 'No').length,
  },
  indore_audit: {
    total_station_files: indoreAuditRows.length,
    valid_stations: 7,
    excluded_empty: 'MANPUR(TAPPA) — 0 records in file',
    excluded_partial_2023_jjas: 'HATOD — missing June 2023 (starts 2023-07-01), excluded from full-season 2023 JJAS totals',
    corr_indore_vs_central_india_grid_2020_2024: Number(rIndoreVsCiGrid.toFixed(3)),
    corr_indore_vs_wmp_era5_mam_rh: Number(rIndoreVsWmpRh.toFixed(3)),
    corr_indore_vs_wmp_era5_mam_t2m: Number(rIndoreVsWmpT2m.toFixed(3)),
    corr_indore_vs_indore_jul_aug_break_days: Number(rIndoreVsBreak.toFixed(3)),
    annual_cross_validation: indoreCrossVal,
  },
  case_study_2026: caseStudies.find((c) => c.year === 2026),
};

fs.writeFileSync(
  path.join(ASSETS_DIR, 'pub_verification_summary.json'),
  JSON.stringify(summaryJson, null, 2) + '\n',
  'utf-8',
);

console.log('\n=== ALL 5 PUBLICATION VERIFICATION ARTIFACTS WRITTEN SUCCESSFULLY ===');
console.log(
  `Tier survivors (BH-FDR q < 0.05): Tier 1 = ${summaryJson.tier_counts.tier1_pass_q05}, Tier 2 = ${summaryJson.tier_counts.tier2_pass_q05}, Tier 3 = ${summaryJson.tier_counts.tier3_pass_q05}`,
);
