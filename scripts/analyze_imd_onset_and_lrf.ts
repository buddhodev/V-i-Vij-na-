/**
 * Official IMD Kerala Monsoon Onset (1870–2026) & All-India Operational LRF (1988–2026)
 * Computational Verification & Jyotiṣa Hypothesis-Testing Pipeline
 *
 * Strictly uses verbatim data supplied by the user:
 *  1. Ananthakrishnan & Soman (1989) Reconstructed Kerala Onset (1870–1900, n = 31 yrs)
 *  2. IMD Official Kerala Monsoon Onset Archive (1901–2026, n = 126 yrs)
 *  3. IMD Operational Kerala Onset Forecasts vs. Actual (2005–2026, n = 22 yrs)
 *  4. IMD Quantitative All-India JJAS LRF Forecasts vs. Actual (1988–2026, n = 39 yrs)
 *
 * Outputs (in public/assets/aistudio/):
 *  - imd_kerala_onset_1870_2026.csv
 *  - imd_lrf_all_india_1988_2026.csv
 *  - imd_lrf_verification_benchmark.csv
 *  - imd_onset_verification_report.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const OUT_DIR = path.resolve('public/assets/aistudio');
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const IAU_PRECESSION_DEG_YR = 50.28796195 / 3600;
const LAHIRI_J2000 = 23.857092;

// ---------------------------------------------------------------------------
// 1. Verbatim User-Supplied Datasets
// ---------------------------------------------------------------------------

/** Pre-1901 Reconstructed Onset Dates (Ananthakrishnan & Soman, 1989). */
const PRE_1901_ONSET: Array<[number, string, string]> = [
  [1870, '3 June', ''],
  [1871, '31 May', ''],
  [1872, '1 June', ''],
  [1873, '23 May', ''],
  [1874, '16 May', ''],
  [1875, '3 June', ''],
  [1876, '8 June', ''],
  [1877, '7 June', ''],
  [1878, '9 June', ''],
  [1879, '17 May', ''],
  [1880, '26 May', ''],
  [1881, '9 June', ''],
  [1882, '31 May', ''],
  [1883, '3 June', ''],
  [1884, '9 June', ''],
  [1885, '4 June', ''],
  [1886, '31 May', ''],
  [1887, '1 June', ''],
  [1888, '28 May', ''],
  [1889, '30 May', ''],
  [1890, '28 May', ''],
  [1891, '2 June', '31 May'],
  [1892, '26 May', '22 May'],
  [1893, '26 May', '23 May'],
  [1894, '4 June', '3 June'],
  [1895, '12 June', '9 June'],
  [1896, '3 June', '3 June'],
  [1897, '6 June', '2 June'],
  [1898, '4 June', '2 June'],
  [1899, '27 May', '24 May'],
  [1900, '10 June', '10 June'],
];

/** Official IMD Kerala Monsoon Onset Dates (1901–2026, n = 126 years). */
const OFFICIAL_ONSET_1901_2026: Array<[number, string]> = [
  [1901, '7 June'], [1902, '6 June'], [1903, '12 June'], [1904, '7 June'],
  [1905, '10 June'], [1906, '13 June'], [1907, '8 June'], [1908, '11 June'],
  [1909, '2 June'], [1910, '2 June'], [1911, '6 June'], [1912, '8 June'],
  [1913, '2 June'], [1914, '4 June'], [1915, '15 June'], [1916, '2 June'],
  [1917, '31 May'], [1918, '11 May'], [1919, '3 June'], [1920, '3 June'],
  [1921, '2 June'], [1922, '31 May'], [1923, '11 June'], [1924, '2 June'],
  [1925, '27 May'], [1926, '6 June'], [1927, '27 May'], [1928, '3 June'],
  [1929, '29 May'], [1930, '8 June'], [1931, '4 June'], [1932, '2 June'],
  [1933, '22 May'], [1934, '8 June'], [1935, '12 June'], [1936, '19 May'],
  [1937, '4 June'], [1938, '26 May'], [1939, '5 June'], [1940, '14 June'],
  [1941, '23 May'], [1942, '10 June'], [1943, '29 May'], [1944, '3 June'],
  [1945, '5 June'], [1946, '29 May'], [1947, '3 June'], [1948, '11 June'],
  [1949, '23 May'], [1950, '27 May'], [1951, '31 May'], [1952, '20 May'],
  [1953, '7 June'], [1954, '31 May'], [1955, '29 May'], [1956, '21 May'],
  [1957, '1 June'], [1958, '14 June'], [1959, '31 May'], [1960, '14 May'],
  [1961, '18 May'], [1962, '17 May'], [1963, '31 May'], [1964, '6 June'],
  [1965, '26 May'], [1966, '1 June'], [1967, '9 June'], [1968, '8 June'],
  [1969, '17 May'], [1970, '26 May'], [1971, '27 May'], [1972, '18 June'],
  [1973, '4 June'], [1974, '26 May'], [1975, '31 May'], [1976, '31 May'],
  [1977, '30 May'], [1978, '28 May'], [1979, '11 June'], [1980, '1 June'],
  [1981, '30 May'], [1982, '30 May'], [1983, '13 June'], [1984, '31 May'],
  [1985, '28 May'], [1986, '4 June'], [1987, '2 June'], [1988, '26 May'],
  [1989, '3 June'], [1990, '19 May'], [1991, '2 June'], [1992, '5 June'],
  [1993, '27 May'], [1994, '28 May'], [1995, '8 June'], [1996, '3 June'],
  [1997, '9 June'], [1998, '2 June'], [1999, '25 May'], [2000, '1 June'],
  [2001, '23 May'], [2002, '29 May'], [2003, '8 June'], [2004, '18 May'],
  [2005, '7 June'], [2006, '26 May'], [2007, '28 May'], [2008, '31 May'],
  [2009, '23 May'], [2010, '31 May'], [2011, '29 May'], [2012, '5 June'],
  [2013, '1 June'], [2014, '6 June'], [2015, '5 June'], [2016, '8 June'],
  [2017, '30 May'], [2018, '29 May'], [2019, '8 June'], [2020, '1 June'],
  [2021, '3 June'], [2022, '29 May'], [2023, '8 June'], [2024, '30 May'],
  [2025, '24 May'], [2026, '4 June'],
];

/** IMD Operational Kerala Onset Forecasts (2005–2026, ±4-day model error margin). */
const IMD_ONSET_FORECASTS: Record<number, string> = {
  2005: '10 June',
  2006: '30 May',
  2007: '24 May',
  2008: '29 May',
  2009: '26 May',
  2010: '30 May',
  2011: '31 May',
  2012: '1 June',
  2013: '3 June',
  2014: '5 June',
  2015: '30 May',
  2016: '7 June',
  2017: '30 May',
  2018: '29 May',
  2019: '6 June',
  2020: '5 June',
  2021: '31 May',
  2022: '27 May',
  2023: '4 June',
  2024: '31 May',
  2025: '27 May',
  2026: '26 May',
};

/** Official IMD Quantitative All-India JJAS LRF Forecasts vs. Actual (1988–2026, % LPA). */
const IMD_LRF_1988_2026: Array<[number, string, number, number]> = [
  [1988, '113% (109–117%)', 113, 119],
  [1989, '102% (98–106%)', 102, 101],
  [1990, '101% (97–105%)', 101, 106],
  [1991, '94% (90–98%)', 94, 92],
  [1992, '92% (88–96%)', 92, 92],
  [1993, '103%', 103, 101],
  [1994, '92%', 92, 110],
  [1995, '97%', 97, 100],
  [1996, '96%', 96, 102],
  [1997, '92%', 92, 102],
  [1998, '99%', 99, 106],
  [1999, '108%', 108, 96],
  [2000, '99%', 99, 92],
  [2001, '98%', 98, 92],
  [2002, '101%', 101, 81],
  [2003, '98% (±4%)', 98, 102],
  [2004, '100% (±4%)', 100, 87],
  [2005, '98% (±4%)', 98, 99],
  [2006, '92% (±4%)', 92, 100],
  [2007, '93% (±4%)', 93, 106],
  [2008, '100% (±4%)', 100, 98],
  [2009, '93% (±4%)', 93, 78],
  [2010, '102% (±4%)', 102, 102],
  [2011, '95% (±4%)', 95, 102],
  [2012, '96% (±4%)', 96, 93],
  [2013, '98% (±4%)', 98, 106],
  [2014, '93% (±4%)', 93, 88],
  [2015, '88% (±4%)', 88, 86],
  [2016, '106% (±4%)', 106, 97],
  [2017, '98% (±4%)', 98, 95],
  [2018, '97% (±4%)', 97, 91],
  [2019, '96% (±4%)', 96, 110],
  [2020, '102% (±4%)', 102, 109],
  [2021, '101% (±4%)', 101, 99],
  [2022, '103% (±4%)', 103, 106],
  [2023, '96% (±4%)', 96, 94.4],
  [2024, '106% (±4%)', 106, 108],
  [2025, '106% (±4%)', 106, 108],
  [2026, '90% (±4%)', 90, 87],
];

