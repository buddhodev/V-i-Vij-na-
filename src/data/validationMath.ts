/**
 * Client-side statistical engine for interactive experimentation across the
 * 5 traditional time-series validation methods:
 *  1. Rolling-Origin Cross-Validation (Expanding & Sliding Window)
 *  2. Out-of-Sample Chronological Holdout (70/30, 75/25, 80/20, 85/15)
 *  3. Circular Block Bootstrapping (preserving temporal dependence)
 *  4. Benchmark Backtesting (RMSE, MAPE, Skill Score vs. Naïve Persistence & Climatology)
 *  5. Residual Diagnostics (Exact Ljung-Box Q(h), chi-squared p-value, lag 1–10 ACF)
 */

import type { AstroFeatureRecord, RainfallRecord } from './loaders';
import type { RegionName } from './translations';

const ASTRO_KEYS = [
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

export const OPERATIONALIZED_RULES: readonly {
  ruleId: string;
  label: string;
  claimed: 'Wet (+)' | 'Dry (-)';
  predicate: (a: AstroFeatureRecord) => boolean;
}[] = [
  {
    ruleId: 'KP-08 / KP-09',
    label: 'Caitra Śukla Pratipadā on Mon / Wed / Thu / Fri (KP 8–9)',
    claimed: 'Wet (+)',
    predicate: (a) => a.caitra_benefic_score === 1,
  },
  {
    ruleId: 'KP-09 (Dry)',
    label: 'Caitra Śukla Pratipadā on Sun / Tue / Sat (KP 9)',
    claimed: 'Dry (-)',
    predicate: (a) => a.caitra_benefic_score === -1,
  },
  {
    ruleId: 'KP-07',
    label: 'Phālguna Śukla Rohiṇī Yoga (KP 7)',
    claimed: 'Wet (+)',
    predicate: (a) => a.phalguna_rohini_yoga === 1,
  },
  {
    ruleId: 'KP-11',
    label: 'Meṣa Saṅkrānti at daytime (KP 11)',
    claimed: 'Wet (+)',
    predicate: (a) => a.mesa_time_score === 1,
  },
  {
    ruleId: 'NJ-023 (Samudra)',
    label: 'Meṣa Saṅkrānti Samudra / Sarit Nāḍī (NJ 23)',
    claimed: 'Wet (+)',
    predicate: (a) => a.samudra_cakra_score >= 0.5,
  },
  {
    ruleId: 'NJ-023 (Parvata)',
    label: 'Meṣa Saṅkrānti Parvata / dry zone (NJ 23)',
    claimed: 'Dry (-)',
    predicate: (a) => a.samudra_cakra_score === -1,
  },
  {
    ruleId: 'NJ-003 / NJ-005',
    label: 'Saptanāḍī positive water balance on 31 May (NJ 3–5)',
    claimed: 'Wet (+)',
    predicate: (a) => a.saptanadi_water_balance > 0,
  },
  {
    ruleId: 'KP-18 / NJ-022',
    label: 'Mars ahead of Sun on 31 May (KP 18 / NJ 22)',
    claimed: 'Dry (-)',
    predicate: (a) => a.mars_ahead_of_sun === 1,
  },
  {
    ruleId: 'KP-18 / NM-006',
    label: 'Saturn or Mars in dry nakṣatras on 31 May (KP 18 / NM 6)',
    claimed: 'Dry (-)',
    predicate: (a) => a.saturn_mars_dry_naks >= 1,
  },
  {
    ruleId: 'NM-12.14',
    label: 'Makara Saṅkrānti on benefic weekday (NM 12.14)',
    claimed: 'Wet (+)',
    predicate: (a) => a.makara_weekday_benefic === 1,
  },
  {
    ruleId: 'BS-Ch.8',
    label: 'Jupiter northern sidereal hemisphere (BS Ch. 8)',
    claimed: 'Wet (+)',
    predicate: (a) => a.jupiter_sidereal_sin >= 0,
  },
  {
    ruleId: 'BS-9.37 / NJ-JP8',
    label: 'Venus–Jupiter wide angular separation on 31 May (BS 9.37)',
    claimed: 'Wet (+)',
    predicate: (a) => a.venus_jupiter_sep_cos < -0.5,
  },
  {
    ruleId: 'GS-004',
    label: 'Kārttika Pūrṇimā benefic weekday/tithi score (GS 4)',
    claimed: 'Wet (+)',
    predicate: (a) => a.gs_karttika_purnima_score === 1,
  },
  {
    ruleId: 'GS-064',
    label: 'Venus combust during Phālguna (GS 64)',
    claimed: 'Dry (-)',
    predicate: (a) => a.gs_venus_combust_phalguna === 1,
  },
  {
    ruleId: 'GS-071',
    label: 'Five Sundays in Caitra month (GS 71)',
    claimed: 'Dry (-)',
    predicate: (a) => a.gs_five_sundays_caitra === 1,
  },
  {
    ruleId: 'GS-080',
    label: 'Jyeṣṭha Śukla Pratipadā benefic score (GS 80)',
    claimed: 'Wet (+)',
    predicate: (a) => a.gs_jyestha_pratipada_score === 1,
  },
] as const;

interface RowXY {
  year: number;
  x: number[];
  y: number;
}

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

// Exact Chi-squared upper-tail p-value for Ljung-Box Q(h)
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

function chiSquareUpperTailP(qStat: number, df: number): number {
  if (qStat <= 0 || df <= 0) return 1.0;
  return regularizedGammaQ(df / 2.0, qStat / 2.0);
}

export interface ResidualDiagnosticSummary {
  bias_mm: number;
  resid_std_mm: number;
  lag1_acf: number;
  acf: number[];
  ci_bound: number;
  lb_q5: number;
  lb_p5: number;
  lb_q10: number;
  lb_p10: number;
  white_noise_verdict: string;
}

export function computeLjungBox(
  residuals: number[],
  maxLag = 10,
): ResidualDiagnosticSummary {
  const n = residuals.length;
  const meanE = residuals.reduce((a, b) => a + b, 0) / Math.max(1, n);
  const centered = residuals.map((e) => e - meanE);
  const denom = centered.reduce((a, b) => a + b * b, 0);
  const residStd = Math.sqrt(denom / Math.max(1, n - 1));

  const acf: number[] = [];
  for (let lag = 1; lag <= maxLag; lag++) {
    let num = 0;
    for (let t = lag; t < n; t++) num += centered[t] * centered[t - lag];
    acf.push(denom > 1e-12 ? Number((num / denom).toFixed(4)) : 0);
  }

  let q5 = 0;
  let q10 = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    const r = acf[lag - 1];
    const term = (r * r) / Math.max(1, n - lag);
    if (lag <= 5) q5 += term;
    q10 += term;
  }
  q5 *= n * (n + 2);
  q10 *= n * (n + 2);

  const p5 = chiSquareUpperTailP(q5, 5);
  const p10 = chiSquareUpperTailP(q10, 10);

  return {
    bias_mm: Number(meanE.toFixed(2)),
    resid_std_mm: Number(residStd.toFixed(2)),
    lag1_acf: acf[0] ?? 0,
    acf,
    ci_bound: Number((1.96 / Math.sqrt(Math.max(1, n))).toFixed(4)),
    lb_q5: Number(q5.toFixed(3)),
    lb_p5: Number(p5.toFixed(4)),
    lb_q10: Number(q10.toFixed(3)),
    lb_p10: Number(p10.toFixed(4)),
    white_noise_verdict:
      p5 >= 0.05 && p10 >= 0.05
        ? 'White noise (p ≥ 0.05)'
        : 'Autocorrelated (p < 0.05)',
  };
}

