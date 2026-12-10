import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const GRIDDED_DIR = path.resolve(ROOT, 'data', 'gridded_imd');
const OUT_DIR = path.resolve(ROOT, 'public', 'assets', 'aistudio');

function mean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : NaN;
}

function std(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / (arr.length - 1));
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

function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zz = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (zz + i);
  const t = zz + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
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

function betainc(a: number, b: number, x: number): number {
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

function tTestPValue(tAbs: number, df: number): number {
  if (df <= 0 || !Number.isFinite(tAbs)) return 1;
  const x = df / (df + tAbs * tAbs);
  return Math.min(1, Math.max(0, betainc(df / 2, 0.5, x)));
}

function pearson(x: number[], y: number[]): { r: number; p: number; n: number } {
  const n = x.length;
  if (n < 4) return { r: 0, p: 1, n };
  const mx = mean(x);
  const my = mean(y);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i] - mx;
    const b = y[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  if (dx === 0 || dy === 0) return { r: 0, p: 1, n };
  const r = Math.max(-1, Math.min(1, num / Math.sqrt(dx * dy)));
  if (Math.abs(r) >= 0.999999) return { r, p: 0, n };
  const t = Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r));
  return { r, p: tTestPValue(t, n - 2), n };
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

function spearman(x: number[], y: number[]): number {
  if (x.length < 4) return 0;
  return pearson(rankArray(x), rankArray(y)).r;
}

function mannKendallSen(
  years: number[],
  vals: number[],
): { senPerDecade: number; mkZ: number; mkP: number } {
  const n = vals.length;
  if (n < 6) return { senPerDecade: 0, mkZ: 0, mkP: 1 };
  let s = 0;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const diff = vals[j] - vals[i];
      if (diff > 0) s++;
      else if (diff < 0) s--;
      const dt = years[j] - years[i];
      if (dt > 0) slopes.push(diff / dt);
    }
  }
  slopes.sort((a, b) => a - b);
  const mid = Math.floor(slopes.length / 2);
  const medSlope =
    slopes.length % 2 === 1
      ? slopes[mid]
      : (slopes[mid - 1] + slopes[mid]) / 2;
  const varS = (n * (n - 1) * (2 * n + 5)) / 18;
  let z = 0;
  if (s > 0) z = (s - 1) / Math.sqrt(varS);
  else if (s < 0) z = (s + 1) / Math.sqrt(varS);
  const p = 2 * (1 - normalCdf(Math.abs(z)));
  return { senPerDecade: medSlope * 10, mkZ: z, mkP: p };
}

