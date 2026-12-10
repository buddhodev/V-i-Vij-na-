/**
 * ERA5 Pre-Monsoon Gridded Atmospheric Fields (1951–2026 · 780,780 rows · 1°×1° · 5°S–38°N, 60°E–98°E)
 * Empirical Vāyu (8-Compass Wind), Meghagarbha (Cloud/CAPE/Humidity), Pressure/Thermal Gradient,
 * and Ocean–Atmosphere–Monsoon Validation Pipeline
 *
 * Reads:
 *  - data/gridded_imd/ERA5_Premonsoon_1951_2026_part01.csv
 *  - data/gridded_imd/ERA5_Premonsoon_1951_2026_part02.csv
 *  - public/assets/aistudio/era5_equinoo_annual_1951_2026.csv
 *  - public/assets/aistudio/climate_drivers_annual_1870_2026.csv
 *  - public/assets/aistudio/imd_gridded_regional_annual.csv
 *  - public/assets/aistudio/astro_features_1871_2016.csv
 *
 * Outputs permanently in public/assets/aistudio/ (compact & GitHub-ready):
 *  1. era5_premonsoon_annual_1951_2026.csv
 *  2. era5_premonsoon_vayu_tests.csv
 *  3. era5_premonsoon_ablation.csv
 *  4. era5_premonsoon_audit.json
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const RAW_DIR = path.resolve('data/gridded_imd');
const OUT_DIR = path.resolve('public/assets/aistudio');

const VAYU_DIRS = [
  'N (Uttara)',
  'NE (Ishanya)',
  'E (Purva)',
  'SE (Agneya)',
  'S (Dakshina)',
  'SW (Nairutya)',
  'W (Paschima)',
  'NW (Vayavya)',
] as const;

type VayuDir = (typeof VAYU_DIRS)[number];

const VAYU_CLASSICAL_CLAIM: Record<VayuDir, string> = {
  'N (Uttara)': 'Auspicious / Good Monsoon (BS 21 · KP)',
  'NE (Ishanya)': 'Highly Auspicious / Abundant Rain (BS 21 · KP)',
  'E (Purva)': 'Auspicious / Sustained Rain (BS 21 · Khanā)',
  'SE (Agneya)': 'Fire / Drought Risk (BS 21 · KP)',
  'S (Dakshina)': 'Moderate / Coastal Moisture (BS 21 · Khanā)',
  'SW (Nairutya)': 'Monsoon Flow / Good Rain (BS 21 · Physical)',
  'W (Paschima)': 'Dry / Scanty Rain (BS 21 · KP)',
  'NW (Vayavya)': 'Stormy / Erratic or Dry (BS 21 · KP)',
};

function mean(arr: number[]): number | null {
  if (arr.length === 0) return null;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

function round(v: number | null, d = 3): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  const p = 10 ** d;
  return Math.round(v * p) / p;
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
  const mx = mean(xs)!;
  const my = mean(ys)!;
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
  const z = 0.5 * Math.log((1 + clamped) / (1 - clamped)) * Math.sqrt(n - 3);
  return twoSidedNormalP(z);
}

function benjaminiHochberg(pValues: number[]): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  const idx = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let prev = 1;
  for (let k = m - 1; k >= 0; k--) {
    prev = Math.min(prev, Math.min(1, (idx[k].p * m) / (k + 1)));
    q[idx[k].i] = prev;
  }
  return q;
}

function mannKendallAndSen(years: number[], vals: number[]) {
  const n = vals.length;
  let S = 0;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const diff = vals[j] - vals[i];
      if (diff > 0) S += 1;
      else if (diff < 0) S -= 1;
      const dt = years[j] - years[i];
      if (dt > 0) slopes.push(diff / dt);
    }
  }
  slopes.sort((a, b) => a - b);
  const mid = Math.floor(slopes.length / 2);
  const senPerYr =
    slopes.length === 0
      ? 0
      : slopes.length % 2 === 1
        ? slopes[mid]
        : (slopes[mid - 1] + slopes[mid]) / 2;
  const varS = (n * (n - 1) * (2 * n + 5)) / 18;
  const Z =
    varS > 0
      ? S > 0
        ? (S - 1) / Math.sqrt(varS)
        : S < 0
          ? (S + 1) / Math.sqrt(varS)
          : 0
      : 0;
  return { senPerDecade: senPerYr * 10, mkZ: Z, mkP: twoSidedNormalP(Z) };
}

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
  const Z = X.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const yc = y[i] - yMean;
    for (let j = 0; j < p; j++) {
      Xty[j] += Z[i][j] * yc;
      for (let k = 0; k < p; k++) XtX[j][k] += Z[i][j] * Z[i][k];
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
  const mAct = actual.reduce((a, b) => a + b, 0) / Math.max(1, n);
  for (let i = 0; i < n; i++) {
    const e = pred[i] - actual[i];
    absSum += Math.abs(e);
    sqSum += e * e;
    climSq += (actual[i] - mAct) * (actual[i] - mAct);
  }
  return {
    mae: absSum / n,
    rmse: Math.sqrt(sqSum / n),
    msess: climSq > 1e-12 ? 1 - sqSum / climSq : 0,
    r: pearsonR(actual, pred),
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

interface DomainStats {
  cnt: number;
  u10: number;
  v10: number;
  wspd: number;
  t2m: number;
  td2m: number;
  rh: number;
  mslp: number;
  tcc: number;
  lcc: number;
  mcc: number;
  hcc: number;
  cape: number;
  vayuCounts: Record<string, number>;
}

const createDomainStats = (): DomainStats => ({
  cnt: 0,
  u10: 0,
  v10: 0,
  wspd: 0,
  t2m: 0,
  td2m: 0,
  rh: 0,
  mslp: 0,
  tcc: 0,
  lcc: 0,
  mcc: 0,
  hcc: 0,
  cape: 0,
  vayuCounts: {},
});

function addSample(
  acc: DomainStats,
  u10: number,
  v10: number,
  wspd: number,
  t2m: number,
  td2m: number,
  rh: number,
  mslp: number,
  tcc: number,
  lcc: number,
  mcc: number,
  hcc: number,
  cape: number,
  vayu: string,
) {
  acc.cnt += 1;
  acc.u10 += u10;
  acc.v10 += v10;
  acc.wspd += wspd;
  acc.t2m += t2m;
  acc.td2m += td2m;
  acc.rh += rh;
  acc.mslp += mslp;
  acc.tcc += tcc;
  acc.lcc += lcc;
  acc.mcc += mcc;
  acc.hcc += hcc;
  acc.cape += cape;
  acc.vayuCounts[vayu] = (acc.vayuCounts[vayu] || 0) + 1;
}

function main() {
  const partFiles = [
    path.join(RAW_DIR, 'ERA5_Premonsoon_1951_2026_part01.csv'),
    path.join(RAW_DIR, 'ERA5_Premonsoon_1951_2026_part02.csv'),
  ].filter((f) => fs.existsSync(f));

  if (partFiles.length === 0) {
    throw new Error('ERA5_Premonsoon_1951_2026_part01/02.csv not found in data/gridded_imd.');
  }

  // Group by monsoonTargetYear (Dec of year Y-1 belongs to DJF of monsoon year Y!)
  // Buckets: domain -> season('DJF' | 'MAM' | 'MAY') -> targetYear -> DomainStats
  const DOMAINS = [
    'INDIA_MAIN',
    'NW_HEATLOW',
    'ARABIAN_SEA',
    'BAY_BENGAL',
    'TIBET',
    'CEIO',
  ] as const;
  type DomainKey = (typeof DOMAINS)[number];
  type SeasonKey = 'DJF' | 'MAM' | 'MAY';

  const store = new Map<
    DomainKey,
    Record<SeasonKey, Map<number, DomainStats>>
  >();
  for (const d of DOMAINS) {
    store.set(d, { DJF: new Map(), MAM: new Map(), MAY: new Map() });
  }

  const getBucket = (d: DomainKey, s: SeasonKey, y: number): DomainStats => {
    const m = store.get(d)![s];
    let st = m.get(y);
    if (!st) {
      st = createDomainStats();
      m.set(y, st);
    }
    return st;
  };

  let totalRows = 0;
  const uniqueCells = new Set<string>();
  const globalVayuCounts: Record<string, number> = {};

  for (const fp of partFiles) {
    const raw = fs.readFileSync(fp, 'utf8');
    const lines = raw.split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const p = line.split(',');
      if (p.length < 19) continue;

      const yr = Number(p[1]);
      const mo = Number(p[2]);
      const lat = Number(p[3]);
      const lon = Number(p[4]);
      const u10 = Number(p[5]);
      const v10 = Number(p[6]);
      const wspd = Number(p[7]);
      const vayu = p[9].trim();
      const t2m = Number(p[10]);
      const td2m = Number(p[11]);
      const rh = Number(p[12]);
      const mslp = Number(p[13]);
      const tcc = Number(p[14]);
      const lcc = Number(p[15]);
      const mcc = Number(p[16]);
      const hcc = Number(p[17]);
      const cape = Number(p[18]);

      if (!Number.isFinite(yr) || !Number.isFinite(lat) || !Number.isFinite(mslp)) {
        continue;
      }

      totalRows += 1;
      uniqueCells.add(`${lat},${lon}`);
      globalVayuCounts[vayu] = (globalVayuCounts[vayu] || 0) + 1;

      const matchedDomains: DomainKey[] = [];
      if (lat >= 8 && lat <= 30 && lon >= 70 && lon <= 88) matchedDomains.push('INDIA_MAIN');
      if (lat >= 24 && lat <= 32 && lon >= 68 && lon <= 78) matchedDomains.push('NW_HEATLOW');
      if (lat >= 5 && lat <= 20 && lon >= 60 && lon <= 74) matchedDomains.push('ARABIAN_SEA');
      if (lat >= 5 && lat <= 22 && lon >= 82 && lon <= 95) matchedDomains.push('BAY_BENGAL');
      if (lat >= 28 && lat <= 37 && lon >= 78 && lon <= 98) matchedDomains.push('TIBET');
      if (lat >= -5 && lat <= 5 && lon >= 60 && lon <= 90) matchedDomains.push('CEIO');

      if (matchedDomains.length === 0) continue;

      const seasonsToAdd: Array<{ s: SeasonKey; targetYr: number }> = [];
      if (mo === 12) {
        seasonsToAdd.push({ s: 'DJF', targetYr: yr + 1 });
      } else if (mo === 1 || mo === 2) {
        seasonsToAdd.push({ s: 'DJF', targetYr: yr });
      } else if (mo === 3 || mo === 4) {
        seasonsToAdd.push({ s: 'MAM', targetYr: yr });
      } else if (mo === 5) {
        seasonsToAdd.push({ s: 'MAM', targetYr: yr });
        seasonsToAdd.push({ s: 'MAY', targetYr: yr });
      }

      for (const dom of matchedDomains) {
        for (const { s, targetYr } of seasonsToAdd) {
          if (targetYr < 1951 || targetYr > 2026) continue;
          addSample(
            getBucket(dom, s, targetYr),
            u10,
            v10,
            wspd,
            t2m,
            td2m,
            rh,
            mslp,
            tcc,
            lcc,
            mcc,
            hcc,
            cape,
            vayu,
          );
        }
      }
    }
  }

  // Load targets & ENSO/IOD/EQUINOO/Astro benchmarks
  const driversRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(OUT_DIR, 'climate_drivers_annual_1870_2026.csv'),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;
  const driverByYear = new Map<number, Record<string, string>>();
  for (const r of driversRaw) {
    const y = Number(r.year);
    if (Number.isFinite(y)) driverByYear.set(y, r);
  }

  const eqRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(OUT_DIR, 'era5_equinoo_annual_1951_2026.csv'),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;
  const eqByYear = new Map<number, Record<string, string>>();
  for (const r of eqRaw) {
    const y = Number(r.year);
    if (Number.isFinite(y)) eqByYear.set(y, r);
  }

  const gridRegRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(OUT_DIR, 'imd_gridded_regional_annual.csv'),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;
  const gridAllIndia = new Map<number, number>();
  for (const r of gridRegRaw) {
    if ((r.region ?? '').trim() === 'All India') {
      const y = Number(r.year);
      const a = Number(r.anomaly_pct);
      if (Number.isFinite(y) && Number.isFinite(a)) gridAllIndia.set(y, a);
    }
  }

  const astroRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(path.join(OUT_DIR, 'astro_features_1871_2016.csv'), 'utf8'),
    { header: true, skipEmptyLines: true },
  ).data;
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
  for (const r of astroRaw) {
    const y = Number(r.year);
    if (Number.isFinite(y)) {
      astroByYear.set(
        y,
        ASTRO_COLS.map((c) => Number(r[c] ?? 0)),
      );
    }
  }

  const avg = (st: DomainStats | undefined, k: keyof Omit<DomainStats, 'cnt' | 'vayuCounts'>): number | null => {
    if (!st || st.cnt === 0) return null;
    return st[k] / st.cnt;
  };

  const vayuPct = (st: DomainStats | undefined, dir: VayuDir): number | null => {
    if (!st || st.cnt === 0) return null;
    return ((st.vayuCounts[dir] || 0) / st.cnt) * 100;
  };

  const optNum = (s?: string): number | null => {
    if (!s || !s.trim()) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };

  // Build 1951–2026 annual ERA5 pre-monsoon table
  const annualRows: Record<string, unknown>[] = [];
  const rowByYear = new Map<number, Record<string, number | null>>();

  for (let yr = 1951; yr <= 2026; yr++) {
    const indDjf = store.get('INDIA_MAIN')!.DJF.get(yr);
    const indMam = store.get('INDIA_MAIN')!.MAM.get(yr);
    const indMay = store.get('INDIA_MAIN')!.MAY.get(yr);
    const nwMam = store.get('NW_HEATLOW')!.MAM.get(yr);
    const nwMay = store.get('NW_HEATLOW')!.MAY.get(yr);
    const asMam = store.get('ARABIAN_SEA')!.MAM.get(yr);
    const asMay = store.get('ARABIAN_SEA')!.MAY.get(yr);
    const bobMam = store.get('BAY_BENGAL')!.MAM.get(yr);
    const bobMay = store.get('BAY_BENGAL')!.MAY.get(yr);
    const tibMam = store.get('TIBET')!.MAM.get(yr);
    const ceioMay = store.get('CEIO')!.MAY.get(yr);

    const asMslpMay = avg(asMay, 'mslp');
    const nwMslpMay = avg(nwMay, 'mslp');
    const mslpGradMay =
      asMslpMay !== null && nwMslpMay !== null ? asMslpMay - nwMslpMay : null;

    const asMslpMam = avg(asMam, 'mslp');
    const nwMslpMam = avg(nwMam, 'mslp');
    const mslpGradMam =
      asMslpMam !== null && nwMslpMam !== null ? asMslpMam - nwMslpMam : null;

    const nwT2mMam = avg(nwMam, 't2m');
    const asT2mMam = avg(asMam, 't2m');
    const thermalGradMam =
      nwT2mMam !== null && asT2mMam !== null ? nwT2mMam - asT2mMam : null;

    const drv = driverByYear.get(yr);
    const onset = optNum(drv?.kerala_onset_days_june1);
    const jjasAnom = gridAllIndia.get(yr) ?? null;

    const rec: Record<string, number | null> = {
      year: yr,
      india_mam_t2m_c: round(avg(indMam, 't2m'), 3),
      india_mam_rh_pct: round(avg(indMam, 'rh'), 3),
      india_mam_mslp_hpa: round(avg(indMam, 'mslp'), 3),
      india_mam_cloud_pct: round(avg(indMam, 'tcc'), 3),
      india_mam_low_cloud_pct: round(avg(indMam, 'lcc'), 3),
      india_mam_high_cloud_pct: round(avg(indMam, 'hcc'), 3),
      india_mam_cape_jkg: round(avg(indMam, 'cape'), 2),
      india_djf_cloud_pct: round(avg(indDjf, 'tcc'), 3),
      india_djf_rh_pct: round(avg(indDjf, 'rh'), 3),
      india_may_t2m_c: round(avg(indMay, 't2m'), 3),
      india_may_rh_pct: round(avg(indMay, 'rh'), 3),
      india_may_cloud_pct: round(avg(indMay, 'tcc'), 3),
      india_may_cape_jkg: round(avg(indMay, 'cape'), 2),
      nw_heatlow_may_mslp_hpa: round(nwMslpMay, 3),
      mslp_grad_as_minus_nw_mam_hpa: round(mslpGradMam, 3),
      mslp_grad_as_minus_nw_may_hpa: round(mslpGradMay, 3),
      thermal_contrast_nw_minus_as_mam_c: round(thermalGradMam, 3),
      arabian_sea_may_u10_ms: round(avg(asMay, 'u10'), 3),
      arabian_sea_may_v10_ms: round(avg(asMay, 'v10'), 3),
      arabian_sea_may_wspd_ms: round(avg(asMay, 'wspd'), 3),
      arabian_sea_may_cape_jkg: round(avg(asMay, 'cape'), 2),
      bay_bengal_may_cape_jkg: round(avg(bobMay, 'cape'), 2),
      bay_bengal_may_cloud_pct: round(avg(bobMay, 'tcc'), 3),
      bay_bengal_mam_mslp_hpa: round(avg(bobMam, 'mslp'), 3),
      tibet_mam_t2m_c: round(avg(tibMam, 't2m'), 3),
      tibet_mam_cloud_pct: round(avg(tibMam, 'tcc'), 3),
      ceio_may_u10_ms: round(avg(ceioMay, 'u10'), 3),
      // 8 Classical Vāyu Directions over Indian Mainland (MAM & DJF Garbha)
      vayu_mam_uttara_n_pct: round(vayuPct(indMam, 'N (Uttara)'), 2),
      vayu_mam_ishanya_ne_pct: round(vayuPct(indMam, 'NE (Ishanya)'), 2),
      vayu_mam_purva_e_pct: round(vayuPct(indMam, 'E (Purva)'), 2),
      vayu_mam_agneya_se_pct: round(vayuPct(indMam, 'SE (Agneya)'), 2),
      vayu_mam_dakshina_s_pct: round(vayuPct(indMam, 'S (Dakshina)'), 2),
      vayu_mam_nairutya_sw_pct: round(vayuPct(indMam, 'SW (Nairutya)'), 2),
      vayu_mam_paschima_w_pct: round(vayuPct(indMam, 'W (Paschima)'), 2),
      vayu_mam_vayavya_nw_pct: round(vayuPct(indMam, 'NW (Vayavya)'), 2),
      vayu_djf_ishanya_ne_pct: round(vayuPct(indDjf, 'NE (Ishanya)'), 2),
      vayu_djf_purva_e_pct: round(vayuPct(indDjf, 'E (Purva)'), 2),
      vayu_djf_paschima_w_pct: round(vayuPct(indDjf, 'W (Paschima)'), 2),
      vayu_may_nairutya_sw_pct: round(vayuPct(indMay, 'SW (Nairutya)'), 2),
      gridded_all_india_jjas_anom_pct: jjasAnom,
      kerala_onset_days_june1: onset,
    };

    annualRows.push(rec);
    rowByYear.set(yr, rec);
  }

  // Statistical Hypothesis Tests (BH-FDR Controlled):
  // A) Classical 8-Compass Vāyu Wind Directions (MAM & May)
  // B) Classical Meghagarbha (DJF & MAM Cloud Cover, RH, CAPE)
  // C) Physical Monsoon Precursors (MSLP Gradient, Arabian Sea Somali Jet, Bay of Bengal CAPE, Tibetan Plateau)
  interface RawStatTest {
    category: string;
    indicator: string;
    classical_or_physical_basis: string;
    target: string;
    span: string;
    n_years: number;
    pearson_r: number;
    spearman_rho: number;
    r_squared_pct: number;
    p_value: number;
    p_raw: number;
  }

  const rawStatTests: RawStatTest[] = [];
  const runCorrTest = (
    category: string,
    indicator: string,
    basis: string,
    colKey: string,
    targetKey: 'gridded_all_india_jjas_anom_pct' | 'kerala_onset_days_june1',
    targetLabel: string,
    span: string,
  ) => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let yr = 1951; yr <= 2026; yr++) {
      const r = rowByYear.get(yr);
      if (!r) continue;
      const xv = r[colKey];
      const yv = r[targetKey];
      if (xv !== null && xv !== undefined && yv !== null && yv !== undefined) {
        xs.push(xv);
        ys.push(yv);
      }
    }
    const rVal = pearsonR(xs, ys);
    const rhoVal = spearmanRho(xs, ys);
    const pVal = corrPValue(rVal, xs.length);
    rawStatTests.push({
      category,
      indicator,
      classical_or_physical_basis: basis,
      target: targetLabel,
      span,
      n_years: xs.length,
      pearson_r: Number(rVal.toFixed(4)),
      spearman_rho: Number(rhoVal.toFixed(4)),
      r_squared_pct: Number((rVal * rVal * 100).toFixed(2)),
      p_value: Number(pVal.toFixed(6)),
      p_raw: pVal,
    });
  };

  const vayuColSpecs: Array<{ dir: VayuDir; col: string }> = [
    { dir: 'N (Uttara)', col: 'vayu_mam_uttara_n_pct' },
    { dir: 'NE (Ishanya)', col: 'vayu_mam_ishanya_ne_pct' },
    { dir: 'E (Purva)', col: 'vayu_mam_purva_e_pct' },
    { dir: 'SE (Agneya)', col: 'vayu_mam_agneya_se_pct' },
    { dir: 'S (Dakshina)', col: 'vayu_mam_dakshina_s_pct' },
    { dir: 'SW (Nairutya)', col: 'vayu_mam_nairutya_sw_pct' },
    { dir: 'W (Paschima)', col: 'vayu_mam_paschima_w_pct' },
    { dir: 'NW (Vayavya)', col: 'vayu_mam_vayavya_nw_pct' },
  ];

  for (const vc of vayuColSpecs) {
    runCorrTest(
      'Classical Vāyu (8-Compass Wind)',
      `India MAM ${vc.dir} Wind (%)`,
      VAYU_CLASSICAL_CLAIM[vc.dir],
      vc.col,
      'gridded_all_india_jjas_anom_pct',
      'IMD 0.25° All-India JJAS Rain (%)',
      '1951–2024',
    );
    runCorrTest(
      'Classical Vāyu (8-Compass Wind)',
      `India MAM ${vc.dir} Wind (%)`,
      VAYU_CLASSICAL_CLAIM[vc.dir],
      vc.col,
      'kerala_onset_days_june1',
      'IMD Kerala Monsoon Onset (days)',
      '1951–2026',
    );
  }

  const garbhaAndPhysSpecs: Array<{
    cat: string;
    label: string;
    basis: string;
    col: string;
  }> = [
    {
      cat: 'Meghagarbha (Cloud & Moisture)',
      label: 'India DJF Total Cloud Cover (%)',
      basis: 'BS 21 Garbhalakṣaṇa (Pauṣa–Māgha cloud pregnancy)',
      col: 'india_djf_cloud_pct',
    },
    {
      cat: 'Meghagarbha (Cloud & Moisture)',
      label: 'India DJF Relative Humidity (%)',
      basis: 'BS 21 · Khanār Bacan Pauṣa fog/moisture proxy',
      col: 'india_djf_rh_pct',
    },
    {
      cat: 'Meghagarbha (Cloud & Moisture)',
      label: 'India MAM Total Cloud Cover (%)',
      basis: 'Pre-monsoon Caitra–Jyeṣṭha cloud pregnancy',
      col: 'india_mam_cloud_pct',
    },
    {
      cat: 'Meghagarbha (Cloud & Moisture)',
      label: 'India May CAPE (J/kg)',
      basis: 'Pre-onset atmospheric convective instability',
      col: 'india_may_cape_jkg',
    },
    {
      cat: 'Meghagarbha (Cloud & Moisture)',
      label: 'India May SW (Nairṛtya) Wind (%)',
      basis: 'Early southwest monsoon wind establishment over India',
      col: 'vayu_may_nairutya_sw_pct',
    },
    {
      cat: 'Physical Monsoon Dynamics',
      label: 'Arabian Sea May Zonal Wind u10 (m/s)',
      basis: 'Cross-equatorial Somali / Low-Level Jet onset trigger',
      col: 'arabian_sea_may_u10_ms',
    },
    {
      cat: 'Physical Monsoon Dynamics',
      label: 'Arabian Sea May Wind Speed (m/s)',
      basis: 'Pre-onset marine wind intensification',
      col: 'arabian_sea_may_wspd_ms',
    },
    {
      cat: 'Physical Monsoon Dynamics',
      label: 'Arabian Sea May CAPE (J/kg)',
      basis: 'Pre-onset marine moist convective energy',
      col: 'arabian_sea_may_cape_jkg',
    },
    {
      cat: 'Physical Monsoon Dynamics',
      label: 'Bay of Bengal May Cloud Cover (%)',
      basis: 'Pre-onset Bay of Bengal convective burst',
      col: 'bay_bengal_may_cloud_pct',
    },
    {
      cat: 'Physical Monsoon Dynamics',
      label: 'MSLP Gradient (Arabian Sea − NW Heat Low, May)',
      basis: 'Meridional surface pressure gradient driving monsoon flow',
      col: 'mslp_grad_as_minus_nw_may_hpa',
    },
    {
      cat: 'Physical Monsoon Dynamics',
      label: 'Thermal Contrast (NW India − Arabian Sea, MAM)',
      basis: 'Land–ocean surface thermal gradient',
      col: 'thermal_contrast_nw_minus_as_mam_c',
    },
    {
      cat: 'Physical Monsoon Dynamics',
      label: 'Tibetan Plateau MAM T2m (°C)',
      basis: 'Elevated Himalayan–Tibetan thermal pump',
      col: 'tibet_mam_t2m_c',
    },
  ];

  for (const sp of garbhaAndPhysSpecs) {
    runCorrTest(
      sp.cat,
      sp.label,
      sp.basis,
      sp.col,
      'gridded_all_india_jjas_anom_pct',
      'IMD 0.25° All-India JJAS Rain (%)',
      '1951–2024',
    );
    runCorrTest(
      sp.cat,
      sp.label,
      sp.basis,
      sp.col,
      'kerala_onset_days_june1',
      'IMD Kerala Monsoon Onset (days)',
      '1951–2026',
    );
  }

  const qVals = benjaminiHochberg(rawStatTests.map((t) => t.p_raw));
  const testsOut = rawStatTests.map((t, i) => {
    const { p_raw: _drop, ...rest } = t;
    const q = qVals[i];
    return {
      ...rest,
      bh_fdr_q: Number(q.toFixed(5)),
      significant_fdr_005: q < 0.05 ? 'Yes' : 'No',
    };
  });

  // Expanding-Origin CV Ablation (1975–2016 & 1996–2016)
  // Testing BOTH: (1) All-India JJAS Rainfall Anomaly (%), and (2) Kerala Monsoon Onset Date!
  interface CvRow {
    year: number;
    yRain: number;
    yOnset: number;
    ensoIod: number[];
    eqwin: number[];
    vayuGarbha: number[];
    eraPhys: number[];
    astro: number[];
  }
  const cvRows: CvRow[] = [];
  for (let yr = 1952; yr <= 2016; yr++) {
    const r = rowByYear.get(yr);
    const drv = driverByYear.get(yr);
    const eq = eqByYear.get(yr);
    const ast = astroByYear.get(yr);
    if (!r || !drv || !eq || !ast) continue;
    if (
      r.gridded_all_india_jjas_anom_pct === null ||
      r.kerala_onset_days_june1 === null
    ) {
      continue;
    }

    const ensoIod = [
      Number(drv.nino34_djf),
      Number(drv.nino34_mam),
      Number(drv.nino34_may),
      Number(drv.nino34_tendency),
      Number(drv.dmi_djf),
      Number(drv.dmi_mam),
      Number(drv.dmi_may),
      Number(drv.dmi_tendency),
    ];
    const eqwin = [
      Number(eq.eqwin_djf),
      Number(eq.eqwin_mam),
      Number(eq.eqwin_may),
      Number(eq.eqwin_tendency_mam_minus_djf),
    ];
    const vayuGarbha = [
      r.india_djf_cloud_pct ?? 0,
      r.india_djf_rh_pct ?? 0,
      r.india_mam_cloud_pct ?? 0,
      r.vayu_mam_ishanya_ne_pct ?? 0,
      r.vayu_mam_purva_e_pct ?? 0,
      r.vayu_mam_nairutya_sw_pct ?? 0,
      r.vayu_mam_paschima_w_pct ?? 0,
      r.vayu_may_nairutya_sw_pct ?? 0,
    ];
    const eraPhys = [
      r.arabian_sea_may_u10_ms ?? 0,
      r.arabian_sea_may_wspd_ms ?? 0,
      r.arabian_sea_may_cape_jkg ?? 0,
      r.bay_bengal_may_cloud_pct ?? 0,
      r.mslp_grad_as_minus_nw_may_hpa ?? 0,
      r.thermal_contrast_nw_minus_as_mam_c ?? 0,
      r.tibet_mam_t2m_c ?? 0,
    ];

    if (![...ensoIod, ...eqwin].every(Number.isFinite)) continue;
    cvRows.push({
      year: yr,
      yRain: r.gridded_all_india_jjas_anom_pct,
      yOnset: r.kerala_onset_days_june1,
      ensoIod,
      eqwin,
      vayuGarbha,
      eraPhys,
      astro: ast,
    });
  }

  const ablationOut: Record<string, unknown>[] = [];
  const modelSpecs: Array<{
    id: string;
    label: string;
    lambda: number;
    getX: (c: CvRow) => number[];
  }> = [
    { id: 'CLIM', label: 'Climatology Baseline', lambda: 1, getX: () => [] },
    {
      id: 'ASTRO-14',
      label: 'Symbolic Jyotiṣa Only (14 Rules)',
      lambda: 40,
      getX: (c) => c.astro,
    },
    {
      id: 'ERA5-VAYU-GARBHA',
      label: 'Empirical ERA5 Vāyu + Meghagarbha (Cloud/Wind)',
      lambda: 30,
      getX: (c) => c.vayuGarbha,
    },
    {
      id: 'ERA5-ATMOS-PHYS',
      label: 'ERA5 Pre-Monsoon Ocean–Atmos Dynamics (Jet/MSLP/CAPE)',
      lambda: 25,
      getX: (c) => c.eraPhys,
    },
    {
      id: 'PHYS-ENSO-IOD-EQWIN',
      label: 'Pre-31-May ENSO + IOD + ERA5 EQUINOO',
      lambda: 30,
      getX: (c) => [...c.ensoIod, ...c.eqwin],
    },
    {
      id: 'PHYS-ALL-ERA5',
      label: 'Full Physical (ENSO + IOD + EQUINOO + ERA5 Atmos)',
      lambda: 35,
      getX: (c) => [...c.ensoIod, ...c.eqwin, ...c.eraPhys],
    },
    {
      id: 'PHYS-ALL-PLUS-ASTRO',
      label: 'Full Physical + 14 Symbolic Jyotiṣa Rules',
      lambda: 45,
      getX: (c) => [...c.ensoIod, ...c.eqwin, ...c.eraPhys, ...c.astro],
    },
  ];

  for (const target of [
    { key: 'yRain' as const, label: 'All-India JJAS Rainfall (%)', unit: '%' },
    { key: 'yOnset' as const, label: 'Kerala Monsoon Onset (days)', unit: 'd' },
  ]) {
    for (const win of [
      { label: 'Expanding CV (1975–2016)', start: 1975, end: 2016 },
      { label: 'Holdout (1996–2016)', start: 1996, end: 2016 },
    ]) {
      const testRows = cvRows.filter(
        (r) => r.year >= win.start && r.year <= win.end,
      );
      const actual = testRows.map((r) => r[target.key]);
      for (const sp of modelSpecs) {
        const preds: number[] = [];
        for (const tr of testRows) {
          const train = cvRows.filter((r) => r.year < tr.year);
          if (sp.id === 'CLIM') {
            preds.push(mean(train.map((r) => r[target.key])) ?? 0);
          } else {
            const fitted = fitRidge(
              train.map((r) => sp.getX(r)),
              train.map((r) => r[target.key]),
              sp.lambda,
            );
            preds.push(fitted.predict(sp.getX(tr)));
          }
        }
        const ev = evalPredictions(actual, preds);
        ablationOut.push({
          target: target.label,
          window: win.label,
          model_id: sp.id,
          model_label: sp.label,
          n_test_years: actual.length,
          mae: Number(ev.mae.toFixed(2)),
          rmse: Number(ev.rmse.toFixed(2)),
          pearson_r: Number(ev.r.toFixed(3)),
          msess_vs_clim: Number(ev.msess.toFixed(3)),
        });
      }
    }
  }

  // Long-term 1951–2026 ERA5 Pre-Monsoon Climate Trends (Mann-Kendall + Sen's Slope)
  const trendVars: Array<{ key: string; label: string; unit: string }> = [
    { key: 'india_mam_t2m_c', label: 'Indian Mainland MAM T2m', unit: '°C' },
    { key: 'tibet_mam_t2m_c', label: 'Tibetan Plateau MAM T2m', unit: '°C' },
    { key: 'india_may_cape_jkg', label: 'Indian Mainland May CAPE', unit: 'J/kg' },
    { key: 'arabian_sea_may_cape_jkg', label: 'Arabian Sea May CAPE', unit: 'J/kg' },
    { key: 'india_mam_cloud_pct', label: 'Indian Mainland MAM Total Cloud', unit: '%' },
    { key: 'mslp_grad_as_minus_nw_may_hpa', label: 'May MSLP Gradient (AS − NW)', unit: 'hPa' },
    { key: 'arabian_sea_may_u10_ms', label: 'Arabian Sea May u10 Jet', unit: 'm/s' },
  ];

  const era5Trends = trendVars.map((tv) => {
    const yrs: number[] = [];
    const vals: number[] = [];
    for (let yr = 1951; yr <= 2026; yr++) {
      const v = rowByYear.get(yr)?.[tv.key];
      if (v !== null && v !== undefined) {
        yrs.push(yr);
        vals.push(v);
      }
    }
    const mk = mannKendallAndSen(yrs, vals);
    return {
      variable: tv.label,
      unit: tv.unit,
      n_years: yrs.length,
      mean_1951_2026: round(mean(vals), 3),
      sen_per_decade: round(mk.senPerDecade, 4),
      mk_z: round(mk.mkZ, 3),
      mk_p: round(mk.mkP, 6),
    };
  });

  // Write permanent compact outputs to public/assets/aistudio/
  fs.writeFileSync(
    path.join(OUT_DIR, 'era5_premonsoon_annual_1951_2026.csv'),
    toCsv(Object.keys(annualRows[0]), annualRows),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'era5_premonsoon_vayu_tests.csv'),
    toCsv(Object.keys(testsOut[0]), testsOut),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'era5_premonsoon_ablation.csv'),
    toCsv(Object.keys(ablationOut[0]), ablationOut),
  );

  const audit = {
    generated_at: new Date().toISOString(),
    source_parts: partFiles.map((f) => path.basename(f)),
    total_rows_scanned: totalRows,
    unique_1deg_grid_cells: uniqueCells.size,
    spatial_extent: '5°S–38°N, 60°E–98°E (1°×1°)',
    year_span: '1951–2026 (76 years · Dec–May pre-monsoon)',
    vayu_direction_counts: globalVayuCounts,
    fdr_significant_tests_count: testsOut.filter(
      (t) => t.significant_fdr_005 === 'Yes',
    ).length,
    total_tests_count: testsOut.length,
    era5_trends: era5Trends,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'era5_premonsoon_audit.json'),
    JSON.stringify(audit, null, 2),
  );

  console.log('=== ERA5 Pre-Monsoon (1951–2026 · 780,780 rows) Analysis Complete ===');
  console.log('\n--- ERA5 Pre-Monsoon Climate Trends (1951–2026) ---');
  console.table(era5Trends);
  console.log('\n--- FDR-Significant Vāyu / Meghagarbha / Physical Precursor Tests ---');
  console.table(
    testsOut
      .filter((t) => t.significant_fdr_005 === 'Yes' || t.p_value < 0.05)
      .map((t) => ({
        cat: t.category.slice(0, 18),
        indicator: t.indicator,
        target: t.target.includes('Onset') ? 'Kerala Onset' : 'All-India JJAS',
        r: t.pearson_r,
        p: t.p_value,
        q: t.bh_fdr_q,
        fdr: t.significant_fdr_005,
      })),
  );
  console.log('\n--- Expanding-Origin Ablation (JJAS Rain & Kerala Onset) ---');
  console.table(ablationOut);
}

main();