function computeBasicMetrics(yTrue: number[], yPred: number[]) {
  const n = yTrue.length;
  let absSum = 0;
  let sqSum = 0;
  let apeSum = 0;
  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    apeSum += Math.abs(err) / Math.max(1e-6, Math.abs(yTrue[i]));
  }
  return {
    mae_mm: Number((absSum / n).toFixed(3)),
    rmse_mm: Number(Math.sqrt(sqSum / n).toFixed(3)),
    mape_pct: Number(((apeSum / n) * 100).toFixed(2)),
  };
}

function buildRegionFeatureRows(
  rainfall: RainfallRecord[],
  astroFeatures: AstroFeatureRecord[],
  region: RegionName,
) {
  const rows = rainfall
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);
  const astroMap = new Map<number, AstroFeatureRecord>();
  for (const a of astroFeatures) astroMap.set(a.year, a);

  const rainRows: RowXY[] = [];
  const astroRows: RowXY[] = [];
  const hybridRows: RowXY[] = [];
  const lag1ByYear = new Map<number, number>();

  for (let i = 3; i < rows.length; i++) {
    const r = rows[i];
    const astro = astroMap.get(r.year);
    if (!astro) continue;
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
    const xAstro = ASTRO_KEYS.map((k) => Number(astro[k]));
    rainRows.push({ year: r.year, x: xRain, y: r.JJAS });
    astroRows.push({ year: r.year, x: xAstro, y: r.JJAS });
    hybridRows.push({ year: r.year, x: [...xRain, ...xAstro], y: r.JJAS });
    lag1ByYear.set(r.year, rows[i - 1].JJAS);
  }
  return { rainRows, astroRows, hybridRows, lag1ByYear };
}