function bhFdr(pValues: number[]): number[] {
  const m = pValues.length;
  const order = pValues
    .map((p, idx) => ({ p, idx }))
    .sort((a, b) => a.p - b.p);
  const q = new Array<number>(m);
  let prev = 1;
  for (let i = m - 1; i >= 0; i--) {
    const rank = i + 1;
    const val = Math.min(prev, (order[i].p * m) / rank);
    q[order[i].idx] = Math.min(1, val);
    prev = val;
  }
  return q;
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = Math.abs(M[col][col]) < 1e-12 ? 1e-12 : M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

function ridgePredict(
  Xtrain: number[][],
  ytrain: number[],
  xtest: number[],
  lambda: number,
): number {
  const n = Xtrain.length;
  const p = Xtrain[0]?.length ?? 0;
  const yMean = mean(ytrain);
  if (p === 0 || n < 5) return yMean;

  const colMeans = Array.from({ length: p }, (_, j) =>
    mean(Xtrain.map((row) => row[j])),
  );
  const colStds = Array.from({ length: p }, (_, j) => {
    const s = std(Xtrain.map((row) => row[j]));
    return s > 1e-9 ? s : 1;
  });

  const Z = Xtrain.map((row) =>
    row.map((v, j) => (v - colMeans[j]) / colStds[j]),
  );
  const zTest = xtest.map((v, j) => (v - colMeans[j]) / colStds[j]);

  const XtX: number[][] = Array.from({ length: p }, () =>
    new Array<number>(p).fill(0),
  );
  const Xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const yc = ytrain[i] - yMean;
    for (let j = 0; j < p; j++) {
      Xty[j] += Z[i][j] * yc;
      for (let k = j; k < p; k++) {
        XtX[j][k] += Z[i][j] * Z[i][k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    XtX[j][j] += lambda;
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
  }
  const beta = solveLinearSystem(XtX, Xty);
  let pred = yMean;
  for (let j = 0; j < p; j++) pred += beta[j] * zTest[j];
  return pred;
}

function parseSimpleCsv(filePath: string): Record<string, string>[] {
  const text = fs.readFileSync(filePath, 'utf8').trim();
  const lines = text.split(/\r?\n/);
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let c = 0; c < lines[i].length; c++) {
      const ch = lines[i][c];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

function numOrNull(v: string | undefined): number | null {
  if (!v || !v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function csvEscape(v: string | number | null): string {
  if (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)))
    return '';
  const s = String(v);
  return s.includes(',') || s.includes('"') || s.includes('\n')
    ? `"${s.replace(/"/g, '""')}"`
    : s;
}

// 1. Load Physical_Climate_Indices_1871_2026.csv
const physRows = parseSimpleCsv(
  path.join(GRIDDED_DIR, 'Physical_Climate_Indices_1871_2026.csv'),
);
const rutgersRows = parseSimpleCsv(
  path.join(GRIDDED_DIR, 'Rutgers_Spring_Eurasian_Snow_Cover_1966_2026.csv'),
);
const griddedRegRows = parseSimpleCsv(
  path.join(OUT_DIR, 'imd_gridded_regional_annual.csv'),
);
const onsetRows = parseSimpleCsv(
  path.join(OUT_DIR, 'imd_kerala_onset_1870_2026.csv'),
);
const astroRows = parseSimpleCsv(
  path.join(OUT_DIR, 'astro_features_1871_2016.csv'),
);

// Index monthly physical drivers by (year, month)
type MonthlyRec = {
  dmi: number | null;
  eqwin: number | null;
  u10: number | null;
  snowMkm2: number | null;
  snowStd: number | null;
  nino34: number | null;
  soi: number | null;
};
const byYM = new Map<string, MonthlyRec>();
for (const r of physRows) {
  const y = Number(r.Year);
  const m = Number(r.Month);
  if (!Number.isFinite(y) || !Number.isFinite(m)) continue;
  byYM.set(`${y}-${m}`, {
    dmi: numOrNull(r.DMI_IOD),
    eqwin: numOrNull(r.EQUINOO_EQWIN),
    u10: numOrNull(r.u10_CEIO_ms),
    snowMkm2: numOrNull(r.Eurasia_Snow_Mkm2),
    snowStd: numOrNull(r.Eurasia_Snow_Anom_Std),
    nino34: numOrNull(r.Nino34_Anom),
    soi: numOrNull(r.SOI),
  });
}

function avgWindow(
  year: number,
  months: Array<{ yOff: number; m: number }>,
  key: keyof MonthlyRec,
  minValid = 1,
): number | null {
  const vals: number[] = [];
  for (const { yOff, m } of months) {
    const rec = byYM.get(`${year + yOff}-${m}`);
    const v = rec ? rec[key] : null;
    if (v !== null) vals.push(v);
  }
  return vals.length >= minValid ? mean(vals) : null;
}

const DJF = [
  { yOff: -1, m: 12 },
  { yOff: 0, m: 1 },
  { yOff: 0, m: 2 },
];
const MAM = [
  { yOff: 0, m: 3 },
  { yOff: 0, m: 4 },
  { yOff: 0, m: 5 },
];
const MAY = [{ yOff: 0, m: 5 }];
const MAR = [{ yOff: 0, m: 3 }];
const JJAS = [
  { yOff: 0, m: 6 },
  { yOff: 0, m: 7 },
  { yOff: 0, m: 8 },
  { yOff: 0, m: 9 },
];

// Index Rutgers spring CSV
const rutgersByYear = new Map<
  number,
  { mamMkm2: number; mamStd: number; monthsAvail: number }
>();
for (const r of rutgersRows) {
  const y = Number(r.Year);
  const mkm2 = numOrNull(r.Spring_MAM_Snow_Mkm2);
  const anom = numOrNull(r.Spring_MAM_Snow_Anom_Std);
  const ma = Number(r.Months_Available);
  if (Number.isFinite(y) && mkm2 !== null && anom !== null) {
    rutgersByYear.set(y, { mamMkm2: mkm2, mamStd: anom, monthsAvail: ma });
  }
}

// Index IMD gridded regional rainfall
const rainByRegYear = new Map<string, number>();
for (const r of griddedRegRows) {
  const y = Number(r.year);
  const anom = numOrNull(r.anomaly_pct);
  if (Number.isFinite(y) && anom !== null) {
    rainByRegYear.set(`${r.region}|${y}`, anom);
  }
}

// Index Kerala onset
const onsetByYear = new Map<number, number>();
for (const r of onsetRows) {
  const y = Number(r.year);
  const d = numOrNull(r.days_from_june1);
  if (Number.isFinite(y) && d !== null) onsetByYear.set(y, d);
}

// Index 14 astronomical features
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
const astroByYear = new Map<number, number[]>();
for (const r of astroRows) {
  const y = Number(r.year);
  if (!Number.isFinite(y)) continue;
  const vec = ASTRO_COLS.map((c) => Number(r[c] ?? 0));
  if (vec.every((v) => Number.isFinite(v))) astroByYear.set(y, vec);
}

// Build annual master table 1951–2026
interface AnnualMaster {
  year: number;
  soi_djf: number | null;
  soi_mam: number | null;
  soi_may: number | null;
  soi_tendency_may_minus_djf: number | null;
  soi_jjas: number | null;
  nino34_djf: number | null;
  nino34_mam: number | null;
  nino34_may: number | null;
  nino34_tendency_may_minus_djf: number | null;
  nino34_jjas: number | null;
  dmi_djf: number | null;
  dmi_mam: number | null;
  dmi_may: number | null;
  dmi_jjas: number | null;
  eqwin_djf: number | null;
  eqwin_mam: number | null;
  eqwin_may: number | null;
  snow_djf_mkm2: number | null;
  snow_djf_anom_std: number | null;
  rutgers_mam_snow_mkm2: number | null;
  rutgers_mam_snow_anom_std: number | null;
  snow_may_mkm2: number | null;
  snow_may_anom_std: number | null;
  snow_melt_mar_to_may_mkm2: number | null;
  snow_jjas_anom_std: number | null;
  all_india_jjas_anom_pct: number | null;
  nw_india_jjas_anom_pct: number | null;
  central_india_jjas_anom_pct: number | null;
  south_peninsula_jjas_anom_pct: number | null;
  kerala_onset_days_june1: number | null;
}

const annualRows: AnnualMaster[] = [];
for (let y = 1951; y <= 2026; y++) {
  const soiDjf = avgWindow(y, DJF, 'soi', 2);
  const soiMam = avgWindow(y, MAM, 'soi', 2);
  const soiMay = avgWindow(y, MAY, 'soi', 1);
  const soiJjas = avgWindow(y, JJAS, 'soi', 3);

  const ninoDjf = avgWindow(y, DJF, 'nino34', 2);
  const ninoMam = avgWindow(y, MAM, 'nino34', 2);
  const ninoMay = avgWindow(y, MAY, 'nino34', 1);
  const ninoJjas = avgWindow(y, JJAS, 'nino34', 3);

  const dmiDjf = avgWindow(y, DJF, 'dmi', 2);
  const dmiMam = avgWindow(y, MAM, 'dmi', 2);
  const dmiMay = avgWindow(y, MAY, 'dmi', 1);
  const dmiJjas = avgWindow(y, JJAS, 'dmi', 3);

  const eqDjf = avgWindow(y, DJF, 'eqwin', 2);
  const eqMam = avgWindow(y, MAM, 'eqwin', 2);
  const eqMay = avgWindow(y, MAY, 'eqwin', 1);

  const snowDjf = avgWindow(y, DJF, 'snowMkm2', 2);
  const snowDjfStd = avgWindow(y, DJF, 'snowStd', 2);
  const snowMar = avgWindow(y, MAR, 'snowMkm2', 1);
  const snowMay = avgWindow(y, MAY, 'snowMkm2', 1);
  const snowMayStd = avgWindow(y, MAY, 'snowStd', 1);
  const snowJjasStd = avgWindow(y, JJAS, 'snowStd', 3);
  const rutg = rutgersByYear.get(y);

  annualRows.push({
    year: y,
    soi_djf: soiDjf,
    soi_mam: soiMam,
    soi_may: soiMay,
    soi_tendency_may_minus_djf:
      soiMay !== null && soiDjf !== null ? soiMay - soiDjf : null,
    soi_jjas: soiJjas,
    nino34_djf: ninoDjf,
    nino34_mam: ninoMam,
    nino34_may: ninoMay,
    nino34_tendency_may_minus_djf:
      ninoMay !== null && ninoDjf !== null ? ninoMay - ninoDjf : null,
    nino34_jjas: ninoJjas,
    dmi_djf: dmiDjf,
    dmi_mam: dmiMam,
    dmi_may: dmiMay,
    dmi_jjas: dmiJjas,
    eqwin_djf: eqDjf,
    eqwin_mam: eqMam,
    eqwin_may: eqMay,
    snow_djf_mkm2: snowDjf,
    snow_djf_anom_std: snowDjfStd,
    rutgers_mam_snow_mkm2: rutg?.mamMkm2 ?? null,
    rutgers_mam_snow_anom_std: rutg?.mamStd ?? null,
    snow_may_mkm2: snowMay,
    snow_may_anom_std: snowMayStd,
    snow_melt_mar_to_may_mkm2:
      snowMar !== null && snowMay !== null ? snowMar - snowMay : null,
    snow_jjas_anom_std: snowJjasStd,
    all_india_jjas_anom_pct: rainByRegYear.get(`All India|${y}`) ?? null,
    nw_india_jjas_anom_pct: rainByRegYear.get(`Northwest India|${y}`) ?? null,
    central_india_jjas_anom_pct:
      rainByRegYear.get(`Central India|${y}`) ?? null,
    south_peninsula_jjas_anom_pct:
      rainByRegYear.get(`South Peninsula|${y}`) ?? null,
    kerala_onset_days_june1: onsetByYear.get(y) ?? null,
  });
}

// 2. Climate Trends (Mann-Kendall + Sen Slope)
function computeTrend(
  label: string,
  unit: string,
  getter: (r: AnnualMaster) => number | null,
) {
  const ys: number[] = [];
  const vs: number[] = [];
  for (const r of annualRows) {
    const v = getter(r);
    if (v !== null) {
      ys.push(r.year);
      vs.push(v);
    }
  }
  const mk = mannKendallSen(ys, vs);
  return {
    variable: label,
    unit,
    span: `${ys[0]}–${ys[ys.length - 1]}`,
    n_years: ys.length,
    mean_value: Number(mean(vs).toFixed(3)),
    sen_per_decade: Number(mk.senPerDecade.toFixed(4)),
    mk_z: Number(mk.mkZ.toFixed(3)),
    mk_p: Number(mk.mkP.toFixed(6)),
  };
}

const trends = [
  computeTrend(
    'Rutgers Spring (MAM) Eurasian Snow Cover',
    'Mkm²',
    (r) => r.rutgers_mam_snow_mkm2,
  ),
  computeTrend(
    'Rutgers Spring (MAM) Eurasian Snow Anomaly',
    'σ',
    (r) => r.rutgers_mam_snow_anom_std,
  ),
  computeTrend(
    'May Eurasian Snow Cover (Late Spring)',
    'Mkm²',
    (r) => r.snow_may_mkm2,
  ),
  computeTrend(
    'Winter (DJF) Eurasian Snow Cover',
    'Mkm²',
    (r) => r.snow_djf_mkm2,
  ),
  computeTrend('Pre-Monsoon (MAM) SOI', 'idx', (r) => r.soi_mam),
  computeTrend('Concurrent (JJAS) SOI', 'idx', (r) => r.soi_jjas),
  computeTrend('Pre-Monsoon (MAM) Niño 3.4 Anomaly', '°C', (r) => r.nino34_mam),
  computeTrend('Pre-Monsoon (MAM) DMI (IOD)', '°C', (r) => r.dmi_mam),
  computeTrend('Pre-Monsoon (MAM) ERA5 EQUINOO', 'σ', (r) => r.eqwin_mam),
];

// 3. Secular Era Check for Blanford's Eurasian Snow–ISMR Relationship (1967–1995 vs 1996–2024)
function eraSnowCorr(
  label: string,
  yStart: number,
  yEnd: number,
  targetGetter: (r: AnnualMaster) => number | null,
) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of annualRows) {
    if (r.year < yStart || r.year > yEnd) continue;
    const x = r.rutgers_mam_snow_anom_std;
    const y = targetGetter(r);
    if (x !== null && y !== null) {
      xs.push(x);
      ys.push(y);
    }
  }
  const st = pearson(xs, ys);
  return {
    era: label,
    span: `${yStart}–${yEnd}`,
    n_years: st.n,
    pearson_r: Number(st.r.toFixed(4)),
    spearman_rho: Number(spearman(xs, ys).toFixed(4)),
    p_value: Number(st.p.toFixed(6)),
  };
}

const snowSecularEras = [
  eraSnowCorr(
    'Full Satellite Era (All-India JJAS)',
    1967,
    2024,
    (r) => r.all_india_jjas_anom_pct,
  ),
  eraSnowCorr(
    'Early Satellite Era (All-India JJAS)',
    1967,
    1995,
    (r) => r.all_india_jjas_anom_pct,
  ),
  eraSnowCorr(
    'Recent Warming Era (All-India JJAS)',
    1996,
    2024,
    (r) => r.all_india_jjas_anom_pct,
  ),
  eraSnowCorr(
    'Full Satellite Era (NW India JJAS)',
    1967,
    2024,
    (r) => r.nw_india_jjas_anom_pct,
  ),
  eraSnowCorr(
    'Early Satellite Era (NW India JJAS)',
    1967,
    1995,
    (r) => r.nw_india_jjas_anom_pct,
  ),
  eraSnowCorr(
    'Recent Warming Era (NW India JJAS)',
    1996,
    2024,
    (r) => r.nw_india_jjas_anom_pct,
  ),
];

// 4. Comprehensive BH-FDR Hypothesis Tests
interface TestSpec {
  group: string;
  timing: 'Causal (Pre-31-May)' | 'Concurrent (JJAS)';
  predictor: string;
  getter: (r: AnnualMaster) => number | null;
}

const PREDICTORS: TestSpec[] = [
  {
    group: 'Eurasian Snow (Blanford 1884)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'Rutgers Spring (MAM) Eurasian Snow (Mkm²)',
    getter: (r) => r.rutgers_mam_snow_mkm2,
  },
  {
    group: 'Eurasian Snow (Blanford 1884)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'Rutgers Spring (MAM) Eurasian Snow Anom (σ)',
    getter: (r) => r.rutgers_mam_snow_anom_std,
  },
  {
    group: 'Eurasian Snow (Blanford 1884)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'May Eurasian Snow Anom (σ)',
    getter: (r) => r.snow_may_anom_std,
  },
  {
    group: 'Eurasian Snow (Blanford 1884)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'Winter (DJF) Eurasian Snow Anom (σ)',
    getter: (r) => r.snow_djf_anom_std,
  },
  {
    group: 'Eurasian Snow (Blanford 1884)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'Spring Snowmelt Rate (Mar − May Mkm²)',
    getter: (r) => r.snow_melt_mar_to_may_mkm2,
  },
  {
    group: 'Walker Circulation (SOI)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'SOI Pre-Monsoon (MAM)',
    getter: (r) => r.soi_mam,
  },
  {
    group: 'Walker Circulation (SOI)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'SOI May (Immediate Pre-Onset)',
    getter: (r) => r.soi_may,
  },
  {
    group: 'Walker Circulation (SOI)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'SOI Spring Tendency (May − DJF)',
    getter: (r) => r.soi_tendency_may_minus_djf,
  },
  {
    group: 'Walker Circulation (SOI)',
    timing: 'Concurrent (JJAS)',
    predictor: 'SOI Concurrent (JJAS)',
    getter: (r) => r.soi_jjas,
  },
  {
    group: 'ENSO SST (Niño 3.4)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'Niño 3.4 May Anomaly (°C)',
    getter: (r) => r.nino34_may,
  },
  {
    group: 'ENSO SST (Niño 3.4)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'Niño 3.4 Spring Tendency (May − DJF)',
    getter: (r) => r.nino34_tendency_may_minus_djf,
  },
  {
    group: 'ENSO SST (Niño 3.4)',
    timing: 'Concurrent (JJAS)',
    predictor: 'Niño 3.4 Concurrent (JJAS)',
    getter: (r) => r.nino34_jjas,
  },
  {
    group: 'Indian Ocean (IOD & EQUINOO)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'DMI (IOD) Pre-Monsoon (MAM)',
    getter: (r) => r.dmi_mam,
  },
  {
    group: 'Indian Ocean (IOD & EQUINOO)',
    timing: 'Concurrent (JJAS)',
    predictor: 'DMI (IOD) Concurrent (JJAS)',
    getter: (r) => r.dmi_jjas,
  },
  {
    group: 'Indian Ocean (IOD & EQUINOO)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'ERA5 EQUINOO (EQWIN MAM)',
    getter: (r) => r.eqwin_mam,
  },
  {
    group: 'Indian Ocean (IOD & EQUINOO)',
    timing: 'Causal (Pre-31-May)',
    predictor: 'ERA5 EQUINOO (EQWIN May)',
    getter: (r) => r.eqwin_may,
  },
];

const TARGETS: Array<{
  name: string;
  getter: (r: AnnualMaster) => number | null;
}> = [
  {
    name: 'All-India JJAS Rainfall (%)',
    getter: (r) => r.all_india_jjas_anom_pct,
  },
  {
    name: 'Northwest India JJAS Rainfall (%)',
    getter: (r) => r.nw_india_jjas_anom_pct,
  },
  {
    name: 'Kerala Monsoon Onset (days)',
    getter: (r) => r.kerala_onset_days_june1,
  },
];

interface TestResult {
  group: string;
  timing: string;
  predictor: string;
  target: string;
  span: string;
  n_years: number;
  pearson_r: number;
  spearman_rho: number;
  r_squared_pct: number;
  p_value: number;
  bh_fdr_q: number;
  significant_fdr_005: string;
}

const rawTests: Omit<TestResult, 'bh_fdr_q' | 'significant_fdr_005'>[] = [];
for (const pred of PREDICTORS) {
  for (const tgt of TARGETS) {
    const xs: number[] = [];
    const ys: number[] = [];
    const yrs: number[] = [];
    for (const r of annualRows) {
      const xv = pred.getter(r);
      const yv = tgt.getter(r);
      if (xv !== null && yv !== null) {
        xs.push(xv);
        ys.push(yv);
        yrs.push(r.year);
      }
    }
    const st = pearson(xs, ys);
    const rho = spearman(xs, ys);
    rawTests.push({
      group: pred.group,
      timing: pred.timing,
      predictor: pred.predictor,
      target: tgt.name,
      span: `${yrs[0]}–${yrs[yrs.length - 1]}`,
      n_years: st.n,
      pearson_r: Number(st.r.toFixed(4)),
      spearman_rho: Number(rho.toFixed(4)),
      r_squared_pct: Number((st.r * st.r * 100).toFixed(2)),
      p_value: Number(st.p.toFixed(6)),
    });
  }
}

const qVals = bhFdr(rawTests.map((t) => t.p_value));
const allTests: TestResult[] = rawTests.map((t, idx) => ({
  ...t,
  bh_fdr_q: Number(qVals[idx].toFixed(5)),
  significant_fdr_005: qVals[idx] < 0.05 ? 'Yes' : 'No',
}));

// 5. Controlled Expanding-Origin Causal Pre-31-May Ablation (1967–2016 common satellite-snow + astro window)
const ablYears = annualRows.filter(
  (r) =>
    r.year >= 1967 &&
    r.year <= 2016 &&
    r.all_india_jjas_anom_pct !== null &&
    r.rutgers_mam_snow_anom_std !== null &&
    r.snow_may_anom_std !== null &&
    r.snow_djf_anom_std !== null &&
    r.soi_mam !== null &&
    r.soi_may !== null &&
    r.soi_tendency_may_minus_djf !== null &&
    r.nino34_mam !== null &&
    r.nino34_may !== null &&
    r.nino34_tendency_may_minus_djf !== null &&
    r.dmi_mam !== null &&
    r.dmi_may !== null &&
    r.eqwin_mam !== null &&
    r.eqwin_may !== null &&
    astroByYear.has(r.year),
);

interface ModelDef {
  id: string;
  label: string;
  lambda: number;
  features: (r: AnnualMaster) => number[];
}

const MODELS: ModelDef[] = [
  { id: 'CLIM', label: 'Climatology Baseline', lambda: 1, features: () => [] },
  {
    id: 'ASTRO-14',
    label: 'Symbolic Jyotiṣa Only (14 Rules)',
    lambda: 15,
    features: (r) => astroByYear.get(r.year)!,
  },
  {
    id: 'RUTGERS-SNOW',
    label: 'Rutgers Pre-Monsoon Eurasian Snow Only (DJF/MAM/May)',
    lambda: 8,
    features: (r) => [
      r.rutgers_mam_snow_anom_std!,
      r.snow_may_anom_std!,
      r.snow_djf_anom_std!,
    ],
  },
  {
    id: 'SOI-ONLY',
    label: 'Pre-31-May SOI Walker Circulation Only',
    lambda: 8,
    features: (r) => [r.soi_mam!, r.soi_may!, r.soi_tendency_may_minus_djf!],
  },
  {
    id: 'ENSO-IOD-EQWIN',
    label: 'Pre-31-May Niño 3.4 + DMI + ERA5 EQUINOO',
    lambda: 10,
    features: (r) => [
      r.nino34_mam!,
      r.nino34_may!,
      r.nino34_tendency_may_minus_djf!,
      r.dmi_mam!,
      r.dmi_may!,
      r.eqwin_mam!,
      r.eqwin_may!,
    ],
  },
  {
    id: 'ENSO-SOI-IOD-EQWIN',
    label: 'Coupled ENSO (Niño 3.4 + SOI) + IOD + ERA5 EQUINOO',
    lambda: 12,
    features: (r) => [
      r.nino34_mam!,
      r.nino34_may!,
      r.nino34_tendency_may_minus_djf!,
      r.soi_mam!,
      r.soi_may!,
      r.soi_tendency_may_minus_djf!,
      r.dmi_mam!,
      r.dmi_may!,
      r.eqwin_mam!,
      r.eqwin_may!,
    ],
  },
  {
    id: 'FULL-PHYS-WITH-SNOW',
    label: 'Full Multi-Driver (ENSO + SOI + IOD + EQUINOO + Rutgers Snow)',
    lambda: 14,
    features: (r) => [
      r.nino34_mam!,
      r.nino34_may!,
      r.nino34_tendency_may_minus_djf!,
      r.soi_mam!,
      r.soi_may!,
      r.soi_tendency_may_minus_djf!,
      r.dmi_mam!,
      r.dmi_may!,
      r.eqwin_mam!,
      r.eqwin_may!,
      r.rutgers_mam_snow_anom_std!,
      r.snow_may_anom_std!,
    ],
  },
  {
    id: 'FULL-PHYS-PLUS-ASTRO',
    label: 'Full Multi-Driver + 14 Symbolic Jyotiṣa Rules',
    lambda: 22,
    features: (r) => [
      r.nino34_mam!,
      r.nino34_may!,
      r.nino34_tendency_may_minus_djf!,
      r.soi_mam!,
      r.soi_may!,
      r.soi_tendency_may_minus_djf!,
      r.dmi_mam!,
      r.dmi_may!,
      r.eqwin_mam!,
      r.eqwin_may!,
      r.rutgers_mam_snow_anom_std!,
      r.snow_may_anom_std!,
      ...astroByYear.get(r.year)!,
    ],
  },
];

interface AblationResult {
  window: string;
  model_id: string;
  model_label: string;
  n_test_years: number;
  mae_pct: number;
  rmse_pct: number;
  pearson_r: number;
  msess_vs_clim: number;
}

function evalWindow(
  windowLabel: string,
  testStartYear: number,
  testEndYear: number,
): AblationResult[] {
  const results: AblationResult[] = [];
  for (const m of MODELS) {
    const preds: number[] = [];
    const obs: number[] = [];
    for (const row of ablYears) {
      if (row.year < testStartYear || row.year > testEndYear) continue;
      const train = ablYears.filter((r) => r.year < row.year);
      if (train.length < 15) continue;
      const Xtr = train.map((r) => m.features(r));
      const ytr = train.map((r) => r.all_india_jjas_anom_pct!);
      const p = ridgePredict(Xtr, ytr, m.features(row), m.lambda);
      preds.push(p);
      obs.push(row.all_india_jjas_anom_pct!);
    }
    const mae = mean(obs.map((y, i) => Math.abs(y - preds[i])));
    const mse = mean(obs.map((y, i) => (y - preds[i]) ** 2));
    const rmse = Math.sqrt(mse);
    const obsMean = mean(obs);
    const climMse = mean(obs.map((y) => (y - obsMean) ** 2));
    const msess = climMse > 0 ? 1 - mse / climMse : 0;
    const r = pearson(preds, obs).r;
    results.push({
      window: windowLabel,
      model_id: m.id,
      model_label: m.label,
      n_test_years: obs.length,
      mae_pct: Number(mae.toFixed(2)),
      rmse_pct: Number(rmse.toFixed(2)),
      pearson_r: Number(r.toFixed(3)),
      msess_vs_clim: Number(msess.toFixed(3)),
    });
  }
  return results;
}

const ablationResults: AblationResult[] = [
  ...evalWindow('Expanding CV (1983–2016)', 1983, 2016),
  ...evalWindow('Holdout (1996–2016)', 1996, 2016),
];

// Write outputs
const annHeaders = Object.keys(annualRows[0]) as (keyof AnnualMaster)[];
const annCsv = [
  annHeaders.join(','),
  ...annualRows.map((r) =>
    annHeaders
      .map((h) => {
        const v = r[h];
        if (v === null) return '';
        return typeof v === 'number' && h !== 'year' ? Number(v.toFixed(4)) : v;
      })
      .join(','),
  ),
].join('\n');

const testHeaders = Object.keys(allTests[0]) as (keyof TestResult)[];
const testsCsv = [
  testHeaders.join(','),
  ...allTests.map((r) => testHeaders.map((h) => csvEscape(r[h])).join(',')),
].join('\n');

const ablHeaders = Object.keys(ablationResults[0]) as (keyof AblationResult)[];
const ablCsv = [
  ablHeaders.join(','),
  ...ablationResults.map((r) =>
    ablHeaders.map((h) => csvEscape(r[h])).join(','),
  ),
].join('\n');

const auditJson = {
  generated_at: new Date().toISOString(),
  source_files: [
    'Physical_Climate_Indices_1871_2026.csv',
    'Rutgers_Spring_Eurasian_Snow_Cover_1966_2026.csv',
  ],
  monthly_master_rows: physRows.length,
  rutgers_spring_years: rutgersByYear.size,
  rutgers_span: '1967–2026 (60 spring seasons)',
  fdr_significant_tests_count: allTests.filter(
    (t) => t.significant_fdr_005 === 'Yes',
  ).length,
  total_tests_count: allTests.length,
  trends,
  snow_secular_eras: snowSecularEras,
  ablation_summary: ablationResults,
};

fs.writeFileSync(
  path.join(OUT_DIR, 'physical_indices_snow_annual_1951_2026.csv'),
  annCsv + '\n',
);
fs.writeFileSync(
  path.join(OUT_DIR, 'physical_indices_snow_tests.csv'),
  testsCsv + '\n',
);
fs.writeFileSync(
  path.join(OUT_DIR, 'physical_indices_snow_ablation.csv'),
  ablCsv + '\n',
);
fs.writeFileSync(
  path.join(OUT_DIR, 'physical_indices_snow_audit.json'),
  JSON.stringify(auditJson, null, 2) + '\n',
);

console.log('=== TRENDS ===');
console.table(trends);
console.log('=== BLANFORD SNOW SECULAR ERAS ===');
console.table(snowSecularEras);
console.log('=== TOP FDR-SIGNIFICANT TESTS ===');
console.table(
  allTests
    .filter((t) => t.significant_fdr_005 === 'Yes')
    .map((t) => ({
      timing: t.timing,
      predictor: t.predictor,
      target: t.target,
      n: t.n_years,
      r: t.pearson_r,
      R2: t.r_squared_pct,
      p: t.p_value,
      q: t.bh_fdr_q,
    })),
);
console.log('=== CAUSAL PRE-31-MAY ABLATION (1967–2016) ===');
console.table(ablationResults);
