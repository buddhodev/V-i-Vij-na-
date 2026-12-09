/**
 * IMD 0.25° High-Resolution Gridded Rainfall Analysis Pipeline (1901–2024)
 * Source: 23.85 GB all_india_historical_rainfall_1901_2024.csv
 *         (788,742,765 rows scanned · 224,824,445 valid land obs · 4,964 0.25° cells · 45,291 days)
 *
 * Reads the extracted summaries from data/gridded_imd/ and outputs compact,
 * publication-ready CSV/JSON files into public/assets/aistudio/:
 *   1. imd_gridded_audit.json
 *   2. imd_gridded_regional_annual.csv
 *   3. imd_gridded_grid_climatology.csv
 *   4. imd_gridded_trends.csv
 *   5. imd_gridded_solar_naksatras.csv
 *   6. imd_gridded_daily_astro_tests.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const IN_DIR = path.resolve('data/gridded_imd');
const OUT_DIR = path.resolve('public/assets/aistudio');

const DEG2RAD = Math.PI / 180;
const IAU_P_DEG_YR = 50.28796195 / 3600;
const LAHIRI_J2000 = 23.857092;

const NAKSATRAS = [
  'Aśvinī', 'Bharaṇī', 'Kṛttikā', 'Rohiṇī', 'Mṛgaśīrṣa', 'Ārdrā',
  'Punarvasu', 'Puṣya', 'Āśleṣā', 'Maghā', 'Pūrva Phālgunī', 'Uttara Phālgunī',
  'Hasta', 'Citrā', 'Svātī', 'Viśākhā', 'Anurādhā', 'Jyeṣṭhā',
  'Mūla', 'Pūrva Āṣāḍhā', 'Uttara Āṣāḍhā', 'Śravaṇa', 'Dhaniṣṭhā', 'Śatabhiṣā',
  'Pūrva Bhādrapadā', 'Uttara Bhādrapadā', 'Revatī',
];

const WATERY_NAKS = new Set([7, 8, 18, 19, 20, 21, 24, 25, 26]);
const FIERY_DRY_NAKS = new Set([1, 2, 9, 15, 17]);

function norm360(d: number): number {
  const x = d % 360;
  return x < 0 ? x + 360 : x;
}

function toJD(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    B -
    1524.5
  );
}

function ayanamsaLahiri(jd: number): number {
  const yrsFromJ2000 = (jd - 2451545.0) / 365.25;
  return LAHIRI_J2000 + yrsFromJ2000 * IAU_P_DEG_YR;
}

/** Apparent solar tropical longitude (Meeus low-precision, ~0.01° accuracy) */
function sunTropicalLon(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const Mr = M * DEG2RAD;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mr) +
    0.000289 * Math.sin(3 * Mr);
  return norm360(L0 + C);
}

/** Apparent lunar tropical longitude (Meeus truncated ELP, ~0.1° accuracy) */
function moonTropicalLon(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const Lp = norm360(218.3164477 + 481267.88123421 * T);
  const D = norm360(297.8501921 + 445267.1114034 * T) * DEG2RAD;
  const M = norm360(357.5291092 + 35999.0502909 * T) * DEG2RAD;
  const Mp = norm360(134.9633964 + 477198.8675055 * T) * DEG2RAD;
  const F = norm360(93.272095 + 483202.0175233 * T) * DEG2RAD;
  const lon =
    Lp +
    6.288774 * Math.sin(Mp) +
    1.274027 * Math.sin(2 * D - Mp) +
    0.658314 * Math.sin(2 * D) +
    0.213618 * Math.sin(2 * Mp) -
    0.185116 * Math.sin(M) -
    0.114332 * Math.sin(2 * F) +
    0.058793 * Math.sin(2 * D - 2 * Mp) +
    0.057066 * Math.sin(2 * D - M - Mp) +
    0.053322 * Math.sin(2 * D + Mp);
  return norm360(lon);
}

/** Simple deterministic PRNG (Mulberry32) for reproducible bootstrap/permutation */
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

function normalTwoSidedP(z: number): number {
  return Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2)));
}

/** Mann-Kendall trend test + Sen's slope (per decade) */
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
    slopes.length % 2 === 1
      ? slopes[mid]
      : (slopes[mid - 1] + slopes[mid]) / 2;
  const varS = (n * (n - 1) * (2 * n + 5)) / 18;
  const Z = S > 0 ? (S - 1) / Math.sqrt(varS) : S < 0 ? (S + 1) / Math.sqrt(varS) : 0;
  const p = normalTwoSidedP(Z);
  return {
    senPerDecade: senPerYr * 10,
    mkZ: Z,
    mkP: p,
  };
}