export interface InteractiveModelEval {
  model: string;
  mae_mm: number;
  rmse_mm: number;
  mape_pct: number;
  skill_vs_naive_pct: number;
  skill_vs_clim_pct: number;
  beats_naive: boolean;
  beats_clim: boolean;
  diagnostics: ResidualDiagnosticSummary;
  residualsByYear: { year: number; observed: number; predicted: number; residual: number }[];
}

export function runInteractiveRollingCV(
  rainfall: RainfallRecord[],
  astroFeatures: AstroFeatureRecord[],
  region: RegionName,
  mode: 'expanding' | 'sliding',
  windowSize: number,
): {
  testWindow: string;
  nTest: number;
  results: InteractiveModelEval[];
} {
  const { rainRows, astroRows, hybridRows, lag1ByYear } =
    buildRegionFeatureRows(rainfall, astroFeatures, region);

  const startYear = 1966;
  const testYears = rainRows
    .filter((r) => r.year >= startYear)
    .map((r) => r.year);
  const yTrue = testYears.map((yr) => rainRows.find((r) => r.year === yr)!.y);

  const modelNames = [
    'Climatology',
    'Naïve Persistence',
    'Ridge ML',
    'Astro-Only Ridge',
    'Ridge + Astro Hybrid',
  ] as const;

  const preds: Record<string, number[]> = {};
  for (const m of modelNames) preds[m] = [];

  for (const targetYear of testYears) {
    const minTrain = mode === 'expanding' ? 1874 : targetYear - windowSize;
    const trRain = rainRows.filter(
      (r) => r.year >= minTrain && r.year < targetYear,
    );
    const teRain = [rainRows.find((r) => r.year === targetYear)!];
    const trAstro = astroRows.filter(
      (r) => r.year >= minTrain && r.year < targetYear,
    );
    const teAstro = [astroRows.find((r) => r.year === targetYear)!];
    const trHyb = hybridRows.filter(
      (r) => r.year >= minTrain && r.year < targetYear,
    );
    const teHyb = [hybridRows.find((r) => r.year === targetYear)!];

    const climMean = trRain.reduce((a, r) => a + r.y, 0) / trRain.length;
    preds['Climatology'].push(climMean);
    preds['Naïve Persistence'].push(lag1ByYear.get(targetYear)!);
    preds['Ridge ML'].push(fitPredictRidge(trRain, teRain, 10.0)[0]);
    preds['Astro-Only Ridge'].push(fitPredictRidge(trAstro, teAstro, 10.0)[0]);
    preds['Ridge + Astro Hybrid'].push(fitPredictRidge(trHyb, teHyb, 10.0)[0]);
  }

  const climM = computeBasicMetrics(yTrue, preds['Climatology']);
  const naiveM = computeBasicMetrics(yTrue, preds['Naïve Persistence']);

  const results: InteractiveModelEval[] = modelNames.map((model) => {
    const yp = preds[model];
    const m = computeBasicMetrics(yTrue, yp);
    const res = yTrue.map((y, i) => y - yp[i]);
    const diag = computeLjungBox(res, 10);
    return {
      model,
      mae_mm: m.mae_mm,
      rmse_mm: m.rmse_mm,
      mape_pct: m.mape_pct,
      skill_vs_naive_pct: Number(
        ((1 - m.rmse_mm / naiveM.rmse_mm) * 100).toFixed(2),
      ),
      skill_vs_clim_pct: Number(
        ((1 - m.rmse_mm / climM.rmse_mm) * 100).toFixed(2),
      ),
      beats_naive: m.rmse_mm < naiveM.rmse_mm,
      beats_clim: m.rmse_mm < climM.rmse_mm,
      diagnostics: diag,
      residualsByYear: testYears.map((yr, i) => ({
        year: yr,
        observed: Number(yTrue[i].toFixed(1)),
        predicted: Number(yp[i].toFixed(1)),
        residual: Number(res[i].toFixed(1)),
      })),
    };
  });

  return {
    testWindow: `${startYear}–2016`,
    nTest: testYears.length,
    results,
  };
}