// ---------------------------------------------------------------------------
// 2. Calendar & Mathematical Helpers
// ---------------------------------------------------------------------------

function parseMayJuneToDaysFromJune1(dateStr: string): number {
  const m = dateStr.trim().match(/^(\d{1,2})\s+(May|June)$/i);
  if (!m) throw new Error(`Invalid May/June date: ${dateStr}`);
  const day = Number(m[1]);
  const mon = m[2].toLowerCase();
  if (mon === 'may') return day - 32; // May 31 = -1, May 11 = -21
  return day - 1; // June 1 = 0, June 18 = +17
}

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysFromJune1ToCalendarDoy(year: number, dJun1: number): number {
  // June 1 is DOY 152 in non-leap year, 153 in leap year
  return (isLeapYear(year) ? 153 : 152) + dJun1;
}

function norm360(deg: number): number {
  const x = deg % 360;
  return x < 0 ? x + 360 : x;
}

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

function weekdayIST(jdUTC: number): number {
  const istDay = Math.floor(jdUTC + 5.5 / 24 + 0.5);
  return (((istDay + 1) % 7) + 7) % 7; // 0=Sun..6=Sat
}

function ayanamsaLahiri(jd: number): number {
  const yr = 2000 + (jd - 2451545.0) / 365.25;
  const T = (yr - 2000) / 100;
  return LAHIRI_J2000 + IAU_PRECESSION_DEG_YR * (yr - 2000) + (1.1054348 / 3600) * T * T;
}

function sunTropicalLon(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const Mrad = M * DEG2RAD;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mrad) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);
  const omega = 125.04 - 1934.136 * T;
  return norm360(L0 + C - 0.00569 - 0.00478 * Math.sin(omega * DEG2RAD));
}

function moonTropicalLon(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
  const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T) * DEG2RAD;
  const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T) * DEG2RAD;
  const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T) * DEG2RAD;
  const F = norm360(93.272095 + 483202.0175233 * T - 0.0036539 * T * T) * DEG2RAD;
  const corr =
    6.288774 * Math.sin(Mp) +
    1.274027 * Math.sin(2 * D - Mp) +
    0.658314 * Math.sin(2 * D) +
    0.213618 * Math.sin(2 * Mp) -
    0.185116 * Math.sin(M) -
    0.114332 * Math.sin(2 * F) +
    0.058793 * Math.sin(2 * D - 2 * Mp) +
    0.057066 * Math.sin(2 * D - M - Mp) +
    0.053322 * Math.sin(2 * D + Mp) +
    0.045758 * Math.sin(2 * D - M) -
    0.040923 * Math.sin(M - Mp) -
    0.03472 * Math.sin(D) -
    0.030383 * Math.sin(M + Mp);
  return norm360(Lp + corr);
}

/** Keplerian heliocentric -> geocentric ecliptic longitude (Standish JPL J2000 elements). */
interface PlanetElems {
  a: number; e: number; I: number; L: number; wbar: number; Omega: number;
  da: number; de: number; dI: number; dL: number; dwbar: number; dOmega: number;
}

const PLANET_ELEMS: Record<'Earth' | 'Mercury' | 'Venus' | 'Mars' | 'Jupiter' | 'Saturn', PlanetElems> = {
  Earth: { a: 1.00000261, e: 0.01671123, I: -0.00001531, L: 100.46457166, wbar: 102.93768193, Omega: 0.0, da: 0.00000562, de: -0.00004392, dI: -0.01294668, dL: 35999.37244981, dwbar: 0.32327364, dOmega: 0.0 },
  Mercury: { a: 0.38709927, e: 0.20563593, I: 7.00497902, L: 252.2503235, wbar: 77.45779628, Omega: 48.33076593, da: 0.00000037, de: 0.00001906, dI: -0.00594749, dL: 149472.67411175, dwbar: 0.16047689, dOmega: -0.12534081 },
  Venus: { a: 0.72333566, e: 0.00677672, I: 3.39467605, L: 181.9790995, wbar: 131.60246718, Omega: 76.67984255, da: 0.0000039, de: -0.00004107, dI: -0.0007889, dL: 58517.81538729, dwbar: 0.00268329, dOmega: -0.27769418 },
  Mars: { a: 1.52371034, e: 0.0933941, I: 1.84969142, L: -4.55343205, wbar: -23.94362959, Omega: 49.55953891, da: 0.00001847, de: 0.00007882, dI: -0.00813131, dL: 19140.30268499, dwbar: 0.44441088, dOmega: -0.29257343 },
  Jupiter: { a: 5.202887, e: 0.04838624, I: 1.30439695, L: 34.39644051, wbar: 14.72847983, Omega: 100.47390909, da: -0.00011607, de: -0.00013253, dI: -0.00183714, dL: 3034.74612775, dwbar: 0.21252668, dOmega: 0.20469106 },
  Saturn: { a: 9.53667594, e: 0.05386179, I: 2.48599187, L: 49.95424423, wbar: 92.59887831, Omega: 113.66242448, da: -0.0012506, de: -0.00050991, dI: 0.00193609, dL: 1222.49362201, dwbar: -0.41897216, dOmega: -0.28867794 },
};

function helioXYZ(planet: keyof typeof PLANET_ELEMS, jd: number): [number, number, number] {
  const T = (jd - 2451545.0) / 36525.0;
  const p = PLANET_ELEMS[planet];
  const a = p.a + p.da * T;
  const e = p.e + p.de * T;
  const I = (p.I + p.dI * T) * DEG2RAD;
  const L = p.L + p.dL * T;
  const wbar = p.wbar + p.dwbar * T;
  const Om = (p.Omega + p.dOmega * T) * DEG2RAD;
  const w = (wbar - (p.Omega + p.dOmega * T)) * DEG2RAD;
  const M = norm360(L - wbar) * DEG2RAD;
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 6; i++) {
    E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  }
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cosO = Math.cos(Om), sinO = Math.sin(Om);
  const cosw = Math.cos(w), sinw = Math.sin(w);
  const cosI = Math.cos(I), sinI = Math.sin(I);
  const x = (cosO * cosw - sinO * sinw * cosI) * xp + (-cosO * sinw - sinO * cosw * cosI) * yp;
  const y = (sinO * cosw + cosO * sinw * cosI) * xp + (-sinO * sinw + cosO * cosw * cosI) * yp;
  const z = sinw * sinI * xp + cosw * sinI * yp;
  return [x, y, z];
}

function planetSiderealLon(planet: Exclude<keyof typeof PLANET_ELEMS, 'Earth'>, jd: number): number {
  const [xe, ye] = helioXYZ('Earth', jd);
  const [xp, yp] = helioXYZ(planet, jd);
  const lonJ2000 = norm360(Math.atan2(yp - ye, xp - xe) * RAD2DEG);
  const T = (jd - 2451545.0) / 36525.0;
  const prec = IAU_PRECESSION_DEG_YR * 100 * T;
  const trop = norm360(lonJ2000 + prec);
  return norm360(trop - ayanamsaLahiri(jd));
}

/** Find exact JD when sidereal Sun crosses targetSidDeg near (year, month, day). */
function findSolarIngressJD(year: number, approxMonth: number, approxDay: number, targetSidDeg: number): number {
  let jd = toJD(year, approxMonth, approxDay);
  for (let iter = 0; iter < 12; iter++) {
    const sid = norm360(sunTropicalLon(jd) - ayanamsaLahiri(jd));
    let diff = targetSidDeg - sid;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    if (Math.abs(diff) < 1e-5) break;
    jd += diff / 0.9856;
  }
  return jd;
}

