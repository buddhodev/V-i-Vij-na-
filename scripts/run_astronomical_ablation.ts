/**
 * Reproducible Pre-31-May Astronomical Ephemeris, ML Ablation & Rule-Level Audit
 *
 * Evaluates computable pre-31-May sidereal astronomical indicators derived from:
 *  - Kṛṣi Parāśara (18 astronomical rules)
 *  - Bṛhat Saṃhitā (Varāhamihira, 200 rules)
 *  - Nāradīya Mayūracitra (Nārada, 205 rules)
 *  - Narapati Jayacaryā Svarodaya (Narapati, 56 rules)
 *
 * Strict anti-leakage protocol:
 *  - Reference normal: 1871–1995 per region
 *  - Training period: 1874–1995 (122 years)
 *  - Untouched holdout: 1996–2016 (21 years)
 *  - Cutoff: 31 May of target year (no target-year JJAS or post-May astronomical inputs)
 *  - Matched Random-Feature Control: 30 deterministic seeds averaged for holdout metrics
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function norm360(deg: number): number {
  const x = deg % 360;
  return x < 0 ? x + 360 : x;
}

function norm180(deg: number): number {
  const x = norm360(deg);
  return x > 180 ? x - 360 : x;
}

/** Julian Day from Gregorian UTC date (year, month 1..12, fractional day). */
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

/** Convert JD back to UTC calendar { year, month, day, hour } for sanity logging. */
function jdToCalendar(jd: number): {
  year: number;
  month: number;
  day: number;
  hour: number;
} {
  const z = Math.floor(jd + 0.5);
  const f = jd + 0.5 - z;
  let a = z;
  if (z >= 2299161) {
    const alpha = Math.floor((z - 1867216.25) / 36524.25);
    a = z + 1 + alpha - Math.floor(alpha / 4);
  }
  const b = a + 1524;
  const c = Math.floor((b - 122.1) / 365.25);
  const d = Math.floor(365.25 * c);
  const e = Math.floor((b - d) / 30.6001);
  const dayFloat = b - d - Math.floor(30.6001 * e) + f;
  const day = Math.floor(dayFloat);
  const hour = (dayFloat - day) * 24;
  const month = e < 14 ? e - 1 : e - 13;
  const year = month > 2 ? c - 4716 : c - 4715;
  return { year, month, day, hour };
}

/** Weekday from JD (IST = UTC + 5.5h): 0=Sunday .. 6=Saturday. */
function weekdayIST(jdUTC: number): number {
  // JD 2451545.0 (2000-01-01 12:00 UTC) was Saturday (6).
  // Day number at IST midnight = floor(jdUTC + 5.5/24 + 0.5)
  const istDay = Math.floor(jdUTC + 5.5 / 24 + 0.5);
  return ((istDay + 1) % 7 + 7) % 7;
}

/** Lahiri (Chitrapaksha) Ayanamsha in degrees. */
function lahiriAyanamsha(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0; // Julian centuries from J2000.0
  // Standard Lahiri value at J2000.0 = 23°51'25.53" = 23.857092°
  return 23.857092 + 1.396971 * T + 0.000308 * T * T;
}

/** Apparent tropical ecliptic longitude of the Sun (Meeus Ch. 25, accuracy ~0.01°). */
function sunTropicalLon(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const Mrad = M * DEG2RAD;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mrad) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);
  const trueLon = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  return norm360(trueLon - 0.00569 - 0.00478 * Math.sin(omega * DEG2RAD));
}

function sunSiderealLon(jd: number): number {
  return norm360(sunTropicalLon(jd) - lahiriAyanamsha(jd));
}

/** Geocentric tropical ecliptic longitude of the Moon (Meeus Ch. 47 main terms, accuracy ~0.05°). */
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
    0.030383 * Math.sin(M + Mp) +
    0.015327 * Math.sin(2 * D - 2 * F);
  return norm360(Lp + corr);
}

function moonSiderealLon(jd: number): number {
  return norm360(moonTropicalLon(jd) - lahiriAyanamsha(jd));
}

/** Analytical Keplerian planetary positions (J2000 elements + rates, JPL Standish 1800–2050). */
interface OrbitalEl {
  a: number;
  e0: number;
  ed: number;
  I0: number;
  Id: number;
  L0: number;
  Ld: number;
  w0: number;
  wd: number;
  O0: number;
  Od: number;
}

const PLANET_ELEMENTS: Record<
  'Earth' | 'Mercury' | 'Venus' | 'Mars' | 'Jupiter' | 'Saturn',
  OrbitalEl
> = {
  Mercury: {
    a: 0.38709927,
    e0: 0.20563593,
    ed: 0.00001906,
    I0: 7.00497902,
    Id: -0.00594749,
    L0: 252.2503235,
    Ld: 149472.67411175,
    w0: 77.45779628,
    wd: 0.16047689,
    O0: 48.33076593,
    Od: -0.12534081,
  },
  Venus: {
    a: 0.72333566,
    e0: 0.00677672,
    ed: -0.00004107,
    I0: 3.39467605,
    Id: -0.0007889,
    L0: 181.9790995,
    Ld: 58517.81538729,
    w0: 131.60246718,
    wd: 0.00268329,
    O0: 76.67984255,
    Od: -0.27769418,
  },
  Earth: {
    a: 1.00000261,
    e0: 0.01671123,
    ed: -0.00004392,
    I0: -0.00001531,
    Id: -0.01294668,
    L0: 100.46457166,
    Ld: 35999.37244981,
    w0: 102.93768193,
    wd: 0.32327364,
    O0: 0.0,
    Od: 0.0,
  },
  Mars: {
    a: 1.52371034,
    e0: 0.0933941,
    ed: 0.00007882,
    I0: 1.84969142,
    Id: -0.00813131,
    L0: -4.55343205,
    Ld: 19140.30268499,
    w0: -23.94362959,
    wd: 0.44441088,
    O0: 49.55953891,
    Od: -0.29257343,
  },
  Jupiter: {
    a: 5.202887,
    e0: 0.04838624,
    ed: -0.00013253,
    I0: 1.30439695,
    Id: -0.00183714,
    L0: 34.39644051,
    Ld: 3034.74612775,
    w0: 14.72847983,
    wd: 0.21252668,
    O0: 100.47390909,
    Od: 0.20469106,
  },
  Saturn: {
    a: 9.53667594,
    e0: 0.05386179,
    ed: -0.00050991,
    I0: 2.48599187,
    Id: 0.00193609,
    L0: 49.95424423,
    Ld: 1222.49362201,
    w0: 92.59887831,
    wd: -0.41897216,
    O0: 113.66242448,
    Od: -0.28867794,
  },
};