export function runInteractiveHoldout(
  rainfall: RainfallRecord[],
  astroFeatures: AstroFeatureRecord[],
  region: RegionName,
  trainPct: 70 | 75 | 80 | 85,
): {
  trainWindow: string;
  testWindow: string;
  nTrain: number;
  nTest: number;
  results: InteractiveModelEval[];
} {
  const { rainRows, astroRows, hybridRows, lag1ByYear } =
    buildRegionFeatureRows(rainfall, astroFeatures, region);

  const nTotal = rainRows.length;
  const splitIdx = Math.round((nTotal * trainPct) / 100);
  const trRain = rainRows.slice(0, splitIdx);
  const teRain = rainRows.slice(splitIdx);
  const trAstro = astroRows.slice(0, splitIdx);
  const teAstro = astroRows.slice(splitIdx);
  const trHyb = hybridRows.slice(0, splitIdx);
  const teHyb = hybridRows.slice(splitIdx);

  const yTrue = teRain.map((r) => r.y);
  const climMean = trRain.reduce((a, r) => a + r.y, 0) / trRain.length;

  const preds: Record<string, number[]> = {
    Climatology: yTrue.map(() => climMean),
    'Naïve Persistence': teRain.map((r) => lag1ByYear.get(r.year)!),
    'Ridge ML': fitPredictRidge(trRain, teRain, 10.0),
    'Astro-Only Ridge': fitPredictRidge(trAstro, teAstro, 10.0),
    'Ridge + Astro Hybrid': fitPredictRidge(trHyb, teHyb, 10.0),
  };

  const climM = computeBasicMetrics(yTrue, preds['Climatology']);
  const naiveM = computeBasicMetrics(yTrue, preds['Naïve Persistence']);

  const results: InteractiveModelEval[] = Object.keys(preds).map((model) => {
    const yp = preds[model];
    const m = computeBasicMetrics(yTrue, yp);
    const res = yTrue.map((y, i) => y - yp[i]);
    const diag = computeLjungBox(res, Math.min(10, Math.max(5, teRain.length - 2)));
    return {
      model,
      mae_mm: m.mae_mm,
      rmse_mm: m.rmse_mm,
      mape_pct: m.mape_pct,
      skill_vs_naive_pct: Number(
        ((1 - m.rmse_mm / naiveM.rmse_mm) * 100).toFixed(2),
      ),
      skill_vs_clim_pct: Number(
        ((1 - m.rmse_mm / climM.rmse_mm) * 100).toFixed(2),
      ),
      beats_naive: m.rmse_mm < naiveM.rmse_mm,
      beats_clim: m.rmse_mm < climM.rmse_mm,
      diagnostics: diag,
      residualsByYear: teRain.map((r, i) => ({
        year: r.year,
        observed: Number(yTrue[i].toFixed(1)),
        predicted: Number(yp[i].toFixed(1)),
        residual: Number(res[i].toFixed(1)),
      })),
    };
  });

  return {
    trainWindow: `${trRain[0].year}–${trRain[trRain.length - 1].year}`,
    testWindow: `${teRain[0].year}–${teRain[teRain.length - 1].year}`,
    nTrain: trRain.length,
    nTest: teRain.length,
    results,
  };
}

export interface InteractiveBlockBootstrapResult {
  ruleId: string;
  region: RegionName;
  blockLen: number;
  nBoot: number;
  nActive: number;
  nInactive: number;
  meanActivePct: number;
  meanInactivePct: number;
  obsDiffPct: number;
  ciLowPct: number;
  ciHighPct: number;
  ciIncludesZero: boolean;
  blockNullPValue: number;
}