/** Find JD of first Full Moon (Pūrṇimā, Moon-Sun = 180°) after May 1 of given year. */
function findMayJuneFullMoonDaysFromJune1(year: number): number {
  let jd = toJD(year, 5, 1);
  // Step forward by 1 day until elongation crosses 180°
  for (let step = 0; step < 35; step++) {
    const e0 = norm360(moonTropicalLon(jd) - sunTropicalLon(jd));
    const e1 = norm360(moonTropicalLon(jd + 1) - sunTropicalLon(jd + 1));
    if (e0 <= 180 && e1 >= 180 && e1 - e0 < 30) {
      // Refine with bisection
      let lo = jd, hi = jd + 1;
      for (let b = 0; b < 14; b++) {
        const mid = 0.5 * (lo + hi);
        const em = norm360(moonTropicalLon(mid) - sunTropicalLon(mid));
        if (em < 180) lo = mid;
        else hi = mid;
      }
      const june1Jd = toJD(year, 6, 1);
      return 0.5 * (lo + hi) - june1Jd;
    }
    jd += 1;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// 3. Statistical Metrics (Formulas B, C, D, E, F & Part A 3×3 Confusion Matrix)
// ---------------------------------------------------------------------------

function mean(a: number[]): number {
  return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
}

function pearsonR(x: number[], y: number[]): number {
  const n = x.length;
  if (n < 3) return 0;
  const mx = mean(x), my = mean(y);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (x[i] - mx) * (y[i] - my);
    dx += (x[i] - mx) ** 2;
    dy += (y[i] - my) ** 2;
  }
  return dx > 1e-12 && dy > 1e-12 ? num / Math.sqrt(dx * dy) : 0;
}

function rankArray(vals: number[]): number[] {
  const idx = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(vals.length);
  let k = 0;
  while (k < idx.length) {
    let j = k;
    while (j + 1 < idx.length && idx[j + 1].v === idx[k].v) j++;
    const avgRank = 0.5 * (k + j) + 1;
    for (let t = k; t <= j; t++) ranks[idx[t].i] = avgRank;
    k = j + 1;
  }
  return ranks;
}

function spearmanRho(x: number[], y: number[]): number {
  return pearsonR(rankArray(x), rankArray(y));
}

function binaryStats(pred: number[], obs: number[]) {
  let a = 0, b = 0, c = 0, d = 0;
  for (let i = 0; i < pred.length; i++) {
    if (pred[i] === 1 && obs[i] === 1) a++;
    else if (pred[i] === 1 && obs[i] === 0) b++;
    else if (pred[i] === 0 && obs[i] === 1) c++;
    else d++;
  }
  const n = a + b + c + d;
  const H = a + c > 0 ? a / (a + c) : 0;
  const FAR = a + b > 0 ? b / (a + b) : 0;
  const F = b + d > 0 ? b / (b + d) : 0;
  const acc = n > 0 ? (a + d) / n : 0;
  const hssDen = (a + c) * (c + d) + (a + b) * (b + d);
  const hss = hssDen !== 0 ? (2 * (a * d - b * c)) / hssDen : 0;
  const pss = H - F;
  const ar = n > 0 ? ((a + b) * (a + c)) / n : 0;
  const etsDen = a + b + c - ar;
  const ets = etsDen !== 0 ? (a - ar) / etsDen : 0;
  return { n, a, b, c, d, H, FAR, F, acc, hss, pss, ets };
}

function blockBootstrapHssCI(pred: number[], obs: number[], B = 10000, seed = 42) {
  const rng = makeRng(seed);
  const n = obs.length;
  const L = Math.max(2, Math.round(n ** (1 / 3)));
  const vals = new Float64Array(B);
  const pSub = new Array<number>(n);
  const oSub = new Array<number>(n);
  for (let b = 0; b < B; b++) {
    let k = 0;
    while (k < n) {
      const st = Math.floor(rng() * n);
      for (let j = 0; j < L && k < n; j++, k++) {
        const idx = (st + j) % n;
        pSub[k] = pred[idx];
        oSub[k] = obs[idx];
      }
    }
    vals[b] = binaryStats(pSub, oSub).hss;
  }
  vals.sort();
  return {
    L,
    lo: vals[Math.floor(0.025 * B)],
    hi: vals[Math.floor(0.975 * B)],
  };
}

function permPHss(pred: number[], obs: number[], obsHss: number, B = 10000, seed = 101): number {
  const rng = makeRng(seed);
  const shuf = obs.slice();
  let ge = 0;
  for (let b = 0; b < B; b++) {
    for (let i = shuf.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuf[i];
      shuf[i] = shuf[j];
      shuf[j] = tmp;
    }
    if (binaryStats(pred, shuf).hss >= obsHss - 1e-12) ge++;
  }
  return (1 + ge) / (1 + B);
}

function bhFdr(pVals: number[]): number[] {
  const m = pVals.length;
  const order = pVals.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m);
  let minQ = 1;
  for (let k = m - 1; k >= 0; k--) {
    const raw = (order[k].p * m) / (k + 1);
    minQ = Math.min(minQ, raw, 1);
    q[order[k].i] = minQ;
  }
  return q;
}

/** 3-Class Confusion Matrix & Part A + Formula E Metrics (0=Below, 1=Near, 2=Above). */
function evalThreeClass(actualCls: number[], predCls: number[]) {
  const cm = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const n = actualCls.length;
  for (let i = 0; i < n; i++) cm[actualCls[i]][predCls[i]]++;
  const diag = cm[0][0] + cm[1][1] + cm[2][2];
  const acc = n > 0 ? diag / n : 0;

  const prec = [0, 0, 0];
  const rec = [0, 0, 0];
  const f1 = [0, 0, 0];
  let presentClasses = 0;
  let recSumPresent = 0;
  for (let k = 0; k < 3; k++) {
    const tp = cm[k][k];
    const rowSum = cm[k][0] + cm[k][1] + cm[k][2];
    const colSum = cm[0][k] + cm[1][k] + cm[2][k];
    prec[k] = colSum > 0 ? tp / colSum : 0;
    rec[k] = rowSum > 0 ? tp / rowSum : 0;
    f1[k] = prec[k] + rec[k] > 0 ? (2 * prec[k] * rec[k]) / (prec[k] + rec[k]) : 0;
    if (rowSum > 0) {
      presentClasses++;
      recSumPresent += rec[k];
    }
  }
  const balancedAcc = presentClasses > 0 ? recSumPresent / presentClasses : 0;
  const macroPrec = (prec[0] + prec[1] + prec[2]) / 3;
  const macroRec = (rec[0] + rec[1] + rec[2]) / 3;
  const macroF1 = (f1[0] + f1[1] + f1[2]) / 3;

  // Formula E Generalised 3-class HSS
  let expChance = 0;
  for (let k = 0; k < 3; k++) {
    const rM = (cm[k][0] + cm[k][1] + cm[k][2]) / n;
    const cM = (cm[0][k] + cm[1][k] + cm[2][k]) / n;
    expChance += rM * cM;
  }
  const genHss = Math.abs(1 - expChance) > 1e-12 ? (acc - expChance) / (1 - expChance) : 0;

  // Drought binary (class 0 = Below normal)
  const dBin = binaryStats(
    predCls.map((c) => (c === 0 ? 1 : 0)),
    actualCls.map((c) => (c === 0 ? 1 : 0)),
  );

  return {
    cm,
    acc,
    balancedAcc,
    macroPrec,
    macroRec,
    macroF1,
    prec,
    rec,
    f1,
    genHss,
    droughtH: dBin.H,
    droughtFar: dBin.FAR,
    droughtHss: dBin.hss,
    droughtPss: dBin.pss,
  };
}

// ---------------------------------------------------------------------------
// 4. Build & Verify Datasets
// ---------------------------------------------------------------------------

// Sanity-check complete contiguous year spans
if (PRE_1901_ONSET.length !== 31) throw new Error('Expected 31 pre-1901 onset years');
if (OFFICIAL_ONSET_1901_2026.length !== 126) throw new Error('Expected 126 official onset years');
for (let i = 0; i < OFFICIAL_ONSET_1901_2026.length; i++) {
  if (OFFICIAL_ONSET_1901_2026[i][0] !== 1901 + i) {
    throw new Error(`Gap in official onset year at ${1901 + i}`);
  }
}
if (IMD_LRF_1988_2026.length !== 39) throw new Error('Expected 39 IMD LRF years');

// A. Build imd_kerala_onset_1870_2026.csv
const onsetRows: Array<{
  year: number;
  provenance: string;
  actual_date: string;
  south_kerala_date: string;
  days_from_june1: number;
  doy_standard: number;
  doy_calendar: number;
  onset_category: string;
  imd_forecast_date: string;
  imd_forecast_days_from_june1: string;
  imd_error_days: string;
  imd_abs_error_days: string;
  imd_within_4d: string;
}> = [];

for (const [yr, nkDate, skDate] of PRE_1901_ONSET) {
  const d = parseMayJuneToDaysFromJune1(nkDate);
  const cat = d <= -4 ? 'Early (≤ 28 May)' : d >= 4 ? 'Late (≥ 5 June)' : 'Normal (29 May–4 June)';
  onsetRows.push({
    year: yr,
    provenance: 'Reconstructed · North Kerala (Ananthakrishnan & Soman, 1989)',
    actual_date: nkDate,
    south_kerala_date: skDate || '—',
    days_from_june1: d,
    doy_standard: 152 + d,
    doy_calendar: daysFromJune1ToCalendarDoy(yr, d),
    onset_category: cat,
    imd_forecast_date: '—',
    imd_forecast_days_from_june1: '',
    imd_error_days: '',
    imd_abs_error_days: '',
    imd_within_4d: '—',
  });
}