function helioXYZ(el: OrbitalEl, T: number): [number, number, number] {
  const e = el.e0 + el.ed * T;
  const I = (el.I0 + el.Id * T) * DEG2RAD;
  const L = norm360(el.L0 + el.Ld * T);
  const wbar = el.w0 + el.wd * T;
  const O = (el.O0 + el.Od * T) * DEG2RAD;
  const w = (wbar - (el.O0 + el.Od * T)) * DEG2RAD;
  const M = norm180(L - wbar) * DEG2RAD;

  // Solve Kepler's equation E - e sin(E) = M
  let E = M + e * Math.sin(M);
  for (let iter = 0; iter < 6; iter++) {
    const dE = (M - (E - e * Math.sin(E))) / (1 - e * Math.cos(E));
    E += dE;
  }
  const xp = el.a * (Math.cos(E) - e);
  const yp = el.a * Math.sqrt(1 - e * e) * Math.sin(E);

  const cosO = Math.cos(O);
  const sinO = Math.sin(O);
  const cosw = Math.cos(w);
  const sinw = Math.sin(w);
  const cosI = Math.cos(I);
  const sinI = Math.sin(I);

  const x =
    (cosw * cosO - sinw * sinO * cosI) * xp +
    (-sinw * cosO - cosw * sinO * cosI) * yp;
  const y =
    (cosw * sinO + sinw * cosO * cosI) * xp +
    (-sinw * sinO + cosw * cosO * cosI) * yp;
  const z = sinw * sinI * xp + cosw * sinI * yp;
  return [x, y, z];
}

function planetSiderealLon(
  name: 'Mercury' | 'Venus' | 'Mars' | 'Jupiter' | 'Saturn',
  jd: number,
): number {
  const T = (jd - 2451545.0) / 36525.0;
  const [ex, ey] = helioXYZ(PLANET_ELEMENTS.Earth, T);
  const [px, py] = helioXYZ(PLANET_ELEMENTS[name], T);
  // Precess J2000 ecliptic longitude to date (~50.29"/yr) then subtract Lahiri ayanamsha
  const lonJ2000 = norm360(Math.atan2(py - ey, px - ex) * RAD2DEG);
  const lonOfDate = norm360(lonJ2000 + 1.396971 * T);
  return norm360(lonOfDate - lahiriAyanamsha(jd));
}

/** Find JD when sidereal Sun crosses targetLon (deg) near approximate JD. */
function findSolarIngress(approxJD: number, targetSidLon: number): number {
  let jd = approxJD;
  for (let i = 0; i < 12; i++) {
    const err = norm180(sunSiderealLon(jd) - targetSidLon);
    jd -= err / 0.9856;
    if (Math.abs(err) < 1e-5) break;
  }
  return jd;
}

/** Find JD of New Moon (Moon - Sun = 0) searching backward/forward from approxJD. */
function findNearestNewMoonBefore(refJD: number): number {
  // Start 1 day before refJD and step backward until phase crosses 0
  let jd = refJD - 0.5;
  let prevDiff = norm180(moonTropicalLon(jd) - sunTropicalLon(jd));
  for (let step = 0; step < 35; step++) {
    const jdNext = jd - 1.0;
    const diffNext = norm180(moonTropicalLon(jdNext) - sunTropicalLon(jdNext));
    // New moon occurs when moon-sun crosses from negative (before) to positive (after)
    if (prevDiff >= 0 && diffNext <= 0 && prevDiff - diffNext < 180) {
      let lo = jdNext;
      let hi = jd;
      for (let iter = 0; iter < 25; iter++) {
        const mid = 0.5 * (lo + hi);
        const dm = norm180(moonTropicalLon(mid) - sunTropicalLon(mid));
        if (dm < 0) lo = mid;
        else hi = mid;
      }
      return 0.5 * (lo + hi);
    }
    jd = jdNext;
    prevDiff = diffNext;
  }
  return refJD - 15;
}

/** Find JD of Full Moon (Moon - Sun = 180°) nearest to approxJD. */
function findNearestFullMoon(approxJD: number): number {
  let jd = approxJD - 16;
  let prevDiff = norm180(moonTropicalLon(jd) - sunTropicalLon(jd) - 180);
  for (let step = 0; step < 34; step++) {
    const jdNext = jd + 1.0;
    const diffNext = norm180(moonTropicalLon(jdNext) - sunTropicalLon(jdNext) - 180);
    if (prevDiff <= 0 && diffNext >= 0 && diffNext - prevDiff < 180) {
      let lo = jd;
      let hi = jdNext;
      for (let iter = 0; iter < 25; iter++) {
        const mid = 0.5 * (lo + hi);
        const dm = norm180(moonTropicalLon(mid) - sunTropicalLon(mid) - 180);
        if (dm < 0) lo = mid;
        else hi = mid;
      }
      return 0.5 * (lo + hi);
    }
    jd = jdNext;
    prevDiff = diffNext;
  }
  return approxJD;
}

/** Standard 27-nakṣatra index (0=Aśvinī .. 26=Revatī). */
function naks27(sidLon: number): number {
  return Math.floor(norm360(sidLon) / (360 / 27)) % 27;
}

/**
 * Saptanāḍī Cakra score from Narapati Jayacaryā SN 4–10 (27-nakṣatra projection):
 * Southern dry (-1): Caṇḍa (Kṛttikā=2, Viśākhā=15, Anurādhā=16, Bharaṇī=1),
 *                    Vāta (Rohiṇī=3, Svāti=14, Jyeṣṭhā=17, Aśvinī=0),
 *                    Dahana (Mṛgaśiras=4, Citrā=13, Mūla=18, Revatī=26)
 * Middle neutral (0): Saumya (Ārdrā=5, Hasta=12, P.Āṣāḍhā=19, U.Bhādrapadā=25)
 * Northern watery (+1): Nīra (Punarvasu=6, U.Phalgunī=11, U.Āṣāḍhā=20, P.Bhādrapadā=24),
 *                       Jala (Puṣya=7, P.Phalgunī=10, Śatabhiṣaj=23),
 *                       Amṛta (Āśleṣā=8, Maghā=9, Śravaṇa=21, Dhaniṣṭhā=22)
 */
const SAPTANADI_SCORE: number[] = [
  -1, // 0 Aśvinī (Vāta)
  -1, // 1 Bharaṇī (Caṇḍa)
  -1, // 2 Kṛttikā (Caṇḍa)
  -1, // 3 Rohiṇī (Vāta)
  -1, // 4 Mṛgaśiras (Dahana)
  0,  // 5 Ārdrā (Saumya)
  1,  // 6 Punarvasu (Nīra)
  1,  // 7 Puṣya (Jala)
  1,  // 8 Āśleṣā (Amṛta)
  1,  // 9 Maghā (Amṛta)
  1,  // 10 P.Phalgunī (Jala)
  1,  // 11 U.Phalgunī (Nīra)
  0,  // 12 Hasta (Saumya)
  -1, // 13 Citrā (Dahana)
  -1, // 14 Svāti (Vāta)
  -1, // 15 Viśākhā (Caṇḍa)
  -1, // 16 Anurādhā (Caṇḍa)
  -1, // 17 Jyeṣṭhā (Vāta)
  -1, // 18 Mūla (Dahana)
  0,  // 19 P.Āṣāḍhā (Saumya)
  1,  // 20 U.Āṣāḍhā (Nīra)
  1,  // 21 Śravaṇa (Amṛta)
  1,  // 22 Dhaniṣṭhā (Amṛta)
  1,  // 23 Śatabhiṣaj (Jala)
  1,  // 24 P.Bhādrapadā (Nīra)
  0,  // 25 U.Bhādrapadā (Saumya)
  -1, // 26 Revatī (Dahana)
];

