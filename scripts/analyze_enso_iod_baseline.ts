/**
 * NOAA PSL HadISST1.1 ENSO (Niño 3.4) & Indian Ocean Dipole (DMI) Physical Baseline
 * & Controlled Traditional Knowledge Falsification Pipeline (1870–2026)
 *
 * Verbatim user-uploaded sources:
 *  - public/assets/aistudio/dmi.had.long_6f5772b2.csv (1870–2026, missing -9999)
 *  - public/assets/aistudio/nino34.long.anom_b7d902ed.csv (1870–2026, missing -99.99 / -9999)
 *
 * Outputs in public/assets/aistudio/:
 *  1. climate_drivers_annual_1870_2026.csv
 *  2. climate_drivers_correlations.csv
 *  3. climate_physical_vs_tk_ablation.csv
 *  4. climate_partial_corr_tk_tests.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const ASSET_DIR = path.resolve('public/assets/aistudio');

function parseMonthlySeries(filename: string): Map<number, Map<number, number>> {
  const raw = fs.readFileSync(path.join(ASSET_DIR, filename), 'utf8');
  const lines = raw.split(/\r?\n/).slice(1); // skip header
  const byYear = new Map<number, Map<number, number>>();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(',');
    if (parts.length < 2) continue;
    const dateStr = parts[0].trim();
    const val = Number(parts[1].trim());
    if (!Number.isFinite(val) || val <= -90 || Math.abs(val) > 50) continue;
    const m = dateStr.match(/^(\d{4})-(\d{2})-/);
    if (!m) continue;
    const yr = Number(m[1]);
    const mo = Number(m[2]);
    if (!byYear.has(yr)) byYear.set(yr, new Map());
    byYear.get(yr)!.set(mo, val);
  }
  return byYear;
}

function meanVals(vals: number[]): number | null {
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function seasonMean(
  byYear: Map<number, Map<number, number>>,
  year: number,
  months: Array<[number, number]>, // [yearOffset, month]
): number | null {
  const vals: number[] = [];
  for (const [yOff, mo] of months) {
    const v = byYear.get(year + yOff)?.get(mo);
    if (v !== undefined) vals.push(v);
  }
  return vals.length === months.length ? meanVals(vals) : null;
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

function pearsonR(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 3) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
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
  const d = Math.sqrt(dx * dy);
  return d > 1e-12 ? num / d : 0;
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

function spearmanRho(xs: number[], ys: number[]): number {
  if (xs.length < 3) return 0;
  return pearsonR(rankArray(xs), rankArray(ys));
}

function corrPValue(r: number, n: number): number {
  if (n <= 3) return 1;
  const clamped = Math.max(-0.999999, Math.min(0.999999, r));
  // Fisher z approximation (accurate for n >= 20)
  const z = 0.5 * Math.log((1 + clamped) / (1 - clamped)) * Math.sqrt(n - 3);
  return twoSidedNormalP(z);
}

function benjaminiHochberg(pValues: number[]): number[] {
  const m = pValues.length;
  const idx = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let prev = 1;
  for (let k = m - 1; k >= 0; k--) {
    prev = Math.min(prev, Math.min(1, (idx[k].p * m) / (k + 1)));
    q[idx[k].i] = prev;
  }
  return q;
}

/** Solve A x = b via Gaussian elimination with partial pivoting */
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

/** Fit standardized Ridge regression (intercept unpenalized) */
function fitRidge(X: number[][], y: number[], lambda: number) {
  const n = X.length;
  const p = X[0].length;
  const means = new Array<number>(p).fill(0);
  const stds = new Array<number>(p).fill(1);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[i][j];
    means[j] = s / n;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = X[i][j] - means[j];
      v += d * d;
    }
    stds[j] = Math.sqrt(v / Math.max(1, n)) || 1;
  }
  const yMean = y.reduce((a, b) => a + b, 0) / n;

  // Z^T Z + lambda I
  const Z = X.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const yc = y[i] - yMean;
    for (let j = 0; j < p; j++) {
      Xty[j] += Z[i][j] * yc;
      for (let k = 0; k < p; k++) {
        XtX[j][k] += Z[i][j] * Z[i][k];
      }
    }
  }
  for (let j = 0; j < p; j++) XtX[j][j] += lambda;

  const beta = solveLinear(XtX, Xty);
  return {
    predict(xRow: number[]): number {
      let pred = yMean;
      for (let j = 0; j < p; j++) {
        pred += ((xRow[j] - means[j]) / stds[j]) * beta[j];
      }
      return pred;
    },
  };
}