function benjaminiHochberg(pValues: number[]): number[] {
  const m = pValues.length;
  const indexed = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let prev = 1;
  for (let k = m - 1; k >= 0; k--) {
    const rank = k + 1;
    const raw = (indexed[k].p * m) / rank;
    prev = Math.min(prev, Math.min(1, raw));
    q[indexed[k].i] = prev;
  }
  return q;
}

function meanOf(arr: number[]): number {
  if (arr.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

function pearsonR(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 3) return 0;
  const mx = meanOf(xs);
  const my = meanOf(ys);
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

/** Find UTC JD when sidereal sun hits targetDeg (0 = Mesa, 270 = Makara) near approxDate */
function findSolarIngressJD(
  year: number,
  approxMonth: number,
  approxDay: number,
  targetSiderealDeg: number,
): number {
  let jd = toJD(year, approxMonth, approxDay);
  for (let iter = 0; iter < 8; iter++) {
    const sid = norm360(sunTropicalLon(jd) - ayanamsaLahiri(jd));
    let diff = targetSiderealDeg - sid;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    jd += diff / 0.9856;
  }
  return jd;
}

/** Find Caitra Sukla Pratipada (first new moon after sidereal Sun enters Pisces ~330°) */
function findCaitraWeekday(year: number): number {
  let jd = toJD(year, 3, 10);
  // Step forward until first conjunction after Sun sidereal >= 330° (or <= 30°)
  let prevDiff = norm360(moonTropicalLon(jd) - sunTropicalLon(jd));
  for (let step = 0; step < 65; step++) {
    jd += 0.5;
    const diff = norm360(moonTropicalLon(jd) - sunTropicalLon(jd));
    if (prevDiff > 300 && diff < 60) {
      const sunSid = norm360(sunTropicalLon(jd) - ayanamsaLahiri(jd));
      if (sunSid >= 330 || sunSid < 35) {
        // IST sunrise of the tithi following amavasya
        const istJd = jd + 5.5 / 24 + 0.5;
        return Math.floor(istJd + 1.5) % 7; // 0=Sun..6=Sat
      }
    }
    prevDiff = diff;
  }
  return 0;
}

/** Mean heliocentric->approx geocentric outer planet longitudes for 1901-2024 */
function planetSiderealLonMay31(year: number, planet: 'mars' | 'jupiter' | 'saturn'): number {
  const jd = toJD(year, 5, 31);
  const d = jd - 2451545.0;
  // Mean longitudes (deg) at J2000 + daily motion
  const params = {
    mars: { L0: 355.453, n: 0.52403295, r: 1.5237 },
    jupiter: { L0: 34.404, n: 0.08309121, r: 5.2026 },
    saturn: { L0: 49.944, n: 0.03345965, r: 9.5549 },
  }[planet];
  const Lp = norm360(params.L0 + params.n * d) * DEG2RAD;
  const Le = norm360(100.464 + 0.9856091 * d) * DEG2RAD;
  const x = params.r * Math.cos(Lp) - Math.cos(Le);
  const y = params.r * Math.sin(Lp) - Math.sin(Le);
  const geoTrop = norm360((Math.atan2(y, x) * 180) / Math.PI);
  return norm360(geoTrop - ayanamsaLahiri(jd));
}

function main() {
  const auditRaw = JSON.parse(
    fs.readFileSync(
      path.join(IN_DIR, 'all_india_historical_rainfall_1901_2024_audit.json'),
      'utf8',
    ),
  );

  // 1. Parse Regional Annual CSV (744 rows = 6 regions x 124 yrs)
  const regRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(
        IN_DIR,
        'all_india_historical_rainfall_1901_2024_regional_annual.csv',
      ),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;

  // Group by region to compute 1901-2024 and 1961-2010 reference means & anomalies
  const byRegion = new Map<string, Array<Record<string, number | string>>>();
  for (const r of regRaw) {
    const region = r.region;
    if (!byRegion.has(region)) byRegion.set(region, []);
    byRegion.get(region)!.push({
      region,
      year: Number(r.year),
      n_valid_obs: Number(r.n_valid_obs),
      mean_daily_ann_mm: Number(r.mean_daily_ann_mm),
      ann_mm: Number(r.est_ann_total_mm),
      jjas_obs: Number(r.jjas_obs),
      mean_daily_jjas_mm: Number(r.mean_daily_jjas_mm),
      jjas_mm: Number(r.est_jjas_total_mm),
      rainy_obs_pct: Number(r.rainy_obs_pct),
      heavy_obs_pct: Number(r.heavy_obs_pct),
      jan_mean_mm: Number(r.jan_mean_mm),
      feb_mean_mm: Number(r.feb_mean_mm),
      mar_mean_mm: Number(r.mar_mean_mm),
      apr_mean_mm: Number(r.apr_mean_mm),
      may_mean_mm: Number(r.may_mean_mm),
      jun_mean_mm: Number(r.jun_mean_mm),
      jul_mean_mm: Number(r.jul_mean_mm),
      aug_mean_mm: Number(r.aug_mean_mm),
      sep_mean_mm: Number(r.sep_mean_mm),
      oct_mean_mm: Number(r.oct_mean_mm),
      nov_mean_mm: Number(r.nov_mean_mm),
      dec_mean_mm: Number(r.dec_mean_mm),
    });
  }

  const regionalOut: Record<string, unknown>[] = [];
  const trendsOut: Record<string, unknown>[] = [];

  for (const [region, rows] of byRegion.entries()) {
    rows.sort((a, b) => Number(a.year) - Number(b.year));
    const refJjas = meanOf(rows.map((r) => Number(r.jjas_mm)));
    const refAnn = meanOf(rows.map((r) => Number(r.ann_mm)));

    for (const r of rows) {
      const jjas = Number(r.jjas_mm);
      const anom = ((jjas - refJjas) / refJjas) * 100;
      const cls =
        anom <= -10
          ? 'Below Normal'
          : anom >= 10
            ? 'Above Normal'
            : 'Normal';
      regionalOut.push({
        ...r,
        reference_jjas_mm: Number(refJjas.toFixed(2)),
        reference_ann_mm: Number(refAnn.toFixed(2)),
        anomaly_pct: Number(anom.toFixed(2)),
        rainfall_class: cls,
      });
    }

    const years = rows.map((r) => Number(r.year));
    const jjasVals = rows.map((r) => Number(r.jjas_mm));
    const rainyVals = rows.map((r) => Number(r.rainy_obs_pct));
    const heavyVals = rows.map((r) => Number(r.heavy_obs_pct));

    const mkJjas = mannKendallAndSen(years, jjasVals);
    const mkRainy = mannKendallAndSen(years, rainyVals);
    const mkHeavy = mannKendallAndSen(years, heavyVals);

    // Split early (1901-1962) vs recent (1963-2024) + post-1950 heavy trend
    const earlyRows = rows.filter((r) => Number(r.year) <= 1962);
    const lateRows = rows.filter((r) => Number(r.year) >= 1963);
    const post1950 = rows.filter((r) => Number(r.year) >= 1950);
    const mkHeavyPost50 = mannKendallAndSen(
      post1950.map((r) => Number(r.year)),
      post1950.map((r) => Number(r.heavy_obs_pct)),
    );

    trendsOut.push({
      region,
      n_years: rows.length,
      mean_jjas_mm: Number(refJjas.toFixed(2)),
      mean_ann_mm: Number(refAnn.toFixed(2)),
      jjas_sen_mm_per_decade: Number(mkJjas.senPerDecade.toFixed(2)),
      jjas_mk_z: Number(mkJjas.mkZ.toFixed(3)),
      jjas_mk_p: Number(mkJjas.mkP.toFixed(4)),
      rainy_pct_early: Number(
        meanOf(earlyRows.map((r) => Number(r.rainy_obs_pct))).toFixed(2),
      ),
      rainy_pct_late: Number(
        meanOf(lateRows.map((r) => Number(r.rainy_obs_pct))).toFixed(2),
      ),
      rainy_sen_pct_per_decade: Number(mkRainy.senPerDecade.toFixed(3)),
      rainy_mk_p: Number(mkRainy.mkP.toFixed(4)),
      heavy_pct_early: Number(
        meanOf(earlyRows.map((r) => Number(r.heavy_obs_pct))).toFixed(4),
      ),
      heavy_pct_late: Number(
        meanOf(lateRows.map((r) => Number(r.heavy_obs_pct))).toFixed(4),
      ),
      heavy_sen_pct_per_decade: Number(mkHeavy.senPerDecade.toFixed(4)),
      heavy_mk_z: Number(mkHeavy.mkZ.toFixed(3)),
      heavy_mk_p: Number(mkHeavy.mkP.toFixed(4)),
      heavy_post1950_sen_per_decade: Number(
        mkHeavyPost50.senPerDecade.toFixed(4),
      ),
      heavy_post1950_mk_p: Number(mkHeavyPost50.mkP.toFixed(4)),
    });
  }

  // 2. Copy Grid Climatology directly to public/assets/aistudio/
  fs.copyFileSync(
    path.join(
      IN_DIR,
      'all_india_historical_rainfall_1901_2024_grid_climatology.csv',
    ),
    path.join(OUT_DIR, 'imd_gridded_grid_climatology.csv'),
  );

  // 3. Parse Daily All-India 45,291-day CSV
  const dailyRaw = Papa.parse<Record<string, string>>(
    fs.readFileSync(
      path.join(
        IN_DIR,
        'all_india_historical_rainfall_1901_2024_all_india_daily.csv',
      ),
      'utf8',
    ),
    { header: true, skipEmptyLines: true },
  ).data;

  interface EnrichedDay {
    year: number;
    month: number;
    day: number;
    rainMm: number;
    maxCellMm: number;
    rainyPct: number;
    heavyPct: number;
    sunNaks: number;
    moonNaks: number;
    tithi: number;
    weekday: number;
  }

  const naksBuckets = Array.from({ length: 27 }, (_, idx) => ({
    idx,
    name: NAKSATRAS[idx],
    nDays: 0,
    rainSum: 0,
    rainyPctSum: 0,
    heavyPctSum: 0,
    peakAllIndiaMm: 0,
  }));

  const jjasDays: EnrichedDay[] = [];
  let maxAllIndiaDay = { date: '', mm: 0, maxCell: 0, heavyPct: 0 };

  for (const r of dailyRaw) {
    const year = Number(r.year);
    const month = Number(r.month);
    const day = Number(r.day);
    const rainMm = Number(r.mean_rain_mm);
    const maxCellMm = Number(r.max_cell_mm);
    const rainyPct = Number(r.pct_cells_rainy_ge2_5mm);
    const heavyPct = Number(r.pct_cells_heavy_ge64_5mm);

    if (rainMm > maxAllIndiaDay.mm) {
      maxAllIndiaDay = {
        date: r.date,
        mm: rainMm,
        maxCell: maxCellMm,
        heavyPct,
      };
    }

    // 03:00 UTC = 08:30 IST (IMD daily rainfall observation epoch)
    const jd = toJD(year, month, day) + 3 / 24;
    const ayan = ayanamsaLahiri(jd);
    const sunTrop = sunTropicalLon(jd);
    const moonTrop = moonTropicalLon(jd);
    const sunSid = norm360(sunTrop - ayan);
    const moonSid = norm360(moonTrop - ayan);
    const sunNaks = Math.floor(sunSid / (360 / 27)) % 27;
    const moonNaks = Math.floor(moonSid / (360 / 27)) % 27;
    const tithi = (Math.floor(norm360(moonTrop - sunTrop) / 12) % 30) + 1;
    const weekday = Math.floor(toJD(year, month, day) + 1.5) % 7;

    const nb = naksBuckets[sunNaks];
    nb.nDays += 1;
    nb.rainSum += rainMm;
    nb.rainyPctSum += rainyPct;
    nb.heavyPctSum += heavyPct;
    if (rainMm > nb.peakAllIndiaMm) nb.peakAllIndiaMm = rainMm;

    if (month >= 6 && month <= 9) {
      jjasDays.push({
        year,
        month,
        day,
        rainMm,
        maxCellMm,
        rainyPct,
        heavyPct,
        sunNaks,
        moonNaks,
        tithi,
        weekday,
      });
    }
  }

  const solarNaksOut = naksBuckets.map((nb) => ({
    naks_idx: nb.idx + 1,
    solar_naksatra: nb.name,
    n_days_1901_2024: nb.nDays,
    mean_daily_mm: Number((nb.rainSum / Math.max(1, nb.nDays)).toFixed(3)),
    mean_per_season_mm: Number((nb.rainSum / 124).toFixed(2)),
    mean_rainy_cells_pct: Number(
      (nb.rainyPctSum / Math.max(1, nb.nDays)).toFixed(2),
    ),
    mean_heavy_cells_pct: Number(
      (nb.heavyPctSum / Math.max(1, nb.nDays)).toFixed(4),
    ),
    peak_all_india_day_mm: Number(nb.peakAllIndiaMm.toFixed(2)),
  }));

  // 4. High-Power Daily (n = 15,128 JJAS days) + Annual (n = 124 yrs) Astro Falsification
  const rng = mulberry32(202608096);
  const N_JJAS = jjasDays.length;
  const BLOCK_L = 14;
  const N_BOOT = 800;
  const N_PERM = 1000;

  interface DailyTestSpec {
    test_id: string;
    scale: 'Daily JJAS (1901–2024)' | 'Annual JJAS (1901–2024)';
    target_metric: string;
    hypothesis: string;
    source_basis: string;
    claimed_direction: string;
    mask: Int8Array; // 1 = active, 0 = inactive, -1 = excluded
    values: Float64Array;
  }

  const rainArr = Float64Array.from(jjasDays, (d) => d.rainMm);
  const heavyArr = Float64Array.from(jjasDays, (d) => d.heavyPct);

  const mkMask = (fn: (d: EnrichedDay) => -1 | 0 | 1) =>
    Int8Array.from(jjasDays, fn);

  const purnimaMask = mkMask((d) =>
    d.tithi === 14 || d.tithi === 15 || d.tithi === 16 ? 1 : 0,
  );
  const amavasyaMask = mkMask((d) =>
    d.tithi === 29 || d.tithi === 30 || d.tithi === 1 ? 1 : 0,
  );
  const suklaMask = mkMask((d) => (d.tithi <= 15 ? 1 : 0));
  const beneficWdMask = mkMask((d) =>
    d.weekday === 1 || d.weekday === 3 || d.weekday === 4 || d.weekday === 5
      ? 1
      : 0,
  );
  const moonWaterMask = mkMask((d) =>
    WATERY_NAKS.has(d.moonNaks)
      ? 1
      : FIERY_DRY_NAKS.has(d.moonNaks)
        ? 0
        : -1,
  );

  const dailySpecs: DailyTestSpec[] = [
    {
      test_id: 'GRID-D1-PURNIMA',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'All-India Mean Rain (mm/d)',
      hypothesis: 'Pūrṇimā Window (Tithi 14–16) vs Non-Pūrṇimā',
      source_basis: 'BS 21 · KP · Lunar Tide Folklore',
      claimed_direction: 'Higher Rainfall (+)',
      mask: purnimaMask,
      values: rainArr,
    },
    {
      test_id: 'GRID-D2-AMAVASYA',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'All-India Mean Rain (mm/d)',
      hypothesis: 'Amāvāsyā Window (Tithi 29–30, 1) vs Other Days',
      source_basis: 'BS 21 · Meghamālā',
      claimed_direction: 'Higher Rainfall (+)',
      mask: amavasyaMask,
      values: rainArr,
    },
    {
      test_id: 'GRID-D3-PAKSA',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'All-India Mean Rain (mm/d)',
      hypothesis: 'Śukla Pakṣa (Waxing) vs Kṛṣṇa Pakṣa (Waning)',
      source_basis: 'Kṛṣi Parāśara · Bṛhat Saṃhitā',
      claimed_direction: 'Higher Rainfall (+)',
      mask: suklaMask,
      values: rainArr,
    },
    {
      test_id: 'GRID-D4-WEEKDAY',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'All-India Mean Rain (mm/d)',
      hypothesis: 'Benefic Weekdays (Mon/Wed/Thu/Fri) vs Malefic',
      source_basis: 'KP 14–22 · Classical Vāra Rules',
      claimed_direction: 'Higher Rainfall (+)',
      mask: beneficWdMask,
      values: rainArr,
    },
    {
      test_id: 'GRID-D5-MOON-NAKS',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'All-India Mean Rain (mm/d)',
      hypothesis: 'Moon in Watery vs Fiery/Dry Nakṣatras',
      source_basis: 'Narapati Jayacaryā · Saptanāḍī',
      claimed_direction: 'Higher Rainfall (+)',
      mask: moonWaterMask,
      values: rainArr,
    },
    {
      test_id: 'GRID-H1-PURNIMA-HEAVY',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'Heavy Rain ≥64.5mm Extent (% India)',
      hypothesis: 'Pūrṇimā Window on Extreme Heavy-Rain Extent',
      source_basis: 'BS 21 · Lunar Tide Extremes',
      claimed_direction: 'Higher Extremes (+)',
      mask: purnimaMask,
      values: heavyArr,
    },
    {
      test_id: 'GRID-H2-AMAVASYA-HEAVY',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'Heavy Rain ≥64.5mm Extent (% India)',
      hypothesis: 'Amāvāsyā Window on Extreme Heavy-Rain Extent',
      source_basis: 'BS 21 · Meghamālā',
      claimed_direction: 'Higher Extremes (+)',
      mask: amavasyaMask,
      values: heavyArr,
    },
    {
      test_id: 'GRID-H3-PAKSA-HEAVY',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'Heavy Rain ≥64.5mm Extent (% India)',
      hypothesis: 'Śukla vs Kṛṣṇa Pakṣa on Extreme Heavy-Rain Extent',
      source_basis: 'Kṛṣi Parāśara · Bṛhat Saṃhitā',
      claimed_direction: 'Higher Extremes (+)',
      mask: suklaMask,
      values: heavyArr,
    },
    {
      test_id: 'GRID-H4-WEEKDAY-HEAVY',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'Heavy Rain ≥64.5mm Extent (% India)',
      hypothesis: 'Benefic vs Malefic Weekdays on Extreme Heavy-Rain Extent',
      source_basis: 'KP 14–22 · Classical Vāra Rules',
      claimed_direction: 'Higher Extremes (+)',
      mask: beneficWdMask,
      values: heavyArr,
    },
    {
      test_id: 'GRID-H5-MOON-HEAVY',
      scale: 'Daily JJAS (1901–2024)',
      target_metric: 'Heavy Rain ≥64.5mm Extent (% India)',
      hypothesis: 'Moon in Watery vs Fiery Nakṣatras on Heavy-Rain Extent',
      source_basis: 'Narapati Jayacaryā · Saptanāḍī',
      claimed_direction: 'Higher Extremes (+)',
      mask: moonWaterMask,
      values: heavyArr,
    },
  ];

  function evalDiff(mask: Int8Array, values: Float64Array, shift = 0) {
    const n = values.length;
    let s1 = 0;
    let c1 = 0;
    let s0 = 0;
    let c0 = 0;
    for (let i = 0; i < n; i++) {
      const m = mask[(i + shift) % n];
      if (m === 1) {
        s1 += values[i];
        c1 += 1;
      } else if (m === 0) {
        s0 += values[i];
        c0 += 1;
      }
    }
    const m1 = c1 > 0 ? s1 / c1 : 0;
    const m0 = c0 > 0 ? s0 / c0 : 0;
    return { m1, m0, diff: m1 - m0, c1, c0 };
  }

  const astroTestsRaw: Array<Record<string, unknown> & { p_raw: number }> = [];

  for (const spec of dailySpecs) {
    const obs = evalDiff(spec.mask, spec.values, 0);

    // Circular-shift permutation (preserves exact autocorrelation of both rainfall and lunar/weekday series!)
    let geCount = 0;
    for (let p = 0; p < N_PERM; p++) {
      // Shift by at least 15 days so no overlap with short-range synoptic correlation
      const shift = 15 + Math.floor(rng() * (N_JJAS - 30));
      const perm = evalDiff(spec.mask, spec.values, shift);
      if (Math.abs(perm.diff) >= Math.abs(obs.diff)) geCount += 1;
    }
    const pVal = (geCount + 1) / (N_PERM + 1);

    // 14-day block bootstrap CI
    const nBlocks = Math.ceil(N_JJAS / BLOCK_L);
    const bootDiffs: number[] = [];
    for (let b = 0; b < N_BOOT; b++) {
      let s1 = 0;
      let c1 = 0;
      let s0 = 0;
      let c0 = 0;
      for (let bk = 0; bk < nBlocks; bk++) {
        const start = Math.floor(rng() * (N_JJAS - BLOCK_L));
        for (let k = 0; k < BLOCK_L; k++) {
          const idx = start + k;
          const m = spec.mask[idx];
          if (m === 1) {
            s1 += spec.values[idx];
            c1 += 1;
          } else if (m === 0) {
            s0 += spec.values[idx];
            c0 += 1;
          }
        }
      }
      bootDiffs.push((c1 > 0 ? s1 / c1 : 0) - (c0 > 0 ? s0 / c0 : 0));
    }
    bootDiffs.sort((a, b) => a - b);
    const ciLo = bootDiffs[Math.floor(N_BOOT * 0.025)];
    const ciHi = bootDiffs[Math.floor(N_BOOT * 0.975)];

    astroTestsRaw.push({
      test_id: spec.test_id,
      scale: spec.scale,
      target_metric: spec.target_metric,
      hypothesis: spec.hypothesis,
      source_basis: spec.source_basis,
      claimed_direction: spec.claimed_direction,
      n_active: obs.c1,
      n_inactive: obs.c0,
      mean_active: Number(obs.m1.toFixed(4)),
      mean_inactive: Number(obs.m0.toFixed(4)),
      diff: Number(obs.diff.toFixed(4)),
      boot_ci_lo: Number(ciLo.toFixed(4)),
      boot_ci_hi: Number(ciHi.toFixed(4)),
      perm_p: Number(pVal.toFixed(4)),
      p_raw: pVal,
    });
  }

  // 5. Annual 124-year (1901–2024) Gridded All-India JJAS Classical Ephemeris Tests
  const allIndiaAnnual = regionalOut
    .filter((r) => r.region === 'All India')
    .sort((a, b) => Number(a.year) - Number(b.year));
  const annAnomArr = Float64Array.from(allIndiaAnnual, (r) =>
    Number(r.anomaly_pct),
  );
  const annYears = allIndiaAnnual.map((r) => Number(r.year));

  const beneficSet = new Set([1, 3, 4, 5]);
  const annualRuleSpecs = [
    {
      test_id: 'GRID-A1-CAITRA',
      hypothesis: 'Caitra Śukla Pratipadā Benefic Lord (1901–2024)',
      source_basis: 'KP 14–16 · BS 19',
      claimed_direction: 'Wetter JJAS (+%)',
      mask: Int8Array.from(annYears, (y) =>
        beneficSet.has(findCaitraWeekday(y)) ? 1 : 0,
      ),
    },
    {
      test_id: 'GRID-A2-MESA-WD',
      hypothesis: 'Meṣa Saṅkrānti Benefic Weekday (1901–2024)',
      source_basis: 'KP 19–22 · BS 21',
      claimed_direction: 'Wetter JJAS (+%)',
      mask: Int8Array.from(annYears, (y) => {
        const jd = findSolarIngressJD(y, 4, 14, 0) + 5.5 / 24;
        const wd = Math.floor(jd + 1.5) % 7;
        return beneficSet.has(wd) ? 1 : 0;
      }),
    },
    {
      test_id: 'GRID-A3-MAKARA-WD',
      hypothesis: 'Makara Saṅkrānti Benefic Weekday (1901–2024)',
      source_basis: 'BS 21 · KP',
      claimed_direction: 'Wetter JJAS (+%)',
      mask: Int8Array.from(annYears, (y) => {
        const jd = findSolarIngressJD(y, 1, 14, 270) + 5.5 / 24;
        const wd = Math.floor(jd + 1.5) % 7;
        return beneficSet.has(wd) ? 1 : 0;
      }),
    },
    {
      test_id: 'GRID-A4-MARS-SUN',
      hypothesis: 'Mars Ahead of Sun on 31 May (1901–2024)',
      source_basis: 'KP 75–78',
      claimed_direction: 'Drier JJAS (−%)',
      mask: Int8Array.from(annYears, (y) => {
        const jd = toJD(y, 5, 31);
        const sunSid = norm360(sunTropicalLon(jd) - ayanamsaLahiri(jd));
        const marsSid = planetSiderealLonMay31(y, 'mars');
        const ahead = norm360(marsSid - sunSid);
        return ahead > 0 && ahead < 180 ? 1 : 0;
      }),
    },
    {
      test_id: 'GRID-A5-JUPITER-WATER',
      hypothesis: 'Jupiter in Watery Nakṣatras on 31 May (1901–2024)',
      source_basis: 'BS 8 · Bṛhaspati Cāra',
      claimed_direction: 'Wetter JJAS (+%)',
      mask: Int8Array.from(annYears, (y) => {
        const jupSid = planetSiderealLonMay31(y, 'jupiter');
        const naks = Math.floor(jupSid / (360 / 27)) % 27;
        return WATERY_NAKS.has(naks) ? 1 : 0;
      }),
    },
    {
      test_id: 'GRID-A6-SATURN-DRY',
      hypothesis: 'Saturn in Fiery/Dry Nakṣatras on 31 May (1901–2024)',
      source_basis: 'BS 10 · Śani Cāra',
      claimed_direction: 'Drier JJAS (−%)',
      mask: Int8Array.from(annYears, (y) => {
        const satSid = planetSiderealLonMay31(y, 'saturn');
        const naks = Math.floor(satSid / (360 / 27)) % 27;
        return FIERY_DRY_NAKS.has(naks) ? 1 : 0;
      }),
    },
  ];

  for (const spec of annualRuleSpecs) {
    const obs = evalDiff(spec.mask, annAnomArr, 0);
    let ge = 0;
    for (let p = 0; p < 2000; p++) {
      const shift = 1 + Math.floor(rng() * (annYears.length - 1));
      const perm = evalDiff(spec.mask, annAnomArr, shift);
      if (Math.abs(perm.diff) >= Math.abs(obs.diff)) ge += 1;
    }
    const pVal = (ge + 1) / 2001;

    // 5-year block bootstrap
    const blkL = 5;
    const nBlk = Math.ceil(annYears.length / blkL);
    const bDiffs: number[] = [];
    for (let b = 0; b < 1000; b++) {
      let s1 = 0;
      let c1 = 0;
      let s0 = 0;
      let c0 = 0;
      for (let bk = 0; bk < nBlk; bk++) {
        const st = Math.floor(rng() * (annYears.length - blkL));
        for (let k = 0; k < blkL; k++) {
          const m = spec.mask[st + k];
          if (m === 1) {
            s1 += annAnomArr[st + k];
            c1 += 1;
          } else {
            s0 += annAnomArr[st + k];
            c0 += 1;
          }
        }
      }
      bDiffs.push((c1 > 0 ? s1 / c1 : 0) - (c0 > 0 ? s0 / c0 : 0));
    }
    bDiffs.sort((a, b) => a - b);

    astroTestsRaw.push({
      test_id: spec.test_id,
      scale: 'Annual JJAS (1901–2024)',
      target_metric: 'Gridded All-India JJAS Anomaly (%)',
      hypothesis: spec.hypothesis,
      source_basis: spec.source_basis,
      claimed_direction: spec.claimed_direction,
      n_active: obs.c1,
      n_inactive: obs.c0,
      mean_active: Number(obs.m1.toFixed(2)),
      mean_inactive: Number(obs.m0.toFixed(2)),
      diff: Number(obs.diff.toFixed(2)),
      boot_ci_lo: Number(bDiffs[25].toFixed(2)),
      boot_ci_hi: Number(bDiffs[975].toFixed(2)),
      perm_p: Number(pVal.toFixed(4)),
      p_raw: pVal,
    });
  }

  // Apply BH-FDR globally across all 16 gridded tests
  const qVals = benjaminiHochberg(astroTestsRaw.map((r) => r.p_raw));
  const astroTestsOut = astroTestsRaw.map((r, i) => {
    const q = qVals[i];
    const ciIncludesZero =
      Number(r.boot_ci_lo) <= 0 && Number(r.boot_ci_hi) >= 0;
    const verdict =
      q < 0.05 && !ciIncludesZero
        ? 'supported'
        : r.p_raw < 0.05
          ? 'weak (fails FDR)'
          : 'not supported';
    const { p_raw: _drop, ...rest } = r;
    return {
      ...rest,
      bh_fdr_q: Number(q.toFixed(4)),
      verdict,
    };
  });

  // 6. Cross-check correlation with existing IITM Whole-India 1901-2024 archive
  let corrWithWholeIndiaArchive: number | null = null;
  const wholePath = path.join(OUT_DIR, 'whole_india_1901_2024_rainfall.csv');
  if (fs.existsSync(wholePath)) {
    const wholeRows = Papa.parse<Record<string, string>>(
      fs.readFileSync(wholePath, 'utf8'),
      { header: true, skipEmptyLines: true },
    ).data;
    const wholeMap = new Map<number, number>();
    for (const w of wholeRows) {
      const y = Number(w.year);
      const j = Number(w.JJAS);
      if (Number.isFinite(y) && Number.isFinite(j)) wholeMap.set(y, j);
    }
    const xs: number[] = [];
    const ys: number[] = [];
    for (const r of allIndiaAnnual) {
      const wv = wholeMap.get(Number(r.year));
      if (wv !== undefined) {
        xs.push(Number(r.jjas_mm));
        ys.push(wv);
      }
    }
    corrWithWholeIndiaArchive = Number(pearsonR(xs, ys).toFixed(4));
  }

  // 7. Write all outputs to public/assets/aistudio/
  const allIndiaTrend = trendsOut.find((t) => t.region === 'All India');
  const centralTrend = trendsOut.find((t) => t.region === 'Central India');
  const finalAudit = {
    ...auditRaw,
    all_india_jjas_mean_mm: allIndiaTrend?.mean_jjas_mm ?? null,
    all_india_ann_mean_mm: allIndiaTrend?.mean_ann_mm ?? null,
    jjas_days_analyzed: jjasDays.length,
    corr_with_iitm_whole_india_1901_2024: corrWithWholeIndiaArchive,
    peak_all_india_day: maxAllIndiaDay,
    supported_astro_tests: astroTestsOut.filter((t) => t.verdict === 'supported')
      .length,
    total_astro_tests: astroTestsOut.length,
    central_india_heavy_post1950_sen:
      centralTrend?.heavy_post1950_sen_per_decade ?? null,
    central_india_heavy_post1950_p: centralTrend?.heavy_post1950_mk_p ?? null,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_gridded_audit.json'),
    JSON.stringify(finalAudit, null, 2),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_gridded_regional_annual.csv'),
    toCsv(Object.keys(regionalOut[0]), regionalOut),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_gridded_trends.csv'),
    toCsv(Object.keys(trendsOut[0]), trendsOut),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_gridded_solar_naksatras.csv'),
    toCsv(Object.keys(solarNaksOut[0]), solarNaksOut),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'imd_gridded_daily_astro_tests.csv'),
    toCsv(Object.keys(astroTestsOut[0]), astroTestsOut),
  );

  console.log('=== IMD 0.25° Gridded 1901–2024 Analysis Complete ===');
  console.log(JSON.stringify(finalAudit, null, 2));
  console.log('\n--- Regional Trends (1901–2024) ---');
  console.table(
    trendsOut.map((t) => ({
      region: t.region,
      jjas_mm: t.mean_jjas_mm,
      jjas_sen_dec: t.jjas_sen_mm_per_decade,
      jjas_p: t.jjas_mk_p,
      heavy_sen_dec: t.heavy_sen_pct_per_decade,
      heavy_p: t.heavy_mk_p,
      heavy_50_p: t.heavy_post1950_mk_p,
    })),
  );
  console.log('\n--- 16 Gridded Astro Tests (Daily 15,128 JJAS Days + Annual 124 Yrs) ---');
  console.table(
    astroTestsOut.map((t: Record<string, unknown>) => ({
      id: t.test_id,
      diff: t.diff,
      ci: `[${t.boot_ci_lo}, ${t.boot_ci_hi}]`,
      p: t.perm_p,
      q: t.bh_fdr_q,
      verdict: t.verdict,
    })),
  );
}

main();