/**
 * Samudra Cakra score from Narapati Jayacaryā Samudra 1–2 & Kṛṣi Parāśara 54–56:
 * Starting from Kṛttikā (idx 2), cycle 27 nakṣatras across 4 sectors:
 * Samudra (+1), Taṭa (+0.5), Sandhi (0), Parvata (-1).
 */
function samudraCakraScore(naksIdx: number): number {
  const fromKrittika = ((naksIdx - 2) % 27 + 27) % 27;
  const mod4 = fromKrittika % 4;
  if (mod4 === 0) return 1.0; // Samudra (excessive rain)
  if (mod4 === 1) return 0.5; // Taṭa / Tīra (good rain)
  if (mod4 === 2) return 0.0; // Sandhi / Kakṣa (patchy/moderate)
  return -1.0; // Parvata (drought)
}

export interface AnnualAstroFeatures {
  year: number;
  caitra_weekday: number; // 0=Sun..6=Sat
  caitra_benefic_score: number; // KP 44–45, BS 19, NM 3.2–3, NJ SV 5
  mesa_time_score: number; // KP 53 Viṣuva time-of-day (IST)
  mesa_weekday_benefic: number; // NM 16, NJ
  samudra_cakra_score: number; // NJ Samudra 1–2
  makara_weekday_benefic: number; // NM 12.14–16, GS 57–60
  saptanadi_water_balance: number; // NJ SN 1–33 (mean watery vs dry across 7 planets on 31 May)
  mars_ahead_of_sun: number; // KP 75–78, NJ SN 33 (Mars 0°–90° ahead of Sun on 31 May)
  jupiter_sidereal_sin: number; // BS Ch. 8 (12-yr Jupiter cycle)
  jupiter_sidereal_cos: number; // BS Ch. 8 (12-yr Jupiter cycle)
  saturn_mars_dry_naks: number; // KP 75–78, BS Ch. 6/10, NM Ch. 2
  venus_jupiter_sep_cos: number; // BS 9.37, NJ JP 8
  phalguna_rohini_yoga: number; // KP 43 (Sun in Aquarius + Rohiṇī near Phālguna Śukla 5–9)
  gs_karttika_purnima_score: number; // GS 11–17 (prior Nov Kārttika full moon nakṣatra: Kṛttikā +1, Bharaṇī/Mṛgaśiras -1)
  gs_venus_combust_phalguna: number; // GS 122 (Venus helical setting/combust <10° of Sun during Phālguna)
  gs_five_sundays_caitra: number; // GS 133–134 (Five Sundays within Caitra lunar month)
  gs_jyestha_pratipada_score: number; // GS 171–174 (Jyeṣṭha kṛṣṇa pratipadā weekday: Mon/Thu/Fri +1, Tue/Wed/Sat -1)
  // Human-readable diagnostics
  mesa_date_ist: string;
  caitra_date_ist: string;
  jupiter_naks_idx: number;
  mars_in_leo_or_dry: number;
}

const DRY_MALEFIC_NAKS = new Set([3, 5, 9, 14, 18, 22]); // Rohiṇī, Ārdrā, Maghā, Svāti, Mūla, Dhaniṣṭhā