function evalPredictions(actual: number[], pred: number[]) {
  const n = actual.length;
  let absSum = 0;
  let sqSum = 0;
  let climSq = 0;
  const meanAct = actual.reduce((a, b) => a + b, 0) / Math.max(1, n);
  for (let i = 0; i < n; i++) {
    const e = pred[i] - actual[i];
    absSum += Math.abs(e);
    sqSum += e * e;
    climSq += (actual[i] - meanAct) * (actual[i] - meanAct);
  }
  const mae = absSum / n;
  const rmse = Math.sqrt(sqSum / n);
  const msess = climSq > 1e-12 ? 1 - sqSum / climSq : 0;
  const r = pearsonR(actual, pred);
  return { mae, rmse, msess, r, sqErrs: actual.map((a, i) => (pred[i] - a) ** 2) };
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

function main() {
  const dmiMonthly = parseMonthlySeries('dmi.had.long_6f5772b2.csv');
  const ninoMonthly = parseMonthlySeries('nino34.long.anom_b7d902ed.csv');

  // Load IITM rainfall (1871-2016)
  const iitmRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(ASSET_DIR, 'rainfall_clean_mm_6b4ab5ac.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;

  const iitmByRegionYear = new Map<string, Map<number, { jjas: number; mam: number; anom: number }>>();
  const regionMeans = new Map<string, number>();
  const regGroups = new Map<string, Array<{ year: number; jjas: number; mam: number }>>();
  for (const r of iitmRaw) {
    const reg = (r.region ?? '').trim();
    const yr = Number(r.year);
    const jjas = Number(r.JJAS);
    const mam = Number(r.MAM);
    if (!reg || !Number.isFinite(yr) || !Number.isFinite(jjas)) continue;
    if (!regGroups.has(reg)) regGroups.set(reg, []);
    regGroups.get(reg)!.push({ year: yr, jjas, mam });
  }
  for (const [reg, rows] of regGroups.entries()) {
    const refRows = rows.filter((x) => x.year >= 1871 && x.year <= 1995);
    const refMean = refRows.reduce((a, b) => a + b.jjas, 0) / refRows.length;
    regionMeans.set(reg, refMean);
    const ym = new Map<number, { jjas: number; mam: number; anom: number }>();
    for (const x of rows) {
      ym.set(x.year, {
        jjas: x.jjas,
        mam: x.mam,
        anom: ((x.jjas - refMean) / refMean) * 100,
      });
    }
    iitmByRegionYear.set(reg, ym);
  }

  // Load 0.25° Gridded Regional Annual (1901-2024)
  const gridRegRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(ASSET_DIR, 'imd_gridded_regional_annual.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
  const gridByRegionYear = new Map<string, Map<number, number>>();
  for (const r of gridRegRaw) {
    const reg = (r.region ?? '').trim();
    const yr = Number(r.year);
    const anom = Number(r.anomaly_pct);
    if (!reg || !Number.isFinite(yr) || !Number.isFinite(anom)) continue;
    if (!gridByRegionYear.has(reg)) gridByRegionYear.set(reg, new Map());
    gridByRegionYear.get(reg)!.set(yr, anom);
  }

  // Load IMD Kerala Onset (1870-2026)
  const onsetRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(ASSET_DIR, 'imd_kerala_onset_1870_2026.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
  const onsetByYear = new Map<number, number>();
  for (const r of onsetRaw) {
    const yr = Number(r.year);
    const d = Number(r.days_from_june1);
    if (Number.isFinite(yr) && Number.isFinite(d)) onsetByYear.set(yr, d);
  }

  // Load IMD LRF Annual (1988-2026)
  const lrfRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(ASSET_DIR, 'imd_lrf_all_india_1988_2026.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
  const lrfResidByYear = new Map<number, { actual: number; fcst: number; resid: number }>();
  for (const r of lrfRaw) {
    const yr = Number(r.year);
    const act = Number(r.actual_pct_lpa);
    const fcst = Number(r.forecast_pct_lpa);
    if (Number.isFinite(yr) && Number.isFinite(act) && Number.isFinite(fcst)) {
      lrfResidByYear.set(yr, { actual: act, fcst, resid: act - fcst });
    }
  }

  // Load Astro Features (1871-2016)
  const astroRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(ASSET_DIR, 'astro_features_1871_2016.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
  const astroByYear = new Map<number, Record<string, number>>();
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
    'gs_jyestha_pratipada_score',
  ];
  const ASTRO_LABELS: Record<string, string> = {
    caitra_benefic_score: 'Caitra Śukla Pratipadā Benefic Score',
    mesa_time_score: 'Meṣa Saṅkrānti Time-of-Day Score',
    mesa_weekday_benefic: 'Meṣa Saṅkrānti Weekday Ruler',
    samudra_cakra_score: 'Samudra Cakra Lunar-Solar Score',
    makara_weekday_benefic: 'Makara Saṅkrānti Weekday Ruler',
    saptanadi_water_balance: 'Saptanāḍī Water Balance (31 May)',
    mars_ahead_of_sun: 'Mars Ahead of Sun (KP 75–78)',
    jupiter_sidereal_sin: 'Jupiter Sidereal Cycle (sin λ)',
    jupiter_sidereal_cos: 'Jupiter Sidereal Cycle (cos λ)',
    saturn_mars_dry_naks: 'Saturn / Mars in Dry Nakṣatras',
    venus_jupiter_sep_cos: 'Venus–Jupiter Separation (cos Δλ)',
    phalguna_rohini_yoga: 'Phālguna Rohiṇī Yoga',
    gs_karttika_purnima_score: 'Gārgī Saṃhitā Kārttika Pūrṇimā',
    gs_jyestha_pratipada_score: 'Gārgī Saṃhitā Jyeṣṭha Pratipadā',
  };

  for (const r of astroRaw) {
    const yr = Number(r.year);
    if (!Number.isFinite(yr)) continue;
    const rec: Record<string, number> = {};
    for (const c of ASTRO_COLS) rec[c] = Number(r[c] ?? 0);
    astroByYear.set(yr, rec);
  }

  // 1. Build climate_drivers_annual_1870_2026.csv
  interface DriverAnnualRow {
    year: number;
    nino34_djf: number | null;
    nino34_mam: number | null;
    nino34_may: number | null;
    nino34_tendency: number | null;
    nino34_jjas: number | null;
    dmi_djf: number | null;
    dmi_mam: number | null;
    dmi_may: number | null;
    dmi_tendency: number | null;
    dmi_jjas: number | null;
    dmi_son: number | null;
    enso_phase_jjas: string;
    iod_phase_jjas: string;
    iitm_all_india_anom_pct: number | null;
    gridded_all_india_anom_pct: number | null;
    imd_lrf_residual_pct: number | null;
    kerala_onset_days_june1: number | null;
  }

  const annualDrivers: DriverAnnualRow[] = [];
  const driverByYear = new Map<number, DriverAnnualRow>();

  for (let yr = 1870; yr <= 2026; yr++) {
    const ninoDjf = seasonMean(ninoMonthly, yr, [[-1, 12], [0, 1], [0, 2]]);
    const ninoMam = seasonMean(ninoMonthly, yr, [[0, 3], [0, 4], [0, 5]]);
    const ninoMay = ninoMonthly.get(yr)?.get(5) ?? null;
    const ninoJjas = seasonMean(ninoMonthly, yr, [[0, 6], [0, 7], [0, 8], [0, 9]]);
    const ninoTend =
      ninoMam !== null && ninoDjf !== null ? ninoMam - ninoDjf : null;

    const dmiDjf = seasonMean(dmiMonthly, yr, [[-1, 12], [0, 1], [0, 2]]);
    const dmiMam = seasonMean(dmiMonthly, yr, [[0, 3], [0, 4], [0, 5]]);
    const dmiMay = dmiMonthly.get(yr)?.get(5) ?? null;
    const dmiJjas = seasonMean(dmiMonthly, yr, [[0, 6], [0, 7], [0, 8], [0, 9]]);
    const dmiSon = seasonMean(dmiMonthly, yr, [[0, 9], [0, 10], [0, 11]]);
    const dmiTend =
      dmiMam !== null && dmiDjf !== null ? dmiMam - dmiDjf : null;

    const ensoPhase =
      ninoJjas === null
        ? 'Missing'
        : ninoJjas >= 0.5
          ? 'El Niño'
          : ninoJjas <= -0.5
            ? 'La Niña'
            : 'Neutral';
    const iodPhase =
      dmiJjas === null
        ? 'Missing'
        : dmiJjas >= 0.4
          ? 'Positive IOD'
          : dmiJjas <= -0.4
            ? 'Negative IOD'
            : 'Neutral';

    const row: DriverAnnualRow = {
      year: yr,
      nino34_djf: ninoDjf !== null ? Number(ninoDjf.toFixed(3)) : null,
      nino34_mam: ninoMam !== null ? Number(ninoMam.toFixed(3)) : null,
      nino34_may: ninoMay !== null ? Number(ninoMay.toFixed(3)) : null,
      nino34_tendency: ninoTend !== null ? Number(ninoTend.toFixed(3)) : null,
      nino34_jjas: ninoJjas !== null ? Number(ninoJjas.toFixed(3)) : null,
      dmi_djf: dmiDjf !== null ? Number(dmiDjf.toFixed(3)) : null,
      dmi_mam: dmiMam !== null ? Number(dmiMam.toFixed(3)) : null,
      dmi_may: dmiMay !== null ? Number(dmiMay.toFixed(3)) : null,
      dmi_tendency: dmiTend !== null ? Number(dmiTend.toFixed(3)) : null,
      dmi_jjas: dmiJjas !== null ? Number(dmiJjas.toFixed(3)) : null,
      dmi_son: dmiSon !== null ? Number(dmiSon.toFixed(3)) : null,
      enso_phase_jjas: ensoPhase,
      iod_phase_jjas: iodPhase,
      iitm_all_india_anom_pct:
        iitmByRegionYear.get('All India')?.get(yr)?.anom !== undefined
          ? Number(iitmByRegionYear.get('All India')!.get(yr)!.anom.toFixed(2))
          : null,
      gridded_all_india_anom_pct:
        gridByRegionYear.get('All India')?.get(yr) ?? null,
      imd_lrf_residual_pct:
        lrfResidByYear.get(yr)?.resid !== undefined
          ? Number(lrfResidByYear.get(yr)!.resid.toFixed(2))
          : null,
      kerala_onset_days_june1: onsetByYear.get(yr) ?? null,
    };
    annualDrivers.push(row);
    driverByYear.set(yr, row);
  }

  // 2. Build climate_drivers_correlations.csv
  const corrRows: Record<string, unknown>[] = [];
  const addCorr = (
    targetLabel: string,
    span: string,
    driverName: string,
    timing: 'Pre-Monsoon (Causal)' | 'Concurrent (JJAS)',
    pairs: Array<[number, number]>,
  ) => {
    const xs = pairs.map((p) => p[0]);
    const ys = pairs.map((p) => p[1]);
    const r = pearsonR(xs, ys);
    const rho = spearmanRho(xs, ys);
    const p = corrPValue(r, pairs.length);
    corrRows.push({
      target: targetLabel,
      span,
      driver: driverName,
      timing,
      n_years: pairs.length,
      pearson_r: Number(r.toFixed(4)),
      spearman_rho: Number(rho.toFixed(4)),
      r_squared_pct: Number((r * r * 100).toFixed(2)),
      p_value: Number(p.toFixed(6)),
      significant_005: p < 0.05 ? 'Yes' : 'No',
    });
  };

  const driverSpecs: Array<{
    name: string;
    timing: 'Pre-Monsoon (Causal)' | 'Concurrent (JJAS)';
    getter: (d: DriverAnnualRow) => number | null;
  }> = [
    { name: 'Niño 3.4 (JJAS)', timing: 'Concurrent (JJAS)', getter: (d) => d.nino34_jjas },
    { name: 'Niño 3.4 (May)', timing: 'Pre-Monsoon (Causal)', getter: (d) => d.nino34_may },
    { name: 'Niño 3.4 (MAM−DJF Tendency)', timing: 'Pre-Monsoon (Causal)', getter: (d) => d.nino34_tendency },
    { name: 'IOD DMI (JJAS)', timing: 'Concurrent (JJAS)', getter: (d) => d.dmi_jjas },
    { name: 'IOD DMI (May)', timing: 'Pre-Monsoon (Causal)', getter: (d) => d.dmi_may },
  ];

  // IITM All India (1871-2016)
  for (const ds of driverSpecs) {
    const pairs: Array<[number, number]> = [];
    for (const d of annualDrivers) {
      const xv = ds.getter(d);
      if (xv !== null && d.iitm_all_india_anom_pct !== null) {
        pairs.push([xv, d.iitm_all_india_anom_pct]);
      }
    }
    addCorr('IITM All-India JJAS', '1871–2016', ds.name, ds.timing, pairs);
  }

  // IMD 0.25° Gridded All India & Regions (1901-2024)
  for (const reg of [
    'All India',
    'Northwest India',
    'Central India',
    'East & Northeast India',
    'South Peninsula',
  ]) {
    const gMap = gridByRegionYear.get(reg);
    if (!gMap) continue;
    for (const ds of driverSpecs) {
      const pairs: Array<[number, number]> = [];
      for (const d of annualDrivers) {
        const xv = ds.getter(d);
        const yv = gMap.get(d.year);
        if (xv !== null && yv !== undefined) pairs.push([xv, yv]);
      }
      addCorr(`IMD 0.25° Gridded ${reg}`, '1901–2024', ds.name, ds.timing, pairs);
    }
  }

  // IMD LRF Forecast Residual (1988-2026)
  for (const ds of driverSpecs) {
    const pairs: Array<[number, number]> = [];
    for (const d of annualDrivers) {
      const xv = ds.getter(d);
      if (xv !== null && d.imd_lrf_residual_pct !== null) {
        pairs.push([xv, d.imd_lrf_residual_pct]);
      }
    }
    addCorr('IMD Operational Forecast Residual', '1988–2026', ds.name, ds.timing, pairs);
  }

  // Kerala Monsoon Onset (1870-2026)
  for (const ds of driverSpecs) {
    const pairs: Array<[number, number]> = [];
    for (const d of annualDrivers) {
      const xv = ds.getter(d);
      if (xv !== null && d.kerala_onset_days_june1 !== null) {
        pairs.push([xv, d.kerala_onset_days_june1]);
      }
    }
    addCorr('IMD Kerala Monsoon Onset', '1870–2026', ds.name, ds.timing, pairs);
  }

  // 3. Controlled Expanding-Origin Physical ENSO+IOD vs Traditional Knowledge Ablation (1951-2016 & 1996-2016)
  const ablationOut: Record<string, unknown>[] = [];
  const rng = mulberry32(20260955);

  const evalRegions = [
    'All India',
    'Northwest India',
    'Central India',
    'Northeast India',
    'South Peninsula',
  ];

  for (const reg of evalRegions) {
    const rMap = iitmByRegionYear.get(reg);
    if (!rMap) continue;

    // Build complete rows for 1874..2016 (where lag-1..3 + DJF/MAM/May ENSO+IOD + astro exist)
    interface RowFeat {
      year: number;
      y: number;
      rainLags: number[];
      physPre: number[];
      physConc: number[];
      astro: number[];
    }
    const datasetRows: RowFeat[] = [];
    for (let yr = 1874; yr <= 2016; yr++) {
      const cur = rMap.get(yr);
      const l1 = rMap.get(yr - 1);
      const l2 = rMap.get(yr - 2);
      const l3 = rMap.get(yr - 3);
      const drv = driverByYear.get(yr);
      const ast = astroByYear.get(yr);
      if (
        !cur || !l1 || !l2 || !l3 || !drv || !ast ||
        drv.nino34_djf === null || drv.nino34_mam === null || drv.nino34_may === null ||
        drv.nino34_tendency === null || drv.nino34_jjas === null ||
        drv.dmi_djf === null || drv.dmi_mam === null || drv.dmi_may === null ||
        drv.dmi_tendency === null || drv.dmi_jjas === null
      ) {
        continue;
      }
      datasetRows.push({
        year: yr,
        y: cur.anom,
        rainLags: [l1.anom, l2.anom, l3.anom, cur.mam],
        physPre: [
          drv.nino34_djf,
          drv.nino34_mam,
          drv.nino34_may,
          drv.nino34_tendency,
          drv.dmi_djf,
          drv.dmi_mam,
          drv.dmi_may,
          drv.dmi_tendency,
        ],
        physConc: [
          drv.nino34_jjas,
          drv.dmi_jjas,
          drv.nino34_jjas - drv.nino34_mam,
          drv.dmi_jjas - drv.dmi_mam,
        ],
        astro: ASTRO_COLS.map((c) => ast[c]),
      });
    }

    const windows: Array<{ label: string; startYr: number; endYr: number }> = [
      { label: 'Expanding CV (1951–2016)', startYr: 1951, endYr: 2016 },
      { label: 'Holdout (1996–2016)', startYr: 1996, endYr: 2016 },
    ];

    for (const win of windows) {
      const modelDefs: Array<{
        id: string;
        label: string;
        category: string;
        lambda: number;
        getX: (r: RowFeat) => number[];
      }> = [
        {
          id: 'CLIM',
          label: 'Climatology Baseline (0% Anom)',
          category: 'Baseline',
          lambda: 1,
          getX: () => [],
        },
        {
          id: 'ASTRO-ONLY',
          label: 'Traditional Astro-Only Ridge (14 Rules)',
          category: 'Traditional',
          lambda: 40,
          getX: (r) => r.astro,
        },
        {
          id: 'RAIN-LAG',
          label: 'Rain-Lag Ridge ML (No Ocean Drivers)',
          category: 'Statistical ML',
          lambda: 20,
          getX: (r) => r.rainLags,
        },
        {
          id: 'PHYS-PRE',
          label: 'Physical ENSO + IOD (Pre-31-May Causal)',
          category: 'Physical Climate',
          lambda: 25,
          getX: (r) => r.physPre,
        },
        {
          id: 'PHYS-PRE-ASTRO',
          label: 'Physical ENSO + IOD + Traditional Hybrid',
          category: 'Physical + TK Hybrid',
          lambda: 35,
          getX: (r) => [...r.physPre, ...r.astro],
        },
        {
          id: 'PHYS-ORACLE',
          label: 'Concurrent ENSO + IOD (JJAS Physical Ceiling)',
          category: 'Physical Ceiling',
          lambda: 10,
          getX: (r) => [...r.physPre, ...r.physConc],
        },
        {
          id: 'PHYS-ORACLE-ASTRO',
          label: 'Concurrent ENSO + IOD + Traditional Hybrid',
          category: 'Physical Ceiling + TK',
          lambda: 25,
          getX: (r) => [...r.physPre, ...r.physConc, ...r.astro],
        },
      ];

      const testRows = datasetRows.filter(
        (r) => r.year >= win.startYr && r.year <= win.endYr,
      );
      const actuals = testRows.map((r) => r.y);
      const sqErrByModel = new Map<string, number[]>();
      const metricsByModel = new Map<string, ReturnType<typeof evalPredictions>>();

      for (const m of modelDefs) {
        const preds: number[] = [];
        for (const tr of testRows) {
          const train = datasetRows.filter((r) => r.year < tr.year);
          if (m.id === 'CLIM') {
            const meanTrain = train.reduce((a, b) => a + b.y, 0) / train.length;
            preds.push(meanTrain);
          } else {
            const fitted = fitRidge(
              train.map((r) => m.getX(r)),
              train.map((r) => r.y),
              m.lambda,
            );
            preds.push(fitted.predict(m.getX(tr)));
          }
        }
        const ev = evalPredictions(actuals, preds);
        sqErrByModel.set(m.id, ev.sqErrs);
        metricsByModel.set(m.id, ev);
      }

      const physPreEv = metricsByModel.get('PHYS-PRE')!;
      const physPreSq = sqErrByModel.get('PHYS-PRE')!;

      for (const m of modelDefs) {
        const ev = metricsByModel.get(m.id)!;
        const deltaRmseVsPhys = ev.rmse - physPreEv.rmse;

        // Paired bootstrap p-value of beating PHYS-PRE (for hybrids/competitors)
        let probBeatsPhys = 0;
        const mySq = sqErrByModel.get(m.id)!;
        const B = 1000;
        for (let b = 0; b < B; b++) {
          let s1 = 0;
          let s2 = 0;
          for (let i = 0; i < actuals.length; i++) {
            const idx = Math.floor(rng() * actuals.length);
            s1 += mySq[idx];
            s2 += physPreSq[idx];
          }
          if (s1 < s2) probBeatsPhys += 1;
        }

        ablationOut.push({
          region: reg,
          eval_window: win.label,
          model_id: m.id,
          model_label: m.label,
          category: m.category,
          n_test_years: actuals.length,
          mae_pct_lpa: Number(ev.mae.toFixed(2)),
          rmse_pct_lpa: Number(ev.rmse.toFixed(2)),
          pearson_r: Number(ev.r.toFixed(3)),
          msess_vs_clim: Number(ev.msess.toFixed(3)),
          delta_rmse_vs_phys_pre: Number(deltaRmseVsPhys.toFixed(2)),
          prob_beats_phys_pre_pct: Number(((probBeatsPhys / B) * 100).toFixed(1)),
        });
      }
    }
  }

  // 4. Controlled Partial-Correlation Test: Regress out ENSO + IOD (JJAS & MAM) from All-India JJAS (1871-2016)
  const ctrlYears: number[] = [];
  const ctrlY: number[] = [];
  const ctrlPhysX: number[][] = [];
  for (let yr = 1871; yr <= 2016; yr++) {
    const d = driverByYear.get(yr);
    const a = astroByYear.get(yr);
    if (
      !d || !a ||
      d.iitm_all_india_anom_pct === null ||
      d.nino34_jjas === null || d.dmi_jjas === null ||
      d.nino34_mam === null || d.dmi_mam === null
    ) {
      continue;
    }
    ctrlYears.push(yr);
    ctrlY.push(d.iitm_all_india_anom_pct);
    ctrlPhysX.push([d.nino34_jjas, d.dmi_jjas, d.nino34_mam, d.dmi_mam]);
  }

  // Fit OLS (tiny ridge 1e-6) for Physical ENSO+IOD model on All-India JJAS
  const physOls = fitRidge(ctrlPhysX, ctrlY, 1e-6);
  const physPredAll = ctrlPhysX.map((x) => physOls.predict(x));
  const physR2 = pearsonR(ctrlY, physPredAll) ** 2;
  const residAfterEnsoIod = ctrlY.map((y, i) => y - physPredAll[i]);

  const partialRaw: Array<Record<string, unknown> & { p_part: number }> = [];
  for (const col of ASTRO_COLS) {
    const xVec = ctrlYears.map((yr) => astroByYear.get(yr)![col]);
    // Residualize X against ENSO+IOD too (true Frisch-Waugh-Lovell partial correlation!)
    const xOls = fitRidge(ctrlPhysX, xVec, 1e-6);
    const xResid = xVec.map((xv, i) => xv - xOls.predict(ctrlPhysX[i]));

    const rawR = pearsonR(xVec, ctrlY);
    const rawP = corrPValue(rawR, ctrlY.length);
    const partR = pearsonR(xResid, residAfterEnsoIod);
    const partP = corrPValue(partR, ctrlY.length - 4);

    partialRaw.push({
      feature_id: col,
      feature_label: ASTRO_LABELS[col] ?? col,
      n_years: ctrlYears.length,
      phys_enso_iod_r2_pct: Number((physR2 * 100).toFixed(2)),
      raw_pearson_r: Number(rawR.toFixed(4)),
      raw_p_value: Number(rawP.toFixed(4)),
      partial_r_after_enso_iod: Number(partR.toFixed(4)),
      partial_r2_pct: Number((partR * partR * 100).toFixed(2)),
      partial_p_value: Number(partP.toFixed(4)),
      p_part: partP,
    });
  }

  const partQ = benjaminiHochberg(partialRaw.map((r) => r.p_part));
  const partialOut: Record<string, unknown>[] = partialRaw.map((r, i) => {
    const { p_part: _drop, ...rest } = r;
    const q = partQ[i];
    return {
      ...rest,
      bh_fdr_q: Number(q.toFixed(4)),
      verdict:
        q < 0.05
          ? 'supported'
          : Number(r.partial_p_value) < 0.05
            ? 'weak (fails FDR)'
            : 'not supported',
    };
  });

  // Write all 4 CSVs
  fs.writeFileSync(
    path.join(ASSET_DIR, 'climate_drivers_annual_1870_2026.csv'),
    toCsv(
      Object.keys(annualDrivers[0]),
      annualDrivers.map((r) => ({ ...r })),
    ),
  );
  fs.writeFileSync(
    path.join(ASSET_DIR, 'climate_drivers_correlations.csv'),
    toCsv(Object.keys(corrRows[0]), corrRows),
  );
  fs.writeFileSync(
    path.join(ASSET_DIR, 'climate_physical_vs_tk_ablation.csv'),
    toCsv(Object.keys(ablationOut[0]), ablationOut),
  );
  fs.writeFileSync(
    path.join(ASSET_DIR, 'climate_partial_corr_tk_tests.csv'),
    toCsv(Object.keys(partialOut[0]), partialOut),
  );

  console.log('=== ENSO (Niño 3.4) + IOD (DMI) Physical Baseline Analysis Complete ===');
  console.log(`ENSO+IOD Concurrent R² on All-India IITM JJAS (1871–2016): ${(physR2 * 100).toFixed(2)}% (r = ${Math.sqrt(physR2).toFixed(3)})`);
  console.log('\n--- Key Physical Correlations ---');
  console.table(
    corrRows
      .filter(
        (r) =>
          String(r.target).includes('All-India') ||
          String(r.target).includes('All India') ||
          String(r.target).includes('Residual') ||
          String(r.target).includes('Onset'),
      )
      .filter((r) => String(r.driver).includes('JJAS') || String(r.driver).includes('Tendency')),
  );
  console.log('\n--- All India Expanding CV (1951–2016) & Holdout (1996–2016) Ablation ---');
  console.table(
    ablationOut
      .filter((r) => r.region === 'All India')
      .map((r) => ({
        window: r.eval_window,
        model: r.model_id,
        mae: r.mae_pct_lpa,
        rmse: r.rmse_pct_lpa,
        r: r.pearson_r,
        msess: r.msess_vs_clim,
        d_rmse: r.delta_rmse_vs_phys_pre,
      })),
  );
  console.log('\n--- 14 TK Indicators Partial Correlation After Controlling for ENSO + IOD (1871–2016) ---');
  console.table(
    partialOut.map((r) => ({
      feature: r.feature_id,
      raw_r: r.raw_pearson_r,
      part_r: r.partial_r_after_enso_iod,
      part_p: r.partial_p_value,
      q: r.bh_fdr_q,
      verdict: r.verdict,
    })),
  );
}

main();