for (const [yr, actualDate] of OFFICIAL_ONSET_1901_2026) {
  const d = parseMayJuneToDaysFromJune1(actualDate);
  const cat = d <= -4 ? 'Early (≤ 28 May)' : d >= 4 ? 'Late (≥ 5 June)' : 'Normal (29 May–4 June)';
  const fcDate = IMD_ONSET_FORECASTS[yr] ?? '';
  let fcD = '';
  let err = '';
  let absErr = '';
  let within4 = '—';
  if (fcDate) {
    const fd = parseMayJuneToDaysFromJune1(fcDate);
    const e = fd - d; // negative = forecast early, positive = forecast late
    fcD = String(fd);
    err = String(e);
    absErr = String(Math.abs(e));
    within4 = Math.abs(e) <= 4 ? 'Correct (Within ±4d)' : 'Missed (> ±4d)';
  }
  onsetRows.push({
    year: yr,
    provenance: 'IMD Official Kerala Onset Archive',
    actual_date: actualDate,
    south_kerala_date: '—',
    days_from_june1: d,
    doy_standard: 152 + d,
    doy_calendar: daysFromJune1ToCalendarDoy(yr, d),
    onset_category: cat,
    imd_forecast_date: fcDate || '—',
    imd_forecast_days_from_june1: fcD,
    imd_error_days: err,
    imd_abs_error_days: absErr,
    imd_within_4d: within4,
  });
}

fs.writeFileSync(
  path.join(OUT_DIR, 'imd_kerala_onset_1870_2026.csv'),
  Papa.unparse(onsetRows) + '\n',
  'utf-8',
);

// B. Build imd_lrf_all_india_1988_2026.csv
function lrfEra(yr: number): string {
  if (yr <= 2002) return '1988–2002 (16-Param Power Reg.)';
  if (yr <= 2020) return '2003–2020 (8/10-Param & SEFS)';
  return '2021–2026 (Hybrid Dynamical MME)';
}

function cls10(pct: number): { code: number; label: string } {
  if (pct < 90) return { code: 0, label: 'Below normal (<90%)' };
  if (pct > 110) return { code: 2, label: 'Above normal (>110%)' };
  return { code: 1, label: 'Near normal (90–110%)' };
}

function clsImd4(pct: number): { code: number; label: string } {
  if (pct < 96) return { code: 0, label: 'Below normal (<96%)' };
  if (pct > 104) return { code: 2, label: 'Above normal (>104%)' };
  return { code: 1, label: 'Normal (96–104%)' };
}

const lrfAnnualRows = IMD_LRF_1988_2026.map(([year, fcLabel, fcPct, actPct]) => {
  const err = Number((fcPct - actPct).toFixed(2));
  const absErr = Number(Math.abs(err).toFixed(2));
  return {
    year,
    era: lrfEra(year),
    forecast_label: fcLabel,
    forecast_pct_lpa: fcPct,
    actual_pct_lpa: actPct,
    error_pct_lpa: err,
    abs_error_pct_lpa: absErr,
    forecast_class_pm10: cls10(fcPct).label,
    actual_class_pm10: cls10(actPct).label,
    forecast_class_imd4: clsImd4(fcPct).label,
    actual_class_imd4: clsImd4(actPct).label,
  };
});

fs.writeFileSync(
  path.join(OUT_DIR, 'imd_lrf_all_india_1988_2026.csv'),
  Papa.unparse(lrfAnnualRows) + '\n',
  'utf-8',
);

// C. Build imd_lrf_verification_benchmark.csv (Full Era, Sub-Eras, 1996–2016 Holdout Overlap, ±10% & ±4% schemes)
interface LrfSubset {
  id: string;
  label: string;
  span: string;
  rows: typeof lrfAnnualRows;
}

const lrfSubsets: LrfSubset[] = [
  { id: 'ALL_1988_2026', label: 'Official IMD LRF (All Quantitative Years)', span: '1988–2026', rows: lrfAnnualRows },
  { id: 'ERA_1988_2002', label: 'IMD 16-Param Power Regression Era', span: '1988–2002', rows: lrfAnnualRows.filter((r) => r.year <= 2002) },
  { id: 'ERA_2003_2020', label: 'IMD 8/10-Param & SEFS Era', span: '2003–2020', rows: lrfAnnualRows.filter((r) => r.year >= 2003 && r.year <= 2020) },
  { id: 'ERA_2021_2026', label: 'IMD Hybrid Dynamical MME Era', span: '2021–2026', rows: lrfAnnualRows.filter((r) => r.year >= 2021) },
  { id: 'HOLDOUT_1996_2016', label: 'Official IMD LRF (App Holdout Overlap)', span: '1996–2016', rows: lrfAnnualRows.filter((r) => r.year >= 1996 && r.year <= 2016) },
];

const lrfBenchmarkRows: Array<Record<string, string | number>> = [];

for (const scheme of ['IMD Official (±4% · <96 / 96–104 / >104)', 'App Standard (±10% · <90 / 90–110 / >110)'] as const) {
  const useImd4 = scheme.startsWith('IMD');
  for (const sub of lrfSubsets) {
    const fc = sub.rows.map((r) => r.forecast_pct_lpa);
    const act = sub.rows.map((r) => r.actual_pct_lpa);
    const n = sub.rows.length;
    const mae = mean(sub.rows.map((r) => r.abs_error_pct_lpa));
    const mse = mean(sub.rows.map((r) => r.error_pct_lpa ** 2));
    const rmse = Math.sqrt(mse);
    const bias = mean(sub.rows.map((r) => r.error_pct_lpa));
    const mseClim = mean(act.map((a) => (100 - a) ** 2));
    const msess = mseClim > 1e-12 ? 1 - mse / mseClim : 0;
    const r = pearsonR(fc, act);
    const rho = spearmanRho(fc, act);
    const within4Pct = (sub.rows.filter((r) => r.abs_error_pct_lpa <= 4).length / n) * 100;

    const actCls = act.map((a) => (useImd4 ? clsImd4(a).code : cls10(a).code));
    const predCls = fc.map((f) => (useImd4 ? clsImd4(f).code : cls10(f).code));
    const ev = evalThreeClass(actCls, predCls);

    lrfBenchmarkRows.push({
      subset_id: sub.id,
      model_label: sub.label,
      span: sub.span,
      class_scheme: scheme,
      n_years: n,
      mae_pct_lpa: Number(mae.toFixed(2)),
      rmse_pct_lpa: Number(rmse.toFixed(2)),
      bias_pct_lpa: Number(bias.toFixed(2)),
      msess_vs_lpa100: Number(msess.toFixed(3)),
      pearson_r: Number(r.toFixed(3)),
      spearman_rho: Number(rho.toFixed(3)),
      within_4pct_rate: Number(within4Pct.toFixed(1)),
      accuracy: Number(ev.acc.toFixed(4)),
      balanced_accuracy: Number(ev.balancedAcc.toFixed(4)),
      macro_precision: Number(ev.macroPrec.toFixed(4)),
      macro_recall: Number(ev.macroRec.toFixed(4)),
      macro_f1: Number(ev.macroF1.toFixed(4)),
      generalised_hss: Number(ev.genHss.toFixed(4)),
      drought_hit_rate: Number(ev.droughtH.toFixed(3)),
      drought_far: Number(ev.droughtFar.toFixed(3)),
      drought_hss: Number(ev.droughtHss.toFixed(3)),
      cm_b_b: ev.cm[0][0],
      cm_b_n: ev.cm[0][1],
      cm_b_a: ev.cm[0][2],
      cm_n_b: ev.cm[1][0],
      cm_n_n: ev.cm[1][1],
      cm_n_a: ev.cm[1][2],
      cm_a_b: ev.cm[2][0],
      cm_a_n: ev.cm[2][1],
      cm_a_a: ev.cm[2][2],
    });
  }
}

fs.writeFileSync(
  path.join(OUT_DIR, 'imd_lrf_verification_benchmark.csv'),
  Papa.unparse(lrfBenchmarkRows) + '\n',
  'utf-8',
);

// D. Build imd_onset_verification_report.csv (Formula D onset_error_days + Binary Early-Onset HSS/PSS/ETS + BH-FDR)
const officialOnly = onsetRows.filter((r) => r.year >= 1901);
const calOnset = officialOnly.filter((r) => r.year <= 1975); // n = 75
const hoOnset = officialOnly.filter((r) => r.year >= 1976); // n = 51
const imdOpOnset = officialOnly.filter((r) => r.year >= 2005); // n = 22

const calMeanDays = mean(calOnset.map((r) => r.days_from_june1));
const hoActualDays = hoOnset.map((r) => r.days_from_june1);
const hoMseClim = mean(hoActualDays.map((d) => (d - calMeanDays) ** 2));