function computeAnnualAstro(year: number): AnnualAstroFeatures {
  // 1. Makara Saṅkrānti (Sun enters sidereal Capricorn 270°, ~Jan 14)
  const jdMakara = findSolarIngress(toJD(year, 1, 14.0), 270.0);
  const makaraWd = weekdayIST(jdMakara);
  const makaraBenefic = [1, 3, 4, 5].includes(makaraWd) ? 1 : -1;

  // 2. Meṣa Saṅkrānti (Sun enters sidereal Aries 0°, ~Apr 13–14)
  const jdMesa = findSolarIngress(toJD(year, 4, 14.0), 0.0);
  const mesaWd = weekdayIST(jdMesa);
  const mesaBenefic = [1, 3, 4, 5].includes(mesaWd) ? 1 : -1;
  const mesaCalIST = jdToCalendar(jdMesa + 5.5 / 24);
  const hIST = mesaCalIST.hour;
  // KP 53: sunrise (3–9h) calamity (-1), midday (9–15h) loss (-1), sunset (15–21h) half (0), midnight (21–3h) prosperity (+1)
  const mesaTimeScore =
    hIST >= 21 || hIST < 3 ? 1 : hIST >= 15 && hIST < 21 ? 0 : -1;
  const mesaMoonNaks = naks27(moonSiderealLon(jdMesa));
  const samudraScore = samudraCakraScore(mesaMoonNaks);

  // 3. Caitra Śukla Pratipadā (first sunrise IST after the last New Moon before Meṣa Saṅkrānti)
  const jdCaitraNM = findNearestNewMoonBefore(jdMesa);
  // Sunrise IST next morning after New Moon (~06:00 IST = 00:30 UTC)
  const nmCalIST = jdToCalendar(jdCaitraNM + 5.5 / 24);
  const jdCaitraPratipada =
    nmCalIST.hour < 6.0 ? jdCaitraNM : jdCaitraNM + 1.0;
  const caitraWd = weekdayIST(jdCaitraPratipada);
  const caitraCalIST = jdToCalendar(jdCaitraPratipada + 5.5 / 24);
  // KP 44–45 & BS/NM/NJ: Mon/Wed/Thu/Fri = +1 (good/heavy rain), Sun = 0 (moderate), Tue/Sat = -1 (unsatisfactory/drought)
  const caitraBeneficScore =
    caitraWd === 0 ? 0 : [1, 3, 4, 5].includes(caitraWd) ? 1 : -1;

  // 4. Phālguna Śukla 5–9 + Sun in Aquarius + Moon in Rohiṇī (KP 43)
  const jdPhalgunaNM = findNearestNewMoonBefore(jdCaitraNM - 15.0);
  let phalgunaRohini = 0;
  for (let d = 4; d <= 9; d++) {
    const jdDay = jdPhalgunaNM + d;
    const sLon = sunSiderealLon(jdDay);
    const mNaks = naks27(moonSiderealLon(jdDay));
    if (sLon >= 300 && sLon < 330 && mNaks === 3) {
      phalgunaRohini = 1;
      break;
    }
  }

  // 4b. Gārgī Saṃhitā 11–17: Prior autumn Kārttika Pūrṇimā (~Nov of year-1, Sun in sidereal Libra/Scorpio)
  const jdKarttikaFM = findNearestFullMoon(toJD(year - 1, 11, 15.0));
  const karttikaNaks = naks27(moonSiderealLon(jdKarttikaFM));
  // Kṛttikā=2 (+1 Puṣyabandha), Bharaṇī=1 or Mṛgaśiras=4 (-1 distress/drought), others 0
  const gsKarttikaScore =
    karttikaNaks === 2 ? 1 : karttikaNaks === 1 || karttikaNaks === 4 ? -1 : 0;

  // 4c. Gārgī Saṃhitā 122: Venus setting / combust (< 10° elongation from Sun) during Phālguna (~30 days before Caitra NM)
  let gsVenusCombust = 0;
  for (let d = 0; d < 30; d++) {
    const jdDay = jdPhalgunaNM + d;
    const sep = Math.abs(
      norm180(planetSiderealLon('Venus', jdDay) - sunSiderealLon(jdDay)),
    );
    if (sep < 10.0) {
      gsVenusCombust = 1;
      break;
    }
  }

  // 4d. Gārgī Saṃhitā 133–134: Five Sundays within the 30-day Caitra lunar month
  let caitraSundays = 0;
  for (let d = 0; d < 30; d++) {
    if (weekdayIST(jdCaitraPratipada + d) === 0) caitraSundays++;
  }
  const gsFiveSundaysCaitra = caitraSundays >= 5 ? 1 : 0;

  // 4e. Gārgī Saṃhitā 171–174: Jyeṣṭha Kṛṣṇa Pratipadā (day after Vaiśākha full moon, ~mid-May, strictly before 31 May)
  const jdVaisakhaFM = findNearestFullMoon(jdCaitraNM + 44.3);
  const jyesthaPratipadaWd = weekdayIST(jdVaisakhaFM + 1.0);
  // Mon(1)/Thu(4)/Fri(5) = +1 (earth full of water), Sun(0) = 0 (wind), Tue(2)/Wed(3)/Sat(6) = -1 (disease/famine/drought)
  const gsJyesthaScore =
    jyesthaPratipadaWd === 0
      ? 0
      : [1, 4, 5].includes(jyesthaPratipadaWd)
        ? 1
        : -1;

  // 5. Planetary snapshot strictly on 31 May 00:00 IST (30 May 18:30 UTC)
  const jdCutoff = toJD(year, 5, 30.770833);
  const sunLon = sunSiderealLon(jdCutoff);
  const moonLon = moonSiderealLon(jdCutoff);
  const mercLon = planetSiderealLon('Mercury', jdCutoff);
  const venLon = planetSiderealLon('Venus', jdCutoff);
  const marsLon = planetSiderealLon('Mars', jdCutoff);
  const jupLon = planetSiderealLon('Jupiter', jdCutoff);
  const satLon = planetSiderealLon('Saturn', jdCutoff);

  const lons7 = [sunLon, moonLon, marsLon, mercLon, jupLon, venLon, satLon];
  const saptanadiBalance =
    lons7.reduce((acc, l) => acc + SAPTANADI_SCORE[naks27(l)], 0) / 7;

  // Mars ahead of Sun (0° to 90° greater sidereal longitude -> KP 75–78 "Sun behind Mars" / NJ SN 33)
  const marsMinusSun = norm360(marsLon - sunLon);
  const marsAhead = marsMinusSun > 0 && marsMinusSun <= 90 ? 1 : 0;

  // Saturn or Mars in dry/malefic nakṣatra or Mars in Leo (120°–150° sidereal)
  const satNaks = naks27(satLon);
  const marsNaks = naks27(marsLon);
  const marsInLeo = marsLon >= 120 && marsLon < 150 ? 1 : 0;
  const satMarsDry =
    (DRY_MALEFIC_NAKS.has(satNaks) ? 1 : 0) +
    (DRY_MALEFIC_NAKS.has(marsNaks) || marsInLeo ? 1 : 0);

  const jupRad = jupLon * DEG2RAD;
  const venJupCos = Math.cos(norm180(jupLon - venLon) * DEG2RAD);

  const pad2 = (n: number) => String(n).padStart(2, '0');

  return {
    year,
    caitra_weekday: caitraWd,
    caitra_benefic_score: caitraBeneficScore,
    mesa_time_score: mesaTimeScore,
    mesa_weekday_benefic: mesaBenefic,
    samudra_cakra_score: samudraScore,
    makara_weekday_benefic: makaraBenefic,
    saptanadi_water_balance: Number(saptanadiBalance.toFixed(4)),
    mars_ahead_of_sun: marsAhead,
    jupiter_sidereal_sin: Number(Math.sin(jupRad).toFixed(4)),
    jupiter_sidereal_cos: Number(Math.cos(jupRad).toFixed(4)),
    saturn_mars_dry_naks: satMarsDry,
    venus_jupiter_sep_cos: Number(venJupCos.toFixed(4)),
    phalguna_rohini_yoga: phalgunaRohini,
    gs_karttika_purnima_score: gsKarttikaScore,
    gs_venus_combust_phalguna: gsVenusCombust,
    gs_five_sundays_caitra: gsFiveSundaysCaitra,
    gs_jyestha_pratipada_score: gsJyesthaScore,
    mesa_date_ist: `${mesaCalIST.year}-${pad2(mesaCalIST.month)}-${pad2(mesaCalIST.day)}`,
    caitra_date_ist: `${caitraCalIST.year}-${pad2(caitraCalIST.month)}-${pad2(caitraCalIST.day)}`,
    jupiter_naks_idx: naks27(jupLon),
    mars_in_leo_or_dry: marsInLeo || (DRY_MALEFIC_NAKS.has(marsNaks) ? 1 : 0),
  };
}

// ---------------- ML & Metrics Engine ----------------

function riskLabel(anomalyPct: number, threshold = 10.0): string {
  if (anomalyPct < -threshold) return 'Below normal';
  if (anomalyPct > threshold) return 'Above normal';
  return 'Near normal';
}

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
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  const w = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) sum -= M[i][j] * w[j];
    w[i] = Math.abs(M[i][i]) < 1e-12 ? 0 : sum / M[i][i];
  }
  return w;
}

interface RowXY {
  year: number;
  x: number[];
  y: number;
}

