/**
 * Client-side reproducible Traditional Knowledge (TK) re-analysis engine.
 * Whenever a user uploads a new/updated TK indicator CSV (columns: `year`, plus
 * one or more numeric/binary indicator columns), this module executes the exact
 * same Part A (binary directional classification) and Part B (Pearson r, Spearman rho,
 * Chi-square, Cramér's V, BH-FDR, and lagged correlations k = -2..+2) pipeline
 * against the selected region's historical rainfall series so Results update live.
 */

import Papa from 'papaparse';
import type {
  LaggedCorrelationRow,
  RainfallRecord,
  RuleClassificationRow,
  StatisticalAssociationRow,
} from './loaders';
import type { RegionName } from './translations';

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

function chiSquareP(chi2: number, df: number): number {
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
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function corrP(r: number, n: number): number {
  if (n <= 2) return 1.0;
  const c = Math.max(-0.9999999, Math.min(0.9999999, r));
  const df = n - 2;
  const t2 = (c * c * df) / (1 - c * c);
  return Math.max(0, Math.min(1, regularizedBetaI(df / (df + t2), df / 2, 0.5)));
}

function pearson(x: number[], y: number[]): { r: number; p: number } {
  const n = x.length;
  if (n < 3) return { r: 0, p: 1 };
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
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
  return { r, p: corrP(r, n) };
}

function avgRanks(vals: number[]): number[] {
  const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(vals.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[indexed[k].i] = rank;
    i = j + 1;
  }
  return out;
}

function spearman(x: number[], y: number[]): { rho: number; p: number } {
  const { r, p } = pearson(avgRanks(x), avgRanks(y));
  return { rho: r, p };
}

function chiSquareCramersV(catX: string[], catY: string[]) {
  const n = catX.length;
  const xl = Array.from(new Set(catX)).sort();
  const yl = Array.from(new Set(catY)).sort();
  if (xl.length < 2 || yl.length < 2 || n === 0) {
    return { chi2: 0, df: 0, p: 1, cramersV: 0 };
  }
  const xm = new Map(xl.map((l, i) => [l, i]));
  const ym = new Map(yl.map((l, i) => [l, i]));
  const tbl = Array.from({ length: xl.length }, () =>
    new Array<number>(yl.length).fill(0),
  );
  const rs = new Array<number>(xl.length).fill(0);
  const cs = new Array<number>(yl.length).fill(0);
  for (let i = 0; i < n; i++) {
    const xi = xm.get(catX[i])!;
    const yi = ym.get(catY[i])!;
    tbl[xi][yi]++;
    rs[xi]++;
    cs[yi]++;
  }
  let chi2 = 0;
  for (let i = 0; i < xl.length; i++) {
    for (let j = 0; j < yl.length; j++) {
      const exp = (rs[i] * cs[j]) / n;
      if (exp > 0) chi2 += ((tbl[i][j] - exp) ** 2) / exp;
    }
  }
  const df = (xl.length - 1) * (yl.length - 1);
  const minD = Math.min(xl.length - 1, yl.length - 1);
  return {
    chi2,
    df,
    p: chiSquareP(chi2, df),
    cramersV: minD > 0 ? Math.sqrt(chi2 / (n * minD)) : 0,
  };
}

function bhFdr(pVals: number[]): number[] {
  const m = pVals.length;
  const ord = pVals.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let minQ = 1.0;
  for (let r = m; r >= 1; r--) {
    const { p, i } = ord[r - 1];
    minQ = Math.min(minQ, (p * m) / r);
    q[i] = Number(Math.min(1, minQ).toFixed(4));
  }
  return q;
}

function classifyAnom(anomPct: number): string {
  if (anomPct < -10) return 'Below normal';
  if (anomPct > 10) return 'Above normal';
  return 'Near normal';
}

export interface CustomTkAnalysisOutput {
  indicatorNames: string[];
  matchedYears: number;
  ruleClassifications: RuleClassificationRow[];
  associations: StatisticalAssociationRow[];
  lagged: LaggedCorrelationRow[];
}

/**
 * Parses an uploaded CSV containing `year` + one or more numeric TK indicator columns
 * and runs the exact Part A + Part B statistical pipeline for all 6 regions and 3 targets.
 */
export function analyzeCustomTkCsv(
  csvText: string,
  rainfall: RainfallRecord[],
  regions: readonly RegionName[],
): { data?: CustomTkAnalysisOutput; error?: string } {
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
  });
  if (!parsed.meta.fields || parsed.meta.fields.length < 2) {
    return {
      error:
        'CSV must have a "year" column plus at least one numeric TK indicator column.',
    };
  }
  const yearField = parsed.meta.fields.find(
    (f) => f.trim().toLowerCase() === 'year',
  );
  if (!yearField) {
    return { error: 'Missing required "year" column (e.g., 1871..2016).' };
  }

  const indicatorCols = parsed.meta.fields.filter(
    (f) => f !== yearField && f.trim().length > 0,
  );
  if (indicatorCols.length === 0) {
    return { error: 'No indicator columns found alongside "year".' };
  }

  const byYear = new Map<number, Record<string, number>>();
  for (const row of parsed.data) {
    const yr = Number(row[yearField]);
    if (!Number.isFinite(yr)) continue;
    const rec: Record<string, number> = {};
    for (const col of indicatorCols) {
      const val = Number(row[col]);
      if (Number.isFinite(val)) rec[col] = val;
    }
    if (Object.keys(rec).length > 0) byYear.set(yr, rec);
  }

  if (byYear.size < 15) {
    return {
      error: `Only ${byYear.size} valid numeric year rows found; need at least 15 overlapping years.`,
    };
  }

  const ruleClassifications: RuleClassificationRow[] = [];
  const associations: StatisticalAssociationRow[] = [];
  const lagged: LaggedCorrelationRow[] = [];
  let maxMatchedYears = 0;

  for (const region of regions) {
    const regRain = rainfall
      .filter((r) => r.region === region)
      .sort((a, b) => a.year - b.year);
    const matched = regRain.filter((r) => byYear.has(r.year));
    if (matched.length > maxMatchedYears) maxMatchedYears = matched.length;
    if (matched.length < 10) continue;

    const rainByYear = new Map<number, RainfallRecord>();
    for (const r of regRain) rainByYear.set(r.year, r);

    // Part A: Binary directional rule classification (active if value > median or > 0)
    for (const col of indicatorCols) {
      const pairs = matched
        .map((r) => ({ r, v: byYear.get(r.year)![col] }))
        .filter((p) => Number.isFinite(p.v));
      if (pairs.length < 10) continue;

      const sortedVals = pairs.map((p) => p.v).sort((a, b) => a - b);
      const uniqueCount = new Set(sortedVals).size;
      const threshold =
        uniqueCount <= 3 ? 0 : sortedVals[Math.floor(sortedVals.length / 2)];
      const isDryNamed = /dry|drought|deficit|scarc|less/i.test(col);

      let tp = 0;
      let fp = 0;
      let fn = 0;
      let tn = 0;
      for (const { r, v } of pairs) {
        const predPos = v > threshold;
        const actualPos = isDryNamed ? r.anomaly_pct < 0 : r.anomaly_pct > 0;
        if (predPos && actualPos) tp++;
        else if (predPos && !actualPos) fp++;
        else if (!predPos && actualPos) fn++;
        else tn++;
      }
      const total = tp + fp + fn + tn;
      const acc = (tp + tn) / Math.max(1, total);
      const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
      const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
      const spec = tn + fp > 0 ? tn / (tn + fp) : 0;
      const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
      const balAcc = (rec + spec) / 2;

      ruleClassifications.push({
        region,
        rule_id: `CUSTOM · ${col}`,
        indicator: col,
        source: 'Uploaded TK Update',
        claimed_direction: isDryNamed ? 'Dry (-)' : 'Wet (+)',
        target_definition: isDryNamed ? 'JJAS Anomaly < 0%' : 'JJAS Anomaly > 0%',
        tp,
        fp,
        fn,
        tn,
        accuracy: Number(acc.toFixed(4)),
        precision: Number(prec.toFixed(4)),
        recall: Number(rec.toFixed(4)),
        f1_score: Number(f1.toFixed(4)),
        balanced_accuracy: Number(balAcc.toFixed(4)),
      });
    }

    // Part B.1: Pearson, Spearman, Chi-Square & Cramér's V across JJAS, MAM, ANN
    for (const target of ['JJAS', 'MAM', 'ANN'] as const) {
      const refRows = regRain.filter((r) => r.year >= 1871 && r.year <= 1995);
      const refMean =
        refRows.reduce((a, r) => a + r[target], 0) / Math.max(1, refRows.length);

      const batch: { row: StatisticalAssociationRow; pp: number; sp: number; cp: number }[] =
        [];
      for (const col of indicatorCols) {
        const pairs = matched
          .map((r) => ({ r, v: byYear.get(r.year)![col] }))
          .filter((p) => Number.isFinite(p.v));
        if (pairs.length < 10) continue;

        const xs = pairs.map((p) => p.v);
        const ys = pairs.map((p) => p.r[target]);
        const yCats = pairs.map((p) =>
          classifyAnom((p.r[target] / refMean - 1) * 100),
        );

        const uniq = Array.from(new Set(xs));
        const xCats =
          uniq.length <= 4
            ? xs.map((v) => String(v))
            : (() => {
                const s = [...xs].sort((a, b) => a - b);
                const q1 = s[Math.floor(s.length / 3)];
                const q2 = s[Math.floor((2 * s.length) / 3)];
                return xs.map((v) => (v <= q1 ? 'Low' : v >= q2 ? 'High' : 'Mid'));
              })();

        const pr = pearson(xs, ys);
        const sp = spearman(xs, ys);
        const cs = chiSquareCramersV(xCats, yCats);

        batch.push({
          pp: pr.p,
          sp: sp.p,
          cp: cs.p,
          row: {
            region,
            target_var: target,
            rule_id: `CUSTOM · ${col}`,
            indicator_key: `custom__${col}`,
            indicator_label: `${col} (Uploaded TK Update)`,
            source: 'Uploaded TK Update',
            n_years: pairs.length,
            pearson_r: Number(pr.r.toFixed(4)),
            pearson_p: Number(pr.p.toFixed(4)),
            pearson_q: 1,
            spearman_rho: Number(sp.rho.toFixed(4)),
            spearman_p: Number(sp.p.toFixed(4)),
            spearman_q: 1,
            chi2_stat: Number(cs.chi2.toFixed(3)),
            chi2_df: cs.df,
            chi2_p: Number(cs.p.toFixed(4)),
            chi2_q: 1,
            cramers_v: Number(cs.cramersV.toFixed(4)),
          },
        });
      }

      const qp = bhFdr(batch.map((b) => b.pp));
      const qs = bhFdr(batch.map((b) => b.sp));
      const qc = bhFdr(batch.map((b) => b.cp));
      batch.forEach((b, idx) => {
        b.row.pearson_q = qp[idx];
        b.row.spearman_q = qs[idx];
        b.row.chi2_q = qc[idx];
        associations.push(b.row);
      });
    }

    // Part B.2: Lagged correlations k = -2..+2 vs JJAS
    for (const col of indicatorCols) {
      for (const lag of [-2, -1, 0, 1, 2] as const) {
        const xs: number[] = [];
        const ys: number[] = [];
        for (const r of matched) {
          const v = byYear.get(r.year)![col];
          const targetRec = rainByYear.get(r.year + lag);
          if (Number.isFinite(v) && targetRec) {
            xs.push(v);
            ys.push(targetRec.JJAS);
          }
        }
        if (xs.length < 10) continue;
        const pr = pearson(xs, ys);
        const sp = spearman(xs, ys);
        lagged.push({
          region,
          rule_id: `CUSTOM · ${col}`,
          indicator_key: `custom__${col}`,
          indicator_label: `${col} (Uploaded TK Update)`,
          lag_years: lag,
          n_pairs: xs.length,
          pearson_r: Number(pr.r.toFixed(4)),
          pearson_p: Number(pr.p.toFixed(4)),
          spearman_rho: Number(sp.rho.toFixed(4)),
          spearman_p: Number(sp.p.toFixed(4)),
          ci_95_bound: Number((1.96 / Math.sqrt(xs.length)).toFixed(4)),
        });
      }
    }
  }

  return {
    data: {
      indicatorNames: indicatorCols,
      matchedYears: maxMatchedYears,
      ruleClassifications,
      associations,
      lagged,
    },
  };
}