// Precompute strictly pre-onset (<= 15 May) astronomical signals for every year 1870–2026
interface AstroYearSig {
  year: number;
  mesaBenefic: number; // KP-01 / BS-21: Meṣa Saṃkrānti on Mon/Wed/Thu/Fri (early/favorable)
  marsNorth: number; // BS-19 / NM-04: Mars in Northern rāśis (Meṣa–Kanyā) on 15 May
  jupBenefic: number; // BS-06 / KP-14: Jupiter in benefic/watery rāśis on 15 May
  saturnEast: number; // MH-01: Saturn in Eastern/Southern rāśis (Meṣa–Kanyā) on 15 May
  venusEveStar: number; // BS-09: Venus eastern elongation > 15° (evening star) on 15 May
  mercVenusConj: number; // BS-07: |Mercury - Venus| < 15° on 15 May
  rohiniSunMoonAngle: number; // BS-24: Sun-Moon cos elongation at Rohiṇī ingress (~25 May)
  jyesthaFullMoonOffset: number; // Calendar phase: May/June Full Moon offset from June 1
}

const astroByYear = new Map<number, AstroYearSig>();
for (const r of onsetRows) {
  const y = r.year;
  const jdMay15 = toJD(y, 5, 15.5);
  const jdMesa = findSolarIngressJD(y, 4, 14, 0);
  const mesaWd = weekdayIST(jdMesa); // 0=Sun,1=Mon,2=Tue,3=Wed,4=Thu,5=Fri,6=Sat
  const mesaBenefic = [1, 3, 4, 5].includes(mesaWd) ? 1 : 0;

  const marsLon = planetSiderealLon('Mars', jdMay15);
  const jupLon = planetSiderealLon('Jupiter', jdMay15);
  const satLon = planetSiderealLon('Saturn', jdMay15);
  const venLon = planetSiderealLon('Venus', jdMay15);
  const merLon = planetSiderealLon('Mercury', jdMay15);
  const sunLon = norm360(sunTropicalLon(jdMay15) - ayanamsaLahiri(jdMay15));

  const marsRasi = Math.floor(marsLon / 30);
  const jupRasi = Math.floor(jupLon / 30);
  const satRasi = Math.floor(satLon / 30);
  const venDiff = norm360(venLon - sunLon);
  const mvSep = Math.min(Math.abs(merLon - venLon), 360 - Math.abs(merLon - venLon));

  const jdRohini = findSolarIngressJD(y, 5, 25, 40); // Rohiṇī starts at 40° sidereal
  const moonRoh = norm360(moonTropicalLon(jdRohini) - ayanamsaLahiri(jdRohini));
  const sunRoh = norm360(sunTropicalLon(jdRohini) - ayanamsaLahiri(jdRohini));
  const rohCos = Math.cos((moonRoh - sunRoh) * DEG2RAD);

  astroByYear.set(y, {
    year: y,
    mesaBenefic,
    marsNorth: marsRasi < 6 ? 1 : 0,
    jupBenefic: [1, 3, 4, 8, 11].includes(jupRasi) ? 1 : 0,
    saturnEast: satRasi < 6 ? 1 : 0,
    venusEveStar: venDiff > 15 && venDiff < 180 ? 1 : 0,
    mercVenusConj: mvSep <= 15 ? 1 : 0,
    rohiniSunMoonAngle: rohCos,
    jyesthaFullMoonOffset: findMayJuneFullMoonDaysFromJune1(y),
  });
}

interface OnsetTestSpec {
  rule_id: string;
  model_name: string;
  category: 'Official Benchmark' | 'Baseline' | 'Classical Astronomical Rule';
  source_basis: string;
  eval_span: string;
  evalRows: typeof onsetRows;
  predictDays: (yr: number) => number;
  predictEarlyBinary: (yr: number) => number; // 1 = predicts Early (< June 1, i.e. days_from_june1 < 0)
  isAstroRule: boolean;
}

// Helper: fit simple calibration-only linear map (a + b*x) on 1901–1975 to predict onset days without leakage
function fitCalLinear(extract: (s: AstroYearSig) => number) {
  const xs = calOnset.map((r) => extract(astroByYear.get(r.year)!));
  const ys = calOnset.map((r) => r.days_from_june1);
  const mx = mean(xs), my = mean(ys);
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const b = den > 1e-12 ? num / den : 0;
  const a = my - b * mx;
  return (yr: number) => a + b * extract(astroByYear.get(yr)!);
}

const onsetSpecs: OnsetTestSpec[] = [
  {
    rule_id: 'IMD-OP-ONSET',
    model_name: 'IMD Official Operational 6-Predictor Onset Model',
    category: 'Official Benchmark',
    source_basis: 'IMD Operational Archive (2005–2026, ±4d margin)',
    eval_span: '2005–2026 (n=22)',
    evalRows: imdOpOnset,
    predictDays: (yr) => Number(onsetRows.find((r) => r.year === yr)!.imd_forecast_days_from_june1),
    predictEarlyBinary: (yr) => (Number(onsetRows.find((r) => r.year === yr)!.imd_forecast_days_from_june1) < 0 ? 1 : 0),
    isAstroRule: false,
  },
  {
    rule_id: 'CLIM-JUNE1',
    model_name: 'Climatology Baseline (1 June / Cal Mean)',
    category: 'Baseline',
    source_basis: '1901–1975 Calibration Mean (≈ 1 June)',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: () => calMeanDays,
    predictEarlyBinary: () => 0,
    isAstroRule: false,
  },
  {
    rule_id: 'KP-01 / BS-21',
    model_name: 'Meṣa Saṃkrānti Benefic Weekday King',
    category: 'Classical Astronomical Rule',
    source_basis: 'Kṛṣi Parāśara / Bṛhat Saṃhitā (Mid-April ingress)',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: fitCalLinear((s) => s.mesaBenefic),
    predictEarlyBinary: (yr) => astroByYear.get(yr)!.mesaBenefic,
    isAstroRule: true,
  },
  {
    rule_id: 'BS-19 / NM-04',
    model_name: 'Mars in Northern Rāśis (Meṣa–Kanyā, 15 May)',
    category: 'Classical Astronomical Rule',
    source_basis: 'Bṛhat Saṃhitā / Nāradīya Mayūracitra',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: fitCalLinear((s) => s.marsNorth),
    predictEarlyBinary: (yr) => astroByYear.get(yr)!.marsNorth,
    isAstroRule: true,
  },
  {
    rule_id: 'BS-06 / KP-14',
    model_name: 'Jupiter in Benefic/Watery Rāśis (15 May)',
    category: 'Classical Astronomical Rule',
    source_basis: 'Bṛhat Saṃhitā / Kṛṣi Parāśara',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: fitCalLinear((s) => s.jupBenefic),
    predictEarlyBinary: (yr) => astroByYear.get(yr)!.jupBenefic,
    isAstroRule: true,
  },
  {
    rule_id: 'MH-01',
    model_name: 'Saturn in Eastern/Padminī Rāśis (15 May)',
    category: 'Classical Astronomical Rule',
    source_basis: 'Meghamahodaya / Narapati Jayacaryā',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: fitCalLinear((s) => s.saturnEast),
    predictEarlyBinary: (yr) => (astroByYear.get(yr)!.saturnEast === 0 ? 1 : 0),
    isAstroRule: true,
  },
  {
    rule_id: 'BS-09',
    model_name: 'Venus Evening Star Elongation (15 May)',
    category: 'Classical Astronomical Rule',
    source_basis: 'Bṛhat Saṃhitā Śukracāra (Ch. 9)',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: fitCalLinear((s) => s.venusEveStar),
    predictEarlyBinary: (yr) => astroByYear.get(yr)!.venusEveStar,
    isAstroRule: true,
  },
  {
    rule_id: 'BS-07',
    model_name: 'Mercury–Venus Pre-Monsoon Proximity (≤15°, 15 May)',
    category: 'Classical Astronomical Rule',
    source_basis: 'Bṛhat Saṃhitā Budhacāra (Ch. 7)',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: fitCalLinear((s) => s.mercVenusConj),
    predictEarlyBinary: (yr) => astroByYear.get(yr)!.mercVenusConj,
    isAstroRule: true,
  },
  {
    rule_id: 'BS-24 (ROHINI)',
    model_name: 'Sun–Moon Phase Alignment at Rohiṇī Ingress (~25 May)',
    category: 'Classical Astronomical Rule',
    source_basis: 'Bṛhat Saṃhitā Rohiṇī-Yoga (Ch. 24)',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: fitCalLinear((s) => s.rohiniSunMoonAngle),
    predictEarlyBinary: (yr) => (astroByYear.get(yr)!.rohiniSunMoonAngle > 0 ? 1 : 0),
    isAstroRule: true,
  },
  {
    rule_id: 'LUNAR-PURNIMA',
    model_name: 'May/June Pūrṇimā (Full Moon) Date vs. Onset Date',
    category: 'Classical Astronomical Rule',
    source_basis: 'Classical Luni-Solar Parvan Calendar Rule (Jyeṣṭha)',
    eval_span: '1976–2026 Held-Out (n=51)',
    evalRows: hoOnset,
    predictDays: fitCalLinear((s) => s.jyesthaFullMoonOffset),
    predictEarlyBinary: (yr) => (astroByYear.get(yr)!.jyesthaFullMoonOffset < 0 ? 1 : 0),
    isAstroRule: true,
  },
];