function fitPredictRidge(
  train: RowXY[],
  test: RowXY[],
  alpha = 10.0,
): number[] {
  const n = train.length;
  const d = train[0].x.length;
  const means = new Array<number>(d).fill(0);
  let yMean = 0;
  for (const r of train) {
    yMean += r.y;
    for (let j = 0; j < d; j++) means[j] += r.x[j];
  }
  yMean /= n;
  for (let j = 0; j < d; j++) means[j] /= n;

  const stds = new Array<number>(d).fill(0);
  for (const r of train) {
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
  for (const r of train) {
    const xs = r.x.map((v, j) => (v - means[j]) / stds[j]);
    const yc = r.y - yMean;
    for (let i = 0; i < d; i++) {
      Xty[i] += xs[i] * yc;
      for (let j = 0; j < d; j++) XtX[i][j] += xs[i] * xs[j];
    }
  }
  for (let i = 0; i < d; i++) XtX[i][i] += alpha;

  const coef = solveLinearSystem(XtX, Xty);
  return test.map((r) => {
    let pred = yMean;
    for (let j = 0; j < d; j++) {
      pred += coef[j] * ((r.x[j] - means[j]) / stds[j]);
    }
    return pred;
  });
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

function randn(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

interface TreeNode {
  leafValue?: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function buildCartTree(
  rows: RowXY[],
  depth: number,
  maxDepth: number,
  minSamplesLeaf: number,
): TreeNode {
  const meanY = rows.reduce((acc, r) => acc + r.y, 0) / rows.length;
  if (depth >= maxDepth || rows.length < minSamplesLeaf * 2) {
    return { leafValue: meanY };
  }
  const d = rows[0].x.length;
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
      const lc = i + 1;
      const rc = sorted.length - lc;
      if (lc < minSamplesLeaf || rc < minSamplesLeaf) continue;
      if (sorted[i].x[f] === sorted[i + 1].x[f]) continue;
      const rs = totalSum - leftSum;
      const rsq = totalSq - leftSq;
      const sse =
        leftSq - (leftSum * leftSum) / lc + (rsq - (rs * rs) / rc);
      if (sse < bestSse) {
        bestSse = sse;
        bestFeature = f;
        bestThreshold = 0.5 * (sorted[i].x[f] + sorted[i + 1].x[f]);
      }
    }
  }
  if (bestFeature === -1) return { leafValue: meanY };
  return {
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: buildCartTree(
      rows.filter((r) => r.x[bestFeature] <= bestThreshold),
      depth + 1,
      maxDepth,
      minSamplesLeaf,
    ),
    right: buildCartTree(
      rows.filter((r) => r.x[bestFeature] > bestThreshold),
      depth + 1,
      maxDepth,
      minSamplesLeaf,
    ),
  };
}

function predictTree(node: TreeNode, x: number[]): number {
  if (node.leafValue !== undefined) return node.leafValue;
  return x[node.featureIdx!] <= node.threshold!
    ? predictTree(node.left!, x)
    : predictTree(node.right!, x);
}

function fitPredictRF(
  train: RowXY[],
  test: RowXY[],
  nEstimators = 180,
  maxDepth = 4,
  minSamplesLeaf = 6,
  seed = 42,
): number[] {
  const rng = mulberry32(seed);
  const n = train.length;
  const preds = new Array<number>(test.length).fill(0);
  for (let t = 0; t < nEstimators; t++) {
    const sample: RowXY[] = new Array(n);
    for (let i = 0; i < n; i++) sample[i] = train[Math.floor(rng() * n)];
    const tree = buildCartTree(sample, 0, maxDepth, minSamplesLeaf);
    for (let j = 0; j < test.length; j++) preds[j] += predictTree(tree, test[j].x);
  }
  return preds.map((s) => s / nEstimators);
}

function computeMetrics(
  yTrue: number[],
  yPred: number[],
  refNormal: number,
) {
  const n = yTrue.length;
  let absSum = 0;
  let sqSum = 0;
  const actualLabels: string[] = [];
  const predLabels: string[] = [];
  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    actualLabels.push(riskLabel((yTrue[i] / refNormal - 1) * 100));
    predLabels.push(riskLabel((yPred[i] / refNormal - 1) * 100));
  }
  const mae = absSum / n;
  const rmse = Math.sqrt(sqSum / n);

  const presentClasses = Array.from(new Set(actualLabels));
  const allClasses = Array.from(new Set([...actualLabels, ...predLabels]));

  // sklearn balanced_accuracy_score: average recall over present true classes
  let recallSum = 0;
  for (const cls of presentClasses) {
    let tp = 0;
    let fn = 0;
    for (let i = 0; i < n; i++) {
      if (actualLabels[i] === cls) {
        if (predLabels[i] === cls) tp++;
        else fn++;
      }
    }
    recallSum += tp + fn > 0 ? tp / (tp + fn) : 0;
  }
  const balAcc = presentClasses.length > 0 ? recallSum / presentClasses.length : 0;

  // sklearn f1_score(average="macro", zero_division=0): average F1 over union of true & pred classes
  let f1Sum = 0;
  for (const cls of allClasses) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (let i = 0; i < n; i++) {
      if (actualLabels[i] === cls && predLabels[i] === cls) tp++;
      else if (actualLabels[i] !== cls && predLabels[i] === cls) fp++;
      else if (actualLabels[i] === cls && predLabels[i] !== cls) fn++;
    }
    const denom = 2 * tp + fp + fn;
    f1Sum += denom > 0 ? (2 * tp) / denom : 0;
  }
  const macroF1 = allClasses.length > 0 ? f1Sum / allClasses.length : 0;

  return {
    mae_mm: Number(mae.toFixed(3)),
    rmse_mm: Number(rmse.toFixed(3)),
    balanced_accuracy: Number(balAcc.toFixed(4)),
    macro_f1: Number(macroF1.toFixed(4)),
  };
}

// ---------------- Main Execution ----------------

const ASSETS_DIR = path.resolve(process.cwd(), 'public/assets/aistudio');

// 1. Compute 1871–2016 astronomical features
const astroByYear = new Map<number, AnnualAstroFeatures>();
const astroRows: AnnualAstroFeatures[] = [];
for (let y = 1871; y <= 2016; y++) {
  const rec = computeAnnualAstro(y);
  astroByYear.set(y, rec);
  astroRows.push(rec);
}

// Print astronomical sanity checks
for (const checkYear of [1900, 1950, 2002, 2016]) {
  const a = astroByYear.get(checkYear)!;
  console.log(
    `[Ephemeris check ${checkYear}] Meṣa=${a.mesa_date_ist}, Caitra=${a.caitra_date_ist} (wd=${a.caitra_weekday}), Saptanāḍī=${a.saptanadi_water_balance}, MarsAhead=${a.mars_ahead_of_sun}`,
  );
}

// 2. Load primary rainfall data & original baseline scores/predictions
const rainCsv = fs.readFileSync(
  path.join(ASSETS_DIR, 'rainfall_clean_mm_6b4ab5ac.csv'),
  'utf8',
);
const rainParsed = Papa.parse<Record<string, string>>(rainCsv, {
  header: true,
  skipEmptyLines: 'greedy',
}).data;

interface RainRow {
  region: string;
  year: number;
  JAN: number;
  FEB: number;
  MAR: number;
  APR: number;
  MAY: number;
  JJAS: number;
}

const rainData: RainRow[] = rainParsed
  .filter((r) => r.region && r.year)
  .map((r) => ({
    region: r.region.trim(),
    year: Number(r.year),
    JAN: Number(r.JAN),
    FEB: Number(r.FEB),
    MAR: Number(r.MAR),
    APR: Number(r.APR),
    MAY: Number(r.MAY),
    JJAS: Number(r.JJAS),
  }));

const origScoresCsv = fs.readFileSync(
  path.join(ASSETS_DIR, 'evaluation_by_region_0f8f9738.csv'),
  'utf8',
);
const origScores = Papa.parse<Record<string, string>>(origScoresCsv, {
  header: true,
  skipEmptyLines: 'greedy',
}).data.filter((r) => r.region && r.model);

const origPredsCsv = fs.readFileSync(
  path.join(ASSETS_DIR, 'holdout_predictions_c8a65e77.csv'),
  'utf8',
);
const origPreds = Papa.parse<Record<string, string>>(origPredsCsv, {
  header: true,
  skipEmptyLines: 'greedy',
}).data.filter((r) => r.region && r.year && r.model);

const REGIONS = [
  'All India',
  'Northwest India',
  'West Central India',
  'Northeast India',
  'Central Northeast India',
  'Peninsular India',
];

function astroVector(a: AnnualAstroFeatures): number[] {
  return [
    a.caitra_benefic_score,
    a.mesa_time_score,
    a.mesa_weekday_benefic,
    a.samudra_cakra_score,
    a.makara_weekday_benefic,
    a.saptanadi_water_balance,
    a.mars_ahead_of_sun,
    a.jupiter_sidereal_sin,
    a.jupiter_sidereal_cos,
    a.saturn_mars_dry_naks,
    a.venus_jupiter_sep_cos,
    a.phalguna_rohini_yoga,
    a.gs_karttika_purnima_score,
    a.gs_venus_combust_phalguna,
    a.gs_five_sundays_caitra,
    a.gs_jyestha_pratipada_score,
  ];
}