export function runInteractiveBlockBootstrapRule(
  rainfall: RainfallRecord[],
  astroFeatures: AstroFeatureRecord[],
  region: RegionName,
  ruleId: string,
  blockLen: 3 | 5 | 7,
  nBoot = 2500,
): InteractiveBlockBootstrapResult | null {
  const ruleDef = OPERATIONALIZED_RULES.find((r) => r.ruleId === ruleId);
  if (!ruleDef) return null;

  const astroMap = new Map<number, AstroFeatureRecord>();
  for (const a of astroFeatures) astroMap.set(a.year, a);

  const series = rainfall
    .filter((r) => r.region === region && astroMap.has(r.year))
    .sort((a, b) => a.year - b.year)
    .map((r) => ({
      anom: r.anomaly_pct,
      active: ruleDef.predicate(astroMap.get(r.year)!),
    }));

  const n = series.length;
  if (n < 10) return null;

  let sumA = 0;
  let cntA = 0;
  let sumI = 0;
  let cntI = 0;
  for (const s of series) {
    if (s.active) {
      sumA += s.anom;
      cntA++;
    } else {
      sumI += s.anom;
      cntI++;
    }
  }
  const meanA = cntA > 0 ? sumA / cntA : 0;
  const meanI = cntI > 0 ? sumI / cntI : 0;
  const obsDiff = meanA - meanI;

  const nBlocks = Math.ceil(n / blockLen);
  const seedBase =
    region.length * 97 + ruleId.length * 31 + blockLen * 17;

  // 1) Paired circular block bootstrap for 95% CI
  const rngCI = mulberry32(4100 + seedBase);
  const diffs: number[] = [];
  for (let b = 0; b < nBoot; b++) {
    let sA = 0;
    let cA = 0;
    let sI = 0;
    let cI = 0;
    let idx = 0;
    for (let k = 0; k < nBlocks && idx < n; k++) {
      const start = Math.floor(rngCI() * n);
      for (let j = 0; j < blockLen && idx < n; j++) {
        const pos = (start + j) % n;
        if (series[pos].active) {
          sA += series[pos].anom;
          cA++;
        } else {
          sI += series[pos].anom;
          cI++;
        }
        idx++;
      }
    }
    if (cA > 0 && cI > 0) diffs.push(sA / cA - sI / cI);
  }
  diffs.sort((a, b) => a - b);
  const ciLow = diffs[Math.floor(0.025 * (diffs.length - 1))] ?? 0;
  const ciHigh = diffs[Math.floor(0.975 * (diffs.length - 1))] ?? 0;

  // 2) Block-resampled null distribution (independently resample rainfall blocks vs fixed astronomical timeline)
  const rngNull = mulberry32(8200 + seedBase);
  let extreme = 0;
  for (let b = 0; b < nBoot; b++) {
    let sA = 0;
    let cA = 0;
    let sI = 0;
    let cI = 0;
    let idx = 0;
    for (let k = 0; k < nBlocks && idx < n; k++) {
      const start = Math.floor(rngNull() * n);
      for (let j = 0; j < blockLen && idx < n; j++) {
        const rainPos = (start + j) % n;
        if (series[idx].active) {
          sA += series[rainPos].anom;
          cA++;
        } else {
          sI += series[rainPos].anom;
          cI++;
        }
        idx++;
      }
    }
    const nullDiff = cA > 0 && cI > 0 ? sA / cA - sI / cI : 0;
    if (Math.abs(nullDiff) >= Math.abs(obsDiff) - 1e-12) extreme++;
  }
  const blockNullP = (extreme + 1) / (nBoot + 1);

  return {
    ruleId,
    region,
    blockLen,
    nBoot,
    nActive: cntA,
    nInactive: cntI,
    meanActivePct: Number(meanA.toFixed(2)),
    meanInactivePct: Number(meanI.toFixed(2)),
    obsDiffPct: Number(obsDiff.toFixed(2)),
    ciLowPct: Number(ciLow.toFixed(2)),
    ciHighPct: Number(ciHigh.toFixed(2)),
    ciIncludesZero: ciLow <= 0 && ciHigh >= 0,
    blockNullPValue: Number(blockNullP.toFixed(4)),
  };
}