const onsetReportDraft = onsetSpecs.map((spec, idx) => {
  const actD = spec.evalRows.map((r) => r.days_from_june1);
  const predD = spec.evalRows.map((r) => spec.predictDays(r.year));
  const errs = predD.map((p, i) => p - actD[i]);
  const mae = mean(errs.map((e) => Math.abs(e)));
  const mse = mean(errs.map((e) => e * e));
  const rmse = Math.sqrt(mse);
  const bias = mean(errs);
  const within4 = (errs.filter((e) => Math.abs(e) <= 4).length / errs.length) * 100;

  const climRef = spec.rule_id === 'IMD-OP-ONSET' ? 0 : calMeanDays;
  const mseClim = mean(actD.map((d) => (d - climRef) ** 2));
  const msess = mseClim > 1e-12 ? 1 - mse / mseClim : 0;
  const r = pearsonR(predD, actD);
  const rho = spearmanRho(predD, actD);

  const obsEarly = actD.map((d) => (d < 0 ? 1 : 0));
  const predEarly = spec.evalRows.map((r) => spec.predictEarlyBinary(r.year));
  const bin = binaryStats(predEarly, obsEarly);
  const ci = blockBootstrapHssCI(predEarly, obsEarly, 10000, 700 + idx);
  const permP = spec.category === 'Baseline' ? 1.0 : permPHss(predEarly, obsEarly, bin.hss, 10000, 900 + idx);

  // Also check full 126-yr (1901–2026) and 157-yr (1870–2026) continuous Pearson r for astronomical rules
  let full126R = r;
  let full157R = r;
  if (spec.isAstroRule) {
    full126R = pearsonR(
      officialOnly.map((row) => spec.predictDays(row.year)),
      officialOnly.map((row) => row.days_from_june1),
    );
    full157R = pearsonR(
      onsetRows.map((row) => spec.predictDays(row.year)),
      onsetRows.map((row) => row.days_from_june1),
    );
  }

  return {
    rule_id: spec.rule_id,
    model_name: spec.model_name,
    category: spec.category,
    source_basis: spec.source_basis,
    eval_span: spec.eval_span,
    n_years: spec.evalRows.length,
    mae_days: Number(mae.toFixed(2)),
    rmse_days: Number(rmse.toFixed(2)),
    bias_days: Number(bias.toFixed(2)),
    within_4d_pct: Number(within4.toFixed(1)),
    msess: Number(msess.toFixed(3)),
    pearson_r: Number(r.toFixed(3)),
    spearman_rho: Number(rho.toFixed(3)),
    full_1901_2026_r: Number(full126R.toFixed(3)),
    full_1870_2026_r: Number(full157R.toFixed(3)),
    early_hss: Number(bin.hss.toFixed(3)),
    early_pss: Number(bin.pss.toFixed(3)),
    early_ets: Number(bin.ets.toFixed(3)),
    early_acc: Number(bin.acc.toFixed(3)),
    boot_hss_ci_lo: Number(ci.lo.toFixed(3)),
    boot_hss_ci_hi: Number(ci.hi.toFixed(3)),
    perm_p: Number(permP.toFixed(4)),
    isAstroRule: spec.isAstroRule,
  };
});

// Apply BH-FDR across the 8 classical astronomical onset rules
const astroIndices = onsetReportDraft
  .map((r, i) => (r.isAstroRule ? i : -1))
  .filter((i) => i >= 0);
const astroQs = bhFdr(astroIndices.map((i) => onsetReportDraft[i].perm_p));

const onsetReportRows = onsetReportDraft.map((row, idx) => {
  const astroPos = astroIndices.indexOf(idx);
  const qVal = astroPos >= 0 ? astroQs[astroPos] : row.perm_p;
  let verdict: string;
  if (row.category === 'Official Benchmark') {
    verdict = row.msess > 0.3 && row.within_4d_pct >= 80 ? 'supported (Benchmark)' : 'weak';
  } else if (row.category === 'Baseline') {
    verdict = 'baseline';
  } else if (row.early_hss > 0.15 && row.boot_hss_ci_lo > 0 && qVal < 0.05) {
    verdict = 'supported';
  } else if (row.perm_p < 0.05 && row.early_hss > 0) {
    verdict = 'weak';
  } else {
    verdict = 'not supported';
  }
  const { isAstroRule: _unused, ...clean } = row;
  return {
    ...clean,
    bh_fdr_q: Number(qVal.toFixed(4)),
    verdict,
  };
});

fs.writeFileSync(
  path.join(OUT_DIR, 'imd_onset_verification_report.csv'),
  Papa.unparse(onsetReportRows) + '\n',
  'utf-8',
);

// E. Traditional vs Modern Residual-Correction Analysis:
//    Can pre-season classical astronomical indicators explain or reduce modern IMD forecast residuals?
//    Residual e(t) = Actual(t) - IMD_Forecast(t).
//    Tests:
//      1) Direct association r(astro, e), Spearman rho, 10,000-shuffle perm p, BH-FDR q
//      2) Causal Expanding-Origin Walk-Forward Hybrid (IMD + linear/Ridge astro correction):
//         Rain: 1988..t-1 -> predict t for t=1998..2026 (n_oos = 29)
//         Onset: 2005..t-1 -> predict t for t=2013..2026 (n_oos = 14)
//      3) Full Leave-One-Out CV Hybrid (n = 39 rain; n = 22 onset)
//      4) Residual Skill Score RSS = 1 - MSE_hybrid / MSE_imd & paired permutation p on squared errors

interface ResidualRuleDef {
  rule_id: string;
  rule_label: string;
  extract: (s: AstroYearSig) => number;
}

const RESIDUAL_RULES: ResidualRuleDef[] = [
  { rule_id: 'KP-01 / BS-21', rule_label: 'Meṣa Saṃkrānti Benefic Weekday', extract: (s) => s.mesaBenefic },
  { rule_id: 'BS-19 / NM-04', rule_label: 'Mars in Northern Rāśis (15 May)', extract: (s) => s.marsNorth },
  { rule_id: 'BS-06 / KP-14', rule_label: 'Jupiter in Benefic/Watery Rāśis', extract: (s) => s.jupBenefic },
  { rule_id: 'MH-01', rule_label: 'Saturn in Eastern/Padminī Rāśis', extract: (s) => s.saturnEast },
  { rule_id: 'BS-09', rule_label: 'Venus Evening Star Elongation', extract: (s) => s.venusEveStar },
  { rule_id: 'BS-07', rule_label: 'Mercury–Venus Proximity (≤15°)', extract: (s) => s.mercVenusConj },
  { rule_id: 'BS-24 (ROHINI)', rule_label: 'Sun–Moon Alignment at Rohiṇī Ingress', extract: (s) => s.rohiniSunMoonAngle },
  { rule_id: 'LUNAR-PURNIMA', rule_label: 'May/June Pūrṇimā Date Offset', extract: (s) => s.jyesthaFullMoonOffset },
];

function fitSimpleLinear(xs: number[], ys: number[]): { a: number; b: number } {
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const b = den > 1e-12 ? num / den : 0;
  return { a: my - b * mx, b };
}

/** Simple Ridge regression (X standardized, lambda penalty) returning prediction for xNew. */
function fitRidgePredict(Xtrain: number[][], yTrain: number[], xTest: number[], lambda = 10): number {
  const n = Xtrain.length;
  const p = Xtrain[0].length;
  const my = mean(yTrain);
  const means = new Array<number>(p).fill(0);
  const stds = new Array<number>(p).fill(1);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += Xtrain[i][j];
    means[j] = s / n;
    let v = 0;
    for (let i = 0; i < n; i++) v += (Xtrain[i][j] - means[j]) ** 2;
    stds[j] = Math.sqrt(v / Math.max(1, n - 1)) || 1;
  }
  const Z = Xtrain.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const yc = yTrain.map((y) => y - my);
  // Solve (Z^T Z + lambda I) w = Z^T yc via Gaussian elimination
  const A: number[][] = Array.from({ length: p }, () => new Array<number>(p + 1).fill(0));
  for (let j = 0; j < p; j++) {
    A[j][j] = lambda;
    for (let k = 0; k < p; k++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += Z[i][j] * Z[i][k];
      A[j][k] += s;
    }
    let rhs = 0;
    for (let i = 0; i < n; i++) rhs += Z[i][j] * yc[i];
    A[j][p] = rhs;
  }
  for (let col = 0; col < p; col++) {
    let piv = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    }
    [A[col], A[piv]] = [A[piv], A[col]];
    const diag = A[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let k = col; k <= p; k++) A[col][k] /= diag;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      for (let k = col; k <= p; k++) A[r][k] -= factor * A[col][k];
    }
  }
  let pred = my;
  for (let j = 0; j < p; j++) {
    pred += A[j][p] * ((xTest[j] - means[j]) / stds[j]);
  }
  return pred;
}