const N_ASTRO = 16;
const combinedScores: Record<string, string | number>[] = [];
const combinedPreds: Record<string, string | number>[] = [];

// Pre-copy exact original 4 models for zero drift against baseline paper/CSV
for (const s of origScores) {
  combinedScores.push({
    region: s.region.trim(),
    model: s.model.trim(),
    n_test_years: Number(s.n_test_years),
    mae_mm: Number(s.mae_mm),
    rmse_mm: Number(s.rmse_mm),
    balanced_accuracy: Number(s.balanced_accuracy),
    macro_f1: Number(s.macro_f1),
  });
}
for (const p of origPreds) {
  combinedPreds.push({
    region: p.region.trim(),
    year: Number(p.year),
    model: p.model.trim(),
    observed_mm: Number(p.observed_mm),
    predicted_mm: Number(p.predicted_mm),
    observed_anomaly_pct: Number(p.observed_anomaly_pct),
    predicted_anomaly_pct: Number(p.predicted_anomaly_pct),
    actual_class: p.actual_class.trim(),
    predicted_class: p.predicted_class.trim(),
    reference_mm: Number(p.reference_mm),
  });
}

for (const region of REGIONS) {
  const rows = rainData
    .filter((r) => r.region === region)
    .sort((a, b) => a.year - b.year);

  const refRows = rows.filter((r) => r.year >= 1871 && r.year <= 1995);
  const normal =
    refRows.reduce((acc, r) => acc + r.JJAS, 0) / refRows.length;

  // Build aligned feature matrices for 1874..2016
  const rainOnlyRows: RowXY[] = [];
  const astroOnlyRows: RowXY[] = [];
  const hybridRows: RowXY[] = [];

  for (let i = 3; i < rows.length; i++) {
    const r = rows[i];
    const astro = astroByYear.get(r.year)!;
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
    const xAstro = astroVector(astro);
    rainOnlyRows.push({ year: r.year, x: xRain, y: r.JJAS });
    astroOnlyRows.push({ year: r.year, x: xAstro, y: r.JJAS });
    hybridRows.push({ year: r.year, x: [...xRain, ...xAstro], y: r.JJAS });
  }

  // Verify Ridge ML matches original CSV to ~0.001 mm
  const trRain = rainOnlyRows.filter((r) => r.year <= 1995);
  const teRain = rainOnlyRows.filter((r) => r.year >= 1996 && r.year <= 2016);
  const checkRidgePred = fitPredictRidge(trRain, teRain, 10.0);
  const checkRidgeM = computeMetrics(
    teRain.map((r) => r.y),
    checkRidgePred,
    normal,
  );
  const origRidge = origScores.find(
    (s) => s.region.trim() === region && s.model.trim() === 'Ridge ML',
  );
  console.log(
    `[Verify Ridge ${region}] Computed MAE=${checkRidgeM.mae_mm} vs Original CSV=${origRidge?.mae_mm}`,
  );

  // Model A: Astro-Only Ridge
  const trAstro = astroOnlyRows.filter((r) => r.year <= 1995);
  const teAstro = astroOnlyRows.filter((r) => r.year >= 1996 && r.year <= 2016);
  const astroPreds = fitPredictRidge(trAstro, teAstro, 10.0);
  const astroMetrics = computeMetrics(
    teAstro.map((r) => r.y),
    astroPreds,
    normal,
  );

  // Model B: Ridge + Astro Hybrid
  const trHyb = hybridRows.filter((r) => r.year <= 1995);
  const teHyb = hybridRows.filter((r) => r.year >= 1996 && r.year <= 2016);
  const ridgeHybPreds = fitPredictRidge(trHyb, teHyb, 10.0);
  const ridgeHybMetrics = computeMetrics(
    teHyb.map((r) => r.y),
    ridgeHybPreds,
    normal,
  );

  // Model C: RF + Astro Hybrid
  const rfHybPreds = fitPredictRF(trHyb, teHyb, 180, 4, 6, 42);
  const rfHybMetrics = computeMetrics(
    teHyb.map((r) => r.y),
    rfHybPreds,
    normal,
  );

  // Model D: Ridge + Random Control (30 seeds averaged for unbiased control baseline)
  const SEED_COUNT = 30;
  let sumMae = 0;
  let sumRmse = 0;
  let sumBal = 0;
  let sumF1 = 0;
  const seedResults: { mae: number; preds: number[] }[] = [];

  for (let s = 0; s < SEED_COUNT; s++) {
    const rng = mulberry32(1000 + s * 97);
    const allRand = rainOnlyRows.map((row) => {
      const noise: number[] = [];
      for (let k = 0; k < N_ASTRO; k++) noise.push(randn(rng));
      return { year: row.year, x: [...row.x, ...noise], y: row.y };
    });
    const trCtrl = allRand.filter((r) => r.year <= 1995);
    const teCtrl = allRand.filter((r) => r.year >= 1996 && r.year <= 2016);
    const ctrlPreds = fitPredictRidge(trCtrl, teCtrl, 10.0);
    const m = computeMetrics(
      teCtrl.map((r) => r.y),
      ctrlPreds,
      normal,
    );
    sumMae += m.mae_mm;
    sumRmse += m.rmse_mm;
    sumBal += m.balanced_accuracy;
    sumF1 += m.macro_f1;
    seedResults.push({ mae: m.mae_mm, preds: ctrlPreds });
  }
  // Pick median-MAE seed for hindcast plot so plotted curve is representative
  seedResults.sort((a, b) => a.mae - b.mae);
  const medianCtrlPreds = seedResults[Math.floor(SEED_COUNT / 2)].preds;
  const randCtrlMetrics = {
    mae_mm: Number((sumMae / SEED_COUNT).toFixed(3)),
    rmse_mm: Number((sumRmse / SEED_COUNT).toFixed(3)),
    balanced_accuracy: Number((sumBal / SEED_COUNT).toFixed(4)),
    macro_f1: Number((sumF1 / SEED_COUNT).toFixed(4)),
  };

  const newEntries: {
    model: string;
    metrics: ReturnType<typeof computeMetrics>;
    preds: number[];
  }[] = [
    { model: 'Astro-Only Ridge', metrics: astroMetrics, preds: astroPreds },
    {
      model: 'Ridge + Astro Hybrid',
      metrics: ridgeHybMetrics,
      preds: ridgeHybPreds,
    },
    { model: 'RF + Astro Hybrid', metrics: rfHybMetrics, preds: rfHybPreds },
    {
      model: 'Ridge + Random Control',
      metrics: randCtrlMetrics,
      preds: medianCtrlPreds,
    },
  ];

  for (const item of newEntries) {
    combinedScores.push({
      region,
      model: item.model,
      n_test_years: teHyb.length,
      mae_mm: item.metrics.mae_mm,
      rmse_mm: item.metrics.rmse_mm,
      balanced_accuracy: item.metrics.balanced_accuracy,
      macro_f1: item.metrics.macro_f1,
    });
    for (let i = 0; i < teHyb.length; i++) {
      const obs = teHyb[i].y;
      const pred = item.preds[i];
      const obsAnom = (obs / normal - 1) * 100;
      const predAnom = (pred / normal - 1) * 100;
      combinedPreds.push({
        region,
        year: teHyb[i].year,
        model: item.model,
        observed_mm: Number(obs.toFixed(4)),
        predicted_mm: Number(pred.toFixed(4)),
        observed_anomaly_pct: Number(obsAnom.toFixed(4)),
        predicted_anomaly_pct: Number(predAnom.toFixed(4)),
        actual_class: riskLabel(obsAnom),
        predicted_class: riskLabel(predAnom),
        reference_mm: Number(normal.toFixed(6)),
      });
    }
  }
}

// ---------------- Rule-Level Statistical Audit (All India 1871–2016) ----------------

const allIndiaRain = rainData
  .filter((r) => r.region === 'All India')
  .sort((a, b) => a.year - b.year);
const allIndiaRef =
  allIndiaRain
    .filter((r) => r.year >= 1871 && r.year <= 1995)
    .reduce((acc, r) => acc + r.JJAS, 0) /
  allIndiaRain.filter((r) => r.year >= 1871 && r.year <= 1995).length;

const allIndiaSeries = allIndiaRain.map((r) => ({
  year: r.year,
  jjas: r.JJAS,
  anomPct: (r.JJAS / allIndiaRef - 1) * 100,
  astro: astroByYear.get(r.year)!,
}));

interface RuleHypothesis {
  id: string;
  source: string;
  verseRef: string;
  condition: string;
  claimedDirection: 'Wet (+)' | 'Dry (-)';
  predicate: (a: AnnualAstroFeatures) => boolean;
}

const RULE_HYPOTHESES: RuleHypothesis[] = [
  {
    id: 'KP-08 / KP-09',
    source: 'Kṛṣi Parāśara · Bṛhat Saṃhitā · Nārada · Narapati',
    verseRef: 'KP 44–45 · BS 19 · NM 3.2–3 · NJ SV 5',
    condition: 'Caitra Śukla Pratipadā on benefic weekday (Mon/Wed/Thu/Fri)',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.caitra_benefic_score === 1,
  },
  {
    id: 'KP-09 (Dry)',
    source: 'Kṛṣi Parāśara · Nāradīya Mayūracitra',
    verseRef: 'KP 45 · NM 3.2–3',
    condition: 'Caitra Śukla Pratipadā on Tuesday or Saturday (Mars/Saturn lord)',
    claimedDirection: 'Dry (-)',
    predicate: (a) => a.caitra_benefic_score === -1,
  },
  {
    id: 'KP-07',
    source: 'Kṛṣi Parāśara',
    verseRef: 'KP 43',
    condition: 'Phālguna Śukla 5–9 coincidence of Sun in Aquarius & Moon in Rohiṇī',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.phalguna_rohini_yoga === 1,
  },
  {
    id: 'KP-11',
    source: 'Kṛṣi Parāśara',
    verseRef: 'KP 53',
    condition: 'Meṣa Saṅkrānti (Aries ingress) occurs near midnight IST (21:00–03:00)',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.mesa_time_score === 1,
  },
  {
    id: 'NJ-023 (Samudra)',
    source: 'Narapati Jayacaryā Svarodaya',
    verseRef: 'Samudra 1–2',
    condition: 'Meṣa Saṅkrānti lunar nakṣatra falls in Samudra / Taṭa sector',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.samudra_cakra_score >= 0.5,
  },
  {
    id: 'NJ-023 (Parvata)',
    source: 'Narapati Jayacaryā Svarodaya',
    verseRef: 'Samudra 1–2',
    condition: 'Meṣa Saṅkrānti lunar nakṣatra falls in Parvata (mountain) sector',
    claimedDirection: 'Dry (-)',
    predicate: (a) => a.samudra_cakra_score === -1,
  },
  {
    id: 'NJ-003 / NJ-005',
    source: 'Narapati Jayacaryā Svarodaya',
    verseRef: 'SN 11–15, 27–28',
    condition: 'Saptanāḍī Cakra on 31 May: majority planets in northern watery nāḍīs (Nīra/Jala/Amṛta)',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.saptanadi_water_balance > 0,
  },
  {
    id: 'KP-18 / NJ-022',
    source: 'Kṛṣi Parāśara · Narapati Jayacaryā · Bṛhat Saṃhitā',
    verseRef: 'KP 75–78 · NJ SN 33 · BS 9.41',
    condition: 'Mars ahead of Sun (0°–90° sidereal elongation) on 31 May',
    claimedDirection: 'Dry (-)',
    predicate: (a) => a.mars_ahead_of_sun === 1,
  },
  {
    id: 'KP-18 / NM-006',
    source: 'Kṛṣi Parāśara · Nāradīya Mayūracitra · Bṛhat Saṃhitā',
    verseRef: 'KP 75–78 · NM 2.6–9 · BS Ch. 6/10',
    condition: 'Saturn or Mars in dry/malefic nakṣatra (Rohiṇī/Ārdrā/Maghā/Svāti/Mūla/Dhaniṣṭhā) or Mars in Leo on 31 May',
    claimedDirection: 'Dry (-)',
    predicate: (a) => a.saturn_mars_dry_naks >= 1,
  },
  {
    id: 'NM-12.14',
    source: 'Nāradīya Mayūracitra',
    verseRef: 'NM 12.14–16 · 14.9',
    condition: 'Makara Saṅkrānti (Pauṣa ingress) falls on a benefic weekday (Mon/Wed/Thu/Fri)',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.makara_weekday_benefic === 1,
  },
  {
    id: 'BS-Ch.8',
    source: 'Bṛhat Saṃhitā (Varāhamihira)',
    verseRef: 'BS 8.2, 8.25–50',
    condition: 'Jupiter in northern watery half of sidereal zodiac (0°–180° on 31 May)',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.jupiter_sidereal_sin >= 0,
  },
  {
    id: 'BS-9.37 / NJ-JP8',
    source: 'Bṛhat Saṃhitā · Narapati Jayacaryā',
    verseRef: 'BS 9.37 · NJ JP 8',
    condition: 'Jupiter and Venus near sidereal opposition (>120° separation) on 31 May',
    claimedDirection: 'Dry (-)',
    predicate: (a) => a.venus_jupiter_sep_cos < -0.5,
  },
  {
    id: 'GS-004',
    source: 'Gārgī Saṃhitā (Pariśiṣṭa)',
    verseRef: 'GS 11, 13–14',
    condition: 'Prior Kārttika Pūrṇimā joined with Kṛttikā nakṣatra (Puṣyabandha)',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.gs_karttika_purnima_score === 1,
  },
  {
    id: 'GS-064',
    source: 'Gārgī Saṃhitā (Pariśiṣṭa)',
    verseRef: 'GS 122',
    condition: 'Venus helical setting / combust (<10° from Sun) during Phālguna',
    claimedDirection: 'Dry (-)',
    predicate: (a) => a.gs_venus_combust_phalguna === 1,
  },
  {
    id: 'GS-071',
    source: 'Gārgī Saṃhitā (Pariśiṣṭa)',
    verseRef: 'GS 133–134',
    condition: 'Five Sundays falling within the Caitra lunar month',
    claimedDirection: 'Dry (-)',
    predicate: (a) => a.gs_five_sundays_caitra === 1,
  },
  {
    id: 'GS-080',
    source: 'Gārgī Saṃhitā (Pariśiṣṭa)',
    verseRef: 'GS 171–174',
    condition: 'Jyeṣṭha Kṛṣṇa Pratipadā on Monday, Thursday, or Friday (benefic)',
    claimedDirection: 'Wet (+)',
    predicate: (a) => a.gs_jyestha_pratipada_score === 1,
  },
];