function permPForCorr(x: number[], y: number[], obsAbsR: number, B = 10000, seed = 2026): number {
  const rng = makeRng(seed);
  const shuf = y.slice();
  let ge = 0;
  for (let b = 0; b < B; b++) {
    for (let i = shuf.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuf[i];
      shuf[i] = shuf[j];
      shuf[j] = tmp;
    }
    if (Math.abs(pearsonR(x, shuf)) >= obsAbsR - 1e-12) ge++;
  }
  return (1 + ge) / (1 + B);
}

/** One-sided paired sign-flip test: does hybrid squared error strictly improve over raw IMD? */
function pairedImprovementP(seImd: number[], seHyb: number[], B = 10000, seed = 3030): number {
  const diffs = seImd.map((v, i) => v - seHyb[i]); // positive = hybrid better
  const obsMean = mean(diffs);
  const rng = makeRng(seed);
  let ge = 0;
  for (let b = 0; b < B; b++) {
    let s = 0;
    for (let i = 0; i < diffs.length; i++) {
      s += rng() < 0.5 ? diffs[i] : -diffs[i];
    }
    if (s / diffs.length >= obsMean - 1e-12) ge++;
  }
  return (1 + ge) / (1 + B);
}

interface ResidualTargetSeries {
  target_id: 'IMD_RAINFALL_RESIDUAL' | 'IMD_ONSET_RESIDUAL';
  target_label: string;
  units: string;
  span: string;
  oosStartYear: number;
  years: number[];
  actual: number[];
  imdFc: number[];
  residual: number[]; // Actual - IMD_Forecast
}

const residualTargets: ResidualTargetSeries[] = [
  {
    target_id: 'IMD_RAINFALL_RESIDUAL',
    target_label: 'IMD All-India JJAS Rainfall Residual (Actual − IMD Forecast)',
    units: '% LPA',
    span: '1988–2026 (n=39; OOS 1998–2026 n=29)',
    oosStartYear: 1998,
    years: lrfAnnualRows.map((r) => r.year),
    actual: lrfAnnualRows.map((r) => r.actual_pct_lpa),
    imdFc: lrfAnnualRows.map((r) => r.forecast_pct_lpa),
    residual: lrfAnnualRows.map((r) => r.actual_pct_lpa - r.forecast_pct_lpa),
  },
  {
    target_id: 'IMD_ONSET_RESIDUAL',
    target_label: 'IMD Kerala Onset Residual (Actual − IMD Forecast)',
    units: 'days',
    span: '2005–2026 (n=22; OOS 2013–2026 n=14)',
    oosStartYear: 2013,
    years: imdOpOnset.map((r) => r.year),
    actual: imdOpOnset.map((r) => r.days_from_june1),
    imdFc: imdOpOnset.map((r) => Number(r.imd_forecast_days_from_june1)),
    residual: imdOpOnset.map((r) => r.days_from_june1 - Number(r.imd_forecast_days_from_june1)),
  },
];

const residualRowsDraft: Array<{
  target_id: string;
  target_label: string;
  units: string;
  span: string;
  rule_id: string;
  rule_label: string;
  n_total: number;
  n_oos: number;
  resid_pearson_r: number;
  resid_spearman_rho: number;
  resid_perm_p: number;
  imd_raw_mae_oos: number;
  hybrid_mae_oos: number;
  imd_raw_rmse_oos: number;
  hybrid_rmse_oos: number;
  delta_rmse_oos: number;
  rss_oos: number;
  loo_imd_rmse: number;
  loo_hybrid_rmse: number;
  loo_rss: number;
  paired_improve_p: number;
  isEnsemble: boolean;
}> = [];

for (const tgt of residualTargets) {
  const n = tgt.years.length;
  const oosIdx = tgt.years
    .map((y, i) => (y >= tgt.oosStartYear ? i : -1))
    .filter((i) => i >= 0);

  // 1) Individual classical astronomical rules
  for (let rIdx = 0; rIdx < RESIDUAL_RULES.length; rIdx++) {
    const rule = RESIDUAL_RULES[rIdx];
    const xs = tgt.years.map((y) => rule.extract(astroByYear.get(y)!));
    const rVal = pearsonR(xs, tgt.residual);
    const rhoVal = spearmanRho(xs, tgt.residual);
    const permP = permPForCorr(xs, tgt.residual, Math.abs(rVal), 10000, 4100 + rIdx * 17 + n);

    // Causal Expanding-Window OOS Hybrid
    const seImdOos: number[] = [];
    const seHybOos: number[] = [];
    const aeImdOos: number[] = [];
    const aeHybOos: number[] = [];
    for (const i of oosIdx) {
      const trX = xs.slice(0, i);
      const trE = tgt.residual.slice(0, i);
      const { a, b } = fitSimpleLinear(trX, trE);
      const eHat = a + b * xs[i];
      const hybFc = tgt.imdFc[i] + eHat;
      const errImd = tgt.actual[i] - tgt.imdFc[i];
      const errHyb = tgt.actual[i] - hybFc;
      seImdOos.push(errImd * errImd);
      seHybOos.push(errHyb * errHyb);
      aeImdOos.push(Math.abs(errImd));
      aeHybOos.push(Math.abs(errHyb));
    }
    const imdRmseOos = Math.sqrt(mean(seImdOos));
    const hybRmseOos = Math.sqrt(mean(seHybOos));
    const rssOos = 1 - mean(seHybOos) / mean(seImdOos);
    const impP = pairedImprovementP(seImdOos, seHybOos, 10000, 5200 + rIdx * 23 + n);

    // Leave-One-Out CV across full span
    const seImdLoo: number[] = [];
    const seHybLoo: number[] = [];
    for (let i = 0; i < n; i++) {
      const trX = xs.filter((_, j) => j !== i);
      const trE = tgt.residual.filter((_, j) => j !== i);
      const { a, b } = fitSimpleLinear(trX, trE);
      const hybFc = tgt.imdFc[i] + (a + b * xs[i]);
      seImdLoo.push((tgt.actual[i] - tgt.imdFc[i]) ** 2);
      seHybLoo.push((tgt.actual[i] - hybFc) ** 2);
    }
    const looImdRmse = Math.sqrt(mean(seImdLoo));
    const looHybRmse = Math.sqrt(mean(seHybLoo));
    const looRss = 1 - mean(seHybLoo) / mean(seImdLoo);

    residualRowsDraft.push({
      target_id: tgt.target_id,
      target_label: tgt.target_label,
      units: tgt.units,
      span: tgt.span,
      rule_id: rule.rule_id,
      rule_label: rule.rule_label,
      n_total: n,
      n_oos: oosIdx.length,
      resid_pearson_r: Number(rVal.toFixed(3)),
      resid_spearman_rho: Number(rhoVal.toFixed(3)),
      resid_perm_p: Number(permP.toFixed(4)),
      imd_raw_mae_oos: Number(mean(aeImdOos).toFixed(2)),
      hybrid_mae_oos: Number(mean(aeHybOos).toFixed(2)),
      imd_raw_rmse_oos: Number(imdRmseOos.toFixed(2)),
      hybrid_rmse_oos: Number(hybRmseOos.toFixed(2)),
      delta_rmse_oos: Number((hybRmseOos - imdRmseOos).toFixed(2)),
      rss_oos: Number(rssOos.toFixed(3)),
      loo_imd_rmse: Number(looImdRmse.toFixed(2)),
      loo_hybrid_rmse: Number(looHybRmse.toFixed(2)),
      loo_rss: Number(looRss.toFixed(3)),
      paired_improve_p: Number(impP.toFixed(4)),
      isEnsemble: false,
    });
  }

  // 2) Multi-Indicator Ridge Astronomical Residual-Correction Ensemble (all 8 rules combined)
  const Xall = tgt.years.map((y) => {
    const s = astroByYear.get(y)!;
    return RESIDUAL_RULES.map((rule) => rule.extract(s));
  });
  const seImdOos: number[] = [];
  const seHybOos: number[] = [];
  const aeImdOos: number[] = [];
  const aeHybOos: number[] = [];
  const eHatOos: number[] = [];
  const eActOos: number[] = [];
  for (const i of oosIdx) {
    const eHat = fitRidgePredict(Xall.slice(0, i), tgt.residual.slice(0, i), Xall[i], 15);
    eHatOos.push(eHat);
    eActOos.push(tgt.residual[i]);
    const errImd = tgt.actual[i] - tgt.imdFc[i];
    const errHyb = tgt.actual[i] - (tgt.imdFc[i] + eHat);
    seImdOos.push(errImd * errImd);
    seHybOos.push(errHyb * errHyb);
    aeImdOos.push(Math.abs(errImd));
    aeHybOos.push(Math.abs(errHyb));
  }
  const seImdLoo: number[] = [];
  const seHybLoo: number[] = [];
  for (let i = 0; i < n; i++) {
    const eHat = fitRidgePredict(
      Xall.filter((_, j) => j !== i),
      tgt.residual.filter((_, j) => j !== i),
      Xall[i],
      15,
    );
    seImdLoo.push((tgt.actual[i] - tgt.imdFc[i]) ** 2);
    seHybLoo.push((tgt.actual[i] - (tgt.imdFc[i] + eHat)) ** 2);
  }
  const imdRmseOos = Math.sqrt(mean(seImdOos));
  const hybRmseOos = Math.sqrt(mean(seHybOos));
  const rssOos = 1 - mean(seHybOos) / mean(seImdOos);
  const looImdRmse = Math.sqrt(mean(seImdLoo));
  const looHybRmse = Math.sqrt(mean(seHybLoo));
  const looRss = 1 - mean(seHybLoo) / mean(seImdLoo);
  const impP = pairedImprovementP(seImdOos, seHybOos, 10000, 6100 + n);

  residualRowsDraft.push({
    target_id: tgt.target_id,
    target_label: tgt.target_label,
    units: tgt.units,
    span: tgt.span,
    rule_id: 'RIDGE-ASTRO-8',
    rule_label: 'Combined 8-Rule Ridge Astronomical Residual Corrector (λ=15)',
    n_total: n,
    n_oos: oosIdx.length,
    resid_pearson_r: Number(pearsonR(eHatOos, eActOos).toFixed(3)),
    resid_spearman_rho: Number(spearmanRho(eHatOos, eActOos).toFixed(3)),
    resid_perm_p: Number(impP.toFixed(4)),
    imd_raw_mae_oos: Number(mean(aeImdOos).toFixed(2)),
    hybrid_mae_oos: Number(mean(aeHybOos).toFixed(2)),
    imd_raw_rmse_oos: Number(imdRmseOos.toFixed(2)),
    hybrid_rmse_oos: Number(hybRmseOos.toFixed(2)),
    delta_rmse_oos: Number((hybRmseOos - imdRmseOos).toFixed(2)),
    rss_oos: Number(rssOos.toFixed(3)),
    loo_imd_rmse: Number(looImdRmse.toFixed(2)),
    loo_hybrid_rmse: Number(looHybRmse.toFixed(2)),
    loo_rss: Number(looRss.toFixed(3)),
    paired_improve_p: Number(impP.toFixed(4)),
    isEnsemble: true,
  });
}