function permutationPValue(
  anoms: number[],
  flags: boolean[],
  nPerm = 10000,
  seed = 2026,
): { diffPct: number; pVal: number; meanActive: number; meanInactive: number } {
  const n = anoms.length;
  let sumA = 0;
  let cntA = 0;
  let sumI = 0;
  let cntI = 0;
  for (let i = 0; i < n; i++) {
    if (flags[i]) {
      sumA += anoms[i];
      cntA++;
    } else {
      sumI += anoms[i];
      cntI++;
    }
  }
  const meanA = cntA > 0 ? sumA / cntA : 0;
  const meanI = cntI > 0 ? sumI / cntI : 0;
  const obsDiff = meanA - meanI;
  if (cntA === 0 || cntI === 0) {
    return { diffPct: 0, pVal: 1.0, meanActive: meanA, meanInactive: meanI };
  }

  const rng = mulberry32(seed);
  const totalSum = sumA + sumI;
  const indices = Array.from({ length: n }, (_, i) => i);
  let extreme = 0;

  for (let p = 0; p < nPerm; p++) {
    // Partial Fisher-Yates to draw cntA indices
    let sA = 0;
    for (let k = 0; k < cntA; k++) {
      const j = k + Math.floor(rng() * (n - k));
      const tmp = indices[k];
      indices[k] = indices[j];
      indices[j] = tmp;
      sA += anoms[indices[k]];
    }
    const permDiff = sA / cntA - (totalSum - sA) / cntI;
    if (Math.abs(permDiff) >= Math.abs(obsDiff) - 1e-12) extreme++;
  }

  return {
    diffPct: obsDiff,
    pVal: (extreme + 1) / (nPerm + 1),
    meanActive: meanA,
    meanInactive: meanI,
  };
}

const rawAudit = RULE_HYPOTHESES.map((h, idx) => {
  const fullAnoms = allIndiaSeries.map((r) => r.anomPct);
  const fullFlags = allIndiaSeries.map((r) => h.predicate(r.astro));
  const fullTest = permutationPValue(fullAnoms, fullFlags, 10000, 3000 + idx);

  const holdSeries = allIndiaSeries.filter(
    (r) => r.year >= 1996 && r.year <= 2016,
  );
  const holdActive = holdSeries.filter((r) => h.predicate(r.astro));
  const holdInactive = holdSeries.filter((r) => !h.predicate(r.astro));
  const holdDiffPct =
    holdActive.length > 0 && holdInactive.length > 0
      ? holdActive.reduce((s, r) => s + r.anomPct, 0) / holdActive.length -
        holdInactive.reduce((s, r) => s + r.anomPct, 0) / holdInactive.length
      : 0;

  const nActive = fullFlags.filter(Boolean).length;
  const nInactive = fullFlags.length - nActive;
  const expectedSign = h.claimedDirection === 'Wet (+)' ? 1 : -1;
  const signMatchFull =
    (fullTest.diffPct >= 0 ? 1 : -1) === expectedSign ? 'Matches' : 'Opposite';
  const signMatchHoldout =
    holdActive.length === 0 || holdInactive.length === 0
      ? 'Insufficient n'
      : (holdDiffPct >= 0 ? 1 : -1) === expectedSign
        ? 'Matches'
        : 'Opposite';

  return {
    rule_id: h.id,
    source_texts: h.source,
    verse_ref: h.verseRef,
    condition: h.condition,
    claimed_direction: h.claimedDirection,
    n_active: nActive,
    n_inactive: nInactive,
    mean_anom_active_pct: Number(fullTest.meanActive.toFixed(2)),
    mean_anom_inactive_pct: Number(fullTest.meanInactive.toFixed(2)),
    diff_pct: Number(fullTest.diffPct.toFixed(2)),
    diff_mm: Number(((fullTest.diffPct / 100) * allIndiaRef).toFixed(1)),
    p_value: Number(fullTest.pVal.toFixed(4)),
    fdr_q_value: 1.0,
    holdout_diff_pct: Number(holdDiffPct.toFixed(2)),
    sign_match_full: signMatchFull,
    sign_match_holdout: signMatchHoldout,
    verdict: '',
  };
});

// Benjamini-Hochberg FDR correction across all tested rules
const m = rawAudit.length;
const order = rawAudit.map((r, i) => ({ i, p: r.p_value })).sort((a, b) => a.p - b.p);
const qVals = new Array<number>(m).fill(1);
let minQ = 1.0;
for (let rank = m; rank >= 1; rank--) {
  const idx = order[rank - 1].i;
  const q = Math.min(minQ, (order[rank - 1].p * m) / rank);
  minQ = q;
  qVals[idx] = Number(Math.min(1, q).toFixed(4));
}

for (let i = 0; i < m; i++) {
  rawAudit[i].fdr_q_value = qVals[i];
  rawAudit[i].verdict =
    rawAudit[i].fdr_q_value < 0.05
      ? 'Statistically significant (FDR < 0.05)'
      : rawAudit[i].p_value < 0.05
        ? 'Nominal p < 0.05 only; not significant after FDR'
        : 'Not statistically significant (null not rejected)';
}

// Write output CSVs
fs.writeFileSync(
  path.join(ASSETS_DIR, 'astro_ablation_scores.csv'),
  Papa.unparse(combinedScores) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'astro_ablation_predictions.csv'),
  Papa.unparse(combinedPreds) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'astro_rule_audit.csv'),
  Papa.unparse(rawAudit) + '\n',
  'utf8',
);
fs.writeFileSync(
  path.join(ASSETS_DIR, 'astro_features_1871_2016.csv'),
  Papa.unparse(astroRows) + '\n',
  'utf8',
);

console.log('\n=== HOLDOUT ABLATION SUMMARY (1996–2016, MAE in mm) ===');
for (const region of REGIONS) {
  const rScores = combinedScores.filter((s) => s.region === region);
  const byName = Object.fromEntries(rScores.map((s) => [s.model, s.mae_mm]));
  console.log(
    `${region.padEnd(24)} | Clim=${byName['Climatology']} | Ridge=${byName['Ridge ML']} | AstroOnly=${byName['Astro-Only Ridge']} | Ridge+Astro=${byName['Ridge + Astro Hybrid']} | RF=${byName['Random Forest ML']} | RF+Astro=${byName['RF + Astro Hybrid']} | RandCtrl=${byName['Ridge + Random Control']}`,
  );
}

console.log('\n=== RULE-LEVEL PERMUTATION AUDIT (All India 1871–2016) ===');
for (const r of rawAudit) {
  console.log(
    `${r.rule_id.padEnd(18)} | n=${r.n_active}/${r.n_inactive} | diff=${r.diff_pct >= 0 ? '+' : ''}${r.diff_pct}% (${r.diff_mm} mm) | p=${r.p_value} | q(FDR)=${r.fdr_q_value} | holdout=${r.holdout_diff_pct >= 0 ? '+' : ''}${r.holdout_diff_pct}% | ${r.verdict}`,
  );
}