// Compute BH-FDR per target across all 9 tests (8 rules + Ridge ensemble)
const residualReportRows: Array<Record<string, string | number>> = [];
for (const tid of ['IMD_RAINFALL_RESIDUAL', 'IMD_ONSET_RESIDUAL']) {
  const sub = residualRowsDraft.filter((r) => r.target_id === tid);
  const qs = bhFdr(sub.map((r) => r.resid_perm_p));
  sub.forEach((r, idx) => {
    const q = qs[idx];
    let verdict: string;
    if (r.rss_oos > 0.05 && r.loo_rss > 0.05 && r.paired_improve_p < 0.05 && q < 0.05) {
      verdict = 'Improves IMD Residual';
    } else if (r.rss_oos > 0 && r.paired_improve_p < 0.05) {
      verdict = 'Weak / Unconfirmed';
    } else if (r.rss_oos < -0.005) {
      verdict = 'Degrades IMD (Overfits)';
    } else {
      verdict = 'No Residual Skill (Null)';
    }
    const { isEnsemble: _u, ...rest } = r;
    residualReportRows.push({
      ...rest,
      bh_fdr_q: Number(q.toFixed(4)),
      verdict,
    });
  });
}

fs.writeFileSync(
  path.join(OUT_DIR, 'imd_residual_correction_tests.csv'),
  Papa.unparse(residualReportRows) + '\n',
  'utf-8',
);

// F. Quick meteorological sanity check: Kerala Onset vs Whole-India JJAS Rainfall (1901–2024)
const wholeIndiaPath = path.join(
  OUT_DIR,
  'All_India_Monthly_and_Seasonal_Rainfall__mm__Series___Whole_India.xlsx_-_Whole_India_e695533b.csv',
);
let onsetRainSummary = 'N/A';
if (fs.existsSync(wholeIndiaPath)) {
  const parsed = Papa.parse<Record<string, string>>(fs.readFileSync(wholeIndiaPath, 'utf-8'), {
    header: true,
    skipEmptyLines: true,
  }).data;
  const rainMap = new Map<number, number>();
  for (const r of parsed) {
    const y = Number(r.YEAR ?? r.Year);
    const jjas = Number(r['Jun-Sep'] ?? r.JJAS);
    if (Number.isFinite(y) && Number.isFinite(jjas)) rainMap.set(y, jjas);
  }
  const xs: number[] = [], ys: number[] = [];
  for (const o of officialOnly) {
    const rain = rainMap.get(o.year);
    if (rain !== undefined) {
      xs.push(o.days_from_june1);
      ys.push(rain);
    }
  }
  onsetRainSummary = `n=${xs.length} (1901–2024), Pearson r=${pearsonR(xs, ys).toFixed(3)}, Spearman rho=${spearmanRho(xs, ys).toFixed(3)}`;
}

// Print clear audit console summary
console.log('=== IMD KERALA ONSET (1870–2026) & ALL-INDIA LRF (1988–2026) VERIFICATION ===');
console.log(`Onset archive rows written: ${onsetRows.length} (31 pre-1901 + 126 official 1901–2026)`);
console.log(`Official 1901–2026 mean onset: June 1 ${mean(officialOnly.map((r) => r.days_from_june1)) >= 0 ? '+' : ''}${mean(officialOnly.map((r) => r.days_from_june1)).toFixed(2)} days (SD ${Math.sqrt(mean(officialOnly.map((r) => (r.days_from_june1 - mean(officialOnly.map((x) => x.days_from_june1))) ** 2))).toFixed(2)} d)`);
console.log(`Kerala Onset vs Whole-India JJAS Rainfall: ${onsetRainSummary}`);
console.log('\n--- IMD Operational Onset vs Classical Astronomical Rules ---');
for (const r of onsetReportRows) {
  console.log(
    `${r.rule_id.padEnd(15)} | MAE=${r.mae_days.toFixed(2)}d | RMSE=${r.rmse_days.toFixed(2)}d | ±4d=${r.within_4d_pct.toFixed(1)}% | MSESS=${r.msess.toFixed(3)} | r=${r.pearson_r.toFixed(3)} | EarlyHSS=${r.early_hss.toFixed(3)} | p=${r.perm_p.toFixed(4)} | q=${r.bh_fdr_q.toFixed(4)} | ${r.verdict}`,
  );
}
console.log('\n--- IMD All-India LRF Verification Benchmarks (1988–2026) ---');
for (const r of lrfBenchmarkRows) {
  console.log(
    `${String(r.subset_id).padEnd(18)} | ${String(r.class_scheme).slice(0, 12)} | n=${r.n_years} | MAE=${r.mae_pct_lpa}% | RMSE=${r.rmse_pct_lpa}% | MSESS=${r.msess_vs_lpa100} | r=${r.pearson_r} | Acc=${(Number(r.accuracy) * 100).toFixed(1)}% | BalAcc=${(Number(r.balanced_accuracy) * 100).toFixed(1)}% | GenHSS=${r.generalised_hss}`,
  );
}
console.log('\n--- Traditional-to-Modern Residual Correction Tests (IMD + Astro) ---');
for (const r of residualReportRows) {
  console.log(
    `${String(r.target_id).padEnd(21)} | ${String(r.rule_id).padEnd(15)} | r=${r.resid_pearson_r} (p=${r.resid_perm_p}, q=${r.bh_fdr_q}) | OOS RMSE ${r.imd_raw_rmse_oos}->${r.hybrid_rmse_oos} (RSS=${r.rss_oos}) | LOO RSS=${r.loo_rss} | imp_p=${r.paired_improve_p} | ${r.verdict}`,
  );
}

