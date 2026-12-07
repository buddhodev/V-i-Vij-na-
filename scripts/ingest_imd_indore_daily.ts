/**
 * Ingest 8 Official IMD NDCQ-2026-08-096 Daily Station Rainfall CSVs (Indore District, MP, 2020–2025)
 * and run Daily-Scale Astronomical Hypothesis Testing (610 JJAS monsoon days, 2020–2024).
 *
 * Strict Source Integrity:
 *  - Every uploaded file is parsed verbatim and audited; empty (MANPUR TAPPA: 0 rows)
 *    and partial (HATOD: Jul–Dec 2023 only) files are explicitly logged and never fabricated.
 *  - Outputs in public/assets/aistudio/:
 *      1. imd_indore_station_audit.csv
 *      2. imd_indore_annual_summary.csv
 *      3. imd_indore_daily_composite.csv
 *      4. imd_indore_daily_astro_tests.csv
 *      5. imd_indore_solar_naksatra_rain.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

interface StationFileSpec {
  filename: string;
  shortName: string;
}

const STATION_FILES: StationFileSpec[] = [
  {
    filename: 'GAUTAMPURA__REV__RAINFALL_DAILY_NDCQ-2026-08-096_4d59072a.csv',
    shortName: 'GAUTAMPURA (REV)',
  },
  {
    filename: 'DEPALPUR__REV__RAINFALL_DAILY_NDCQ-2026-08-096_7cde160a.csv',
    shortName: 'DEPALPUR (REV)',
  },
  {
    filename: 'MHOW__REV__RAINFALL_DAILY_NDCQ-2026-08-096_d8b286ca.csv',
    shortName: 'MHOW (REV)',
  },
  {
    filename: 'SANWER__REV__RAINFALL_DAILY_NDCQ-2026-08-096_d88949e3.csv',
    shortName: 'SANWER (REV)',
  },
  {
    filename: 'INDORE__OBSY__RAINFALL_DAILY_NDCQ-2026-08-096_bffaacd0.csv',
    shortName: 'INDORE (OBSY)',
  },
  {
    filename: 'INDORE__AWS__RAINFALL_DAILY_NDCQ-2026-08-096_46a97e8b.csv',
    shortName: 'INDORE (AWS)',
  },
  {
    filename: 'HATOD_RAINFALL_DAILY_NDCQ-2026-08-096_387c6b09.csv',
    shortName: 'HATOD',
  },
  {
    filename: 'MANPUR_TAPPA__RAINFALL_DAILY_NDCQ-2026-08-096_bc65d143.csv',
    shortName: 'MANPUR (TAPPA)',
  },
];

interface DailyObs {
  station: string;
  stationId: string;
  isoDate: string; // YYYY-MM-DD
  year: number;
  month: number;
  day: number;
  doy: number;
  rainMm: number;
}

interface ParsedStation {
  station: string;
  stationId: string;
  latDeg: number;
  lonDeg: number;
  filename: string;
  rows: DailyObs[];
}

const DEG2RAD = Math.PI / 180;
const IAU_P_DEG_YR = 50.28796195 / 3600;
const LAHIRI_J2000 = 23.857092;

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

function lahiriAyanamsa(jd: number): number {
  const yr = 2000 + (jd - 2451545.0) / 365.25;
  const T = (yr - 2000) / 100;
  return LAHIRI_J2000 + IAU_P_DEG_YR * (yr - 2000) + (1.1054348 / 3600) * T * T;
}

function sunTropicalLon(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T) * DEG2RAD;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * M) +
    0.000289 * Math.sin(3 * M);
  const omega = (125.04 - 1934.136 * T) * DEG2RAD;
  return norm360(L0 + C - 0.00569 - 0.00478 * Math.sin(omega));
}

function moonTropicalLon(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
  const D =
    norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T) * DEG2RAD;
  const M =
    norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T) * DEG2RAD;
  const Mp =
    norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T) * DEG2RAD;
  const F =
    norm360(93.272095 + 483202.0175233 * T - 0.0036539 * T * T) * DEG2RAD;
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

const NAKSATRA_NAMES = [
  'Aśvinī',
  'Bharaṇī',
  'Kṛttikā',
  'Rohiṇī',
  'Mṛgaśiras',
  'Ārdrā',
  'Punarvasu',
  'Puṣya',
  'Āśleṣā',
  'Maghā',
  'Pūrva Phalgunī',
  'Uttara Phalgunī',
  'Hasta',
  'Citrā',
  'Svātī',
  'Viśākhā',
  'Anurādhā',
  'Jyeṣṭhā',
  'Mūla',
  'Pūrvāṣāḍhā',
  'Uttarāṣāḍhā',
  'Śravaṇa',
  'Dhaniṣṭhā',
  'Śatabhiṣaj',
  'Pūrva Bhādrapadā',
  'Uttara Bhādrapadā',
  'Revatī',
];

// Saptanāḍī cakra watery vs dry nakṣatras (0-indexed)
const WATER_NAKS = new Set([1, 2, 3, 7, 11, 15, 19, 23, 26]);
const DRY_NAKS = new Set([0, 4, 8, 12, 16, 20, 24]);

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

function dayOfYear(year: number, month: number, day: number): number {
  const start = Date.UTC(year, 0, 1);
  const cur = Date.UTC(year, month - 1, day);
  return Math.floor((cur - start) / 86400000) + 1;
}

function parseNdcqFile(filePath: string, spec: StationFileSpec): ParsedStation {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  let station = spec.shortName;
  let latDeg = 0;
  let lonDeg = 0;
  let stationId = '';
  const rows: DailyObs[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('STATION')) {
      const m = line.match(/STATION\s*:\s*(.+)/i);
      if (m) station = m[1].replace(/,+$/g, '').trim();
      continue;
    }
    if (line.startsWith('LATITUDE')) {
      const m = line.match(/(\d+(?:\.\d+)?)/);
      if (m) latDeg = Number(m[1]);
      continue;
    }
    if (line.startsWith('LONGITUDE')) {
      const m = line.match(/(\d+(?:\.\d+)?)/);
      if (m) lonDeg = Number(m[1]);
      continue;
    }
    // Data row: SL.#,STATION ID, DD-MM-YYYY, RAINFALL (MM)
    const parts = line.split(',').map((s) => s.trim());
    if (parts.length < 4 || !/^\d+$/.test(parts[0])) continue;
    const dateMatch = parts[2].match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!dateMatch) continue;
    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const year = Number(dateMatch[3]);
    const rainMm = Number(parts[3]);
    if (!Number.isFinite(rainMm)) continue;
    if (!stationId) stationId = parts[1];
    rows.push({
      station,
      stationId: parts[1],
      isoDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      year,
      month,
      day,
      doy: dayOfYear(year, month, day),
      rainMm,
    });
  }

  return { station, stationId, latDeg, lonDeg, filename: spec.filename, rows };
}

function bhFdr(pValues: number[]): number[] {
  const m = pValues.length;
  const idx = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m);
  let prev = 1;
  for (let k = m - 1; k >= 0; k--) {
    const val = Math.min(prev, Math.min(1, (idx[k].p * m) / (k + 1)));
    q[idx[k].i] = val;
    prev = val;
  }
  return q;
}

function main() {
  const dataDir = path.resolve(process.cwd(), 'public/assets/aistudio');
  const parsedStations = STATION_FILES.map((spec) =>
    parseNdcqFile(path.join(dataDir, spec.filename), spec),
  );

  // 1. Station Audit CSV
  const auditRows: Record<string, string | number>[] = [];
  for (const st of parsedStations) {
    const nDays = st.rows.length;
    if (nDays === 0) {
      auditRows.push({
        station: st.station,
        station_id: st.stationId || 'NONE',
        lat_deg: st.latDeg.toFixed(4),
        lon_deg: st.lonDeg.toFixed(4),
        status: 'EMPTY — 0 RECORDS IN FILE',
        start_date: '—',
        end_date: '—',
        n_days: 0,
        full_jjas_years: 0,
        mean_jjas_mm: '',
        rainy_days_ge2_5mm: 0,
        heavy_days_ge64_5mm: 0,
        peak_day_mm: '',
        peak_day_date: '—',
      });
      continue;
    }

    const sorted = [...st.rows].sort((a, b) => a.isoDate.localeCompare(b.isoDate));
    const jjasByYear = new Map<number, { days: number; sum: number }>();
    let rainyDays = 0;
    let heavyDays = 0;
    let peak = sorted[0];

    for (const r of sorted) {
      if (r.rainMm >= 2.5) rainyDays++;
      if (r.rainMm >= 64.5) heavyDays++;
      if (r.rainMm > peak.rainMm) peak = r;
      if (r.month >= 6 && r.month <= 9) {
        const cur = jjasByYear.get(r.year) ?? { days: 0, sum: 0 };
        cur.days += 1;
        cur.sum += r.rainMm;
        jjasByYear.set(r.year, cur);
      }
    }

    const completeJjas = Array.from(jjasByYear.entries()).filter(
      ([, v]) => v.days >= 120,
    );
    const meanJjas =
      completeJjas.length > 0
        ? completeJjas.reduce((s, [, v]) => s + v.sum, 0) / completeJjas.length
        : null;

    const status =
      completeJjas.length === 0
        ? 'PARTIAL SEASON (JUN MISSING)'
        : completeJjas.length >= 5
          ? 'COMPLETE (5 JJAS YRS)'
          : `ACTIVE (${completeJjas.length} FULL JJAS YRS)`;

    auditRows.push({
      station: st.station,
      station_id: st.stationId,
      lat_deg: st.latDeg.toFixed(4),
      lon_deg: st.lonDeg.toFixed(4),
      status,
      start_date: sorted[0].isoDate,
      end_date: sorted[sorted.length - 1].isoDate,
      n_days: nDays,
      full_jjas_years: completeJjas.length,
      mean_jjas_mm: meanJjas !== null ? meanJjas.toFixed(1) : '',
      rainy_days_ge2_5mm: rainyDays,
      heavy_days_ge64_5mm: heavyDays,
      peak_day_mm: peak.rainMm.toFixed(1),
      peak_day_date: peak.isoDate,
    });
  }

  fs.writeFileSync(
    path.join(dataDir, 'imd_indore_station_audit.csv'),
    Papa.unparse(auditRows),
  );

  // 2. Build Indore District Daily Composite (2020-01-01 to 2025-05-31)
  const byDate = new Map<
    string,
    {
      year: number;
      month: number;
      day: number;
      doy: number;
      vals: number[];
      byStation: Record<string, number>;
    }
  >();

  for (const st of parsedStations) {
    for (const r of st.rows) {
      let entry = byDate.get(r.isoDate);
      if (!entry) {
        entry = {
          year: r.year,
          month: r.month,
          day: r.day,
          doy: r.doy,
          vals: [],
          byStation: {},
        };
        byDate.set(r.isoDate, entry);
      }
      entry.vals.push(r.rainMm);
      entry.byStation[st.station] = r.rainMm;
    }
  }

  const dailyComposite = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([isoDate, d]) => {
      const meanMm = d.vals.reduce((s, v) => s + v, 0) / d.vals.length;
      const maxMm = Math.max(...d.vals);
      // Astronomical state at 08:30 IST (03:00 UTC) — standard IMD 24-h rainfall observation time
      const jd = toJD(d.year, d.month, d.day) + 3 / 24;
      const ayan = lahiriAyanamsa(jd);
      const sunSid = norm360(sunTropicalLon(jd) - ayan);
      const moonSid = norm360(moonTropicalLon(jd) - ayan);
      const elong = norm360(moonTropicalLon(jd) - sunTropicalLon(jd));
      const sunNk = Math.floor(sunSid / (360 / 27));
      const moonNk = Math.floor(moonSid / (360 / 27));
      const tithi = Math.floor(elong / 12) + 1; // 1..30 (1..15 Shukla, 16..30 Krishna)
      const weekday = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay(); // 0=Sun..6=Sat

      return {
        date: isoDate,
        year: d.year,
        month: d.month,
        day: d.day,
        doy: d.doy,
        n_stations: d.vals.length,
        district_mean_mm: Number(meanMm.toFixed(2)),
        district_max_mm: Number(maxMm.toFixed(1)),
        rainy_day: meanMm >= 2.5 ? 1 : 0,
        sun_naks_idx: sunNk,
        sun_naks: NAKSATRA_NAMES[sunNk],
        moon_naks_idx: moonNk,
        moon_naks: NAKSATRA_NAMES[moonNk],
        tithi,
        paksa: tithi <= 15 ? 'Śukla' : 'Kṛṣṇa',
        weekday,
      };
    });

  fs.writeFileSync(
    path.join(dataDir, 'imd_indore_daily_composite.csv'),
    Papa.unparse(dailyComposite),
  );

  // 3. Annual / JJAS Summary (2020–2025) including local Indore onset date
  const annualRows: Record<string, string | number>[] = [];
  for (const yr of [2020, 2021, 2022, 2023, 2024, 2025]) {
    const yrDays = dailyComposite.filter((d) => d.year === yr);
    const mamDays = yrDays.filter((d) => d.month >= 3 && d.month <= 5);
    const jjasDays = yrDays.filter((d) => d.month >= 6 && d.month <= 9);
    const mamMm = mamDays.reduce((s, d) => s + d.district_mean_mm, 0);
    const jjasMm = jjasDays.reduce((s, d) => s + d.district_mean_mm, 0);
    const annMm = yrDays.reduce((s, d) => s + d.district_mean_mm, 0);
    const jjasRainy = jjasDays.filter((d) => d.district_mean_mm >= 2.5).length;
    const jjasHeavy = jjasDays.filter((d) => d.district_mean_mm >= 64.5).length;

    // Local Indore district onset proxy: first day in June/July with district_mean >= 2.5 mm AND 3-day rolling sum >= 15 mm
    let localOnsetDate = '—';
    let localOnsetDoy: number | string = '';
    for (let i = 0; i < jjasDays.length; i++) {
      const sum3 =
        jjasDays[i].district_mean_mm +
        (jjasDays[i + 1]?.district_mean_mm ?? 0) +
        (jjasDays[i + 2]?.district_mean_mm ?? 0);
      if (jjasDays[i].district_mean_mm >= 2.5 && sum3 >= 15) {
        localOnsetDate = jjasDays[i].date;
        localOnsetDoy = jjasDays[i].doy;
        break;
      }
    }

    const peakDay =
      jjasDays.length > 0
        ? jjasDays.reduce((best, cur) =>
            cur.district_mean_mm > best.district_mean_mm ? cur : best,
          )
        : null;

    annualRows.push({
      year: yr,
      coverage: yr === 2025 ? 'Jan–May only (pre-monsoon)' : 'Full year (Jan–Dec)',
      active_stations_max: Math.max(...yrDays.map((d) => d.n_stations)),
      mam_mm: mamMm.toFixed(1),
      jjas_mm: jjasDays.length >= 120 ? jjasMm.toFixed(1) : '',
      annual_mm: yr === 2025 ? '' : annMm.toFixed(1),
      jjas_rainy_days: jjasDays.length >= 120 ? jjasRainy : '',
      jjas_heavy_days: jjasDays.length >= 120 ? jjasHeavy : '',
      local_indore_onset_date: localOnsetDate,
      local_indore_onset_doy: localOnsetDoy,
      peak_jjas_day_mm: peakDay ? peakDay.district_mean_mm.toFixed(1) : '',
      peak_jjas_day_date: peakDay ? peakDay.date : '—',
    });
  }

  fs.writeFileSync(
    path.join(dataDir, 'imd_indore_annual_summary.csv'),
    Papa.unparse(annualRows),
  );

  // 4. Daily-Scale Astronomical Hypothesis Tests across all 610 JJAS Monsoon Days (2020–2024)
  // Using 7-day circular block bootstrap (10,000 reps) to preserve synoptic multi-day rain-spell persistence!
  const jjasPool = dailyComposite.filter(
    (d) => d.year >= 2020 && d.year <= 2024 && d.month >= 6 && d.month <= 9,
  );
  const nJjas = jjasPool.length; // 5 * 122 = 610 days

  interface DailyAstroTestSpec {
    test_id: string;
    hypothesis: string;
    source_basis: string;
    claimed_direction: 'Wetter (+)' | 'Drier (−)';
    activeFn: (d: (typeof jjasPool)[number]) => 0 | 1;
  }

  const dailyTests: DailyAstroTestSpec[] = [
    {
      test_id: 'DAY-01',
      hypothesis: 'Moon in Saptanāḍī Watery Nakṣatras (Bharaṇī, Kṛttikā, Rohiṇī, Puṣya, U.Phalgunī, Viśākhā, P.Āṣāḍhā, Śatabhiṣaj, Revatī)',
      source_basis: 'Narapati Jayacaryā · Nāradīya Mayūracitra (Saptanāḍī Cakra)',
      claimed_direction: 'Wetter (+)',
      activeFn: (d) => (WATER_NAKS.has(d.moon_naks_idx) ? 1 : 0),
    },
    {
      test_id: 'DAY-02',
      hypothesis: 'Moon in Saptanāḍī Dry/Windy Nakṣatras (Aśvinī, Mṛgaśiras, Āśleṣā, Hasta, Anurādhā, U.Āṣāḍhā, P.Bhādrapadā)',
      source_basis: 'Narapati Jayacaryā · Nāradīya Mayūracitra (Saptanāḍī Cakra)',
      claimed_direction: 'Drier (−)',
      activeFn: (d) => (DRY_NAKS.has(d.moon_naks_idx) ? 1 : 0),
    },
    {
      test_id: 'DAY-03',
      hypothesis: 'Waxing Lunar Fortnight — Śukla Pakṣa (Tithis 1–15) vs. Kṛṣṇa Pakṣa (Tithis 16–30)',
      source_basis: 'Bṛhat Saṃhitā · Meghamālā · Kādambinī (Pakṣa moisture clauses)',
      claimed_direction: 'Wetter (+)',
      activeFn: (d) => (d.tithi <= 15 ? 1 : 0),
    },
    {
      test_id: 'DAY-04',
      hypothesis: 'Full Moon Window — Pūrṇimā ± 1 day (Tithis 14, 15, 16)',
      source_basis: 'Gārgī Saṃhitā · Meghamahodaya (Pūrṇimā parvan rain)',
      claimed_direction: 'Wetter (+)',
      activeFn: (d) => (d.tithi >= 14 && d.tithi <= 16 ? 1 : 0),
    },
    {
      test_id: 'DAY-05',
      hypothesis: 'New Moon Window — Amāvāsyā ± 1 day (Tithis 29, 30, 1)',
      source_basis: 'Meghamālā · Rājasthānī Proverbs (Amāvāsyā parvan rain)',
      claimed_direction: 'Wetter (+)',
      activeFn: (d) => (d.tithi === 29 || d.tithi === 30 || d.tithi === 1 ? 1 : 0),
    },
    {
      test_id: 'DAY-06',
      hypothesis: 'Benefic Weekday (Mon / Wed / Thu / Fri) vs. Malefic Weekday (Sun / Tue / Sat)',
      source_basis: 'Kṛṣi Parāśara · Kādambinī (Vāra rainfall rules)',
      claimed_direction: 'Wetter (+)',
      activeFn: (d) =>
        d.weekday === 1 || d.weekday === 3 || d.weekday === 4 || d.weekday === 5
          ? 1
          : 0,
    },
    {
      test_id: 'DAY-07',
      hypothesis: 'Sun–Moon Nakṣatra Strī–Purūṣa / Watery Pairing (Moon in Rohiṇī, Ārdrā, Puṣya, Āśleṣā, Hasta, Svātī)',
      source_basis: 'Bṛhat Saṃhitā · Rājasthānī Proverbs (Classical rain nakṣatras)',
      claimed_direction: 'Wetter (+)',
      activeFn: (d) =>
        d.moon_naks_idx === 3 ||
        d.moon_naks_idx === 5 ||
        d.moon_naks_idx === 7 ||
        d.moon_naks_idx === 8 ||
        d.moon_naks_idx === 12 ||
        d.moon_naks_idx === 14
          ? 1
          : 0,
    },
  ];

  const B = 10000;
  const BLOCK_L = 7; // 7-day contiguous blocks preserve synoptic monsoon spell autocorrelation
  const rawTestResults: Array<{
    spec: DailyAstroTestSpec;
    nAct: number;
    nInact: number;
    meanActMm: number;
    meanInactMm: number;
    diffMm: number;
    rainyRateActPct: number;
    rainyRateInactPct: number;
    diffRainyPct: number;
    bootCiLowMm: number;
    bootCiHighMm: number;
    blockBootP: number;
  }> = [];

  for (let tIdx = 0; tIdx < dailyTests.length; tIdx++) {
    const spec = dailyTests[tIdx];
    const act = jjasPool.map((d) => spec.activeFn(d));
    const rain = jjasPool.map((d) => d.district_mean_mm);
    const rainy = jjasPool.map((d) => d.rainy_day);

    const calcDiff = (aArr: number[], rArr: number[]) => {
      let s1 = 0,
        c1 = 0,
        s0 = 0,
        c0 = 0;
      for (let i = 0; i < aArr.length; i++) {
        if (aArr[i] === 1) {
          s1 += rArr[i];
          c1++;
        } else {
          s0 += rArr[i];
          c0++;
        }
      }
      return {
        c1,
        c0,
        m1: c1 > 0 ? s1 / c1 : 0,
        m0: c0 > 0 ? s0 / c0 : 0,
        diff: (c1 > 0 ? s1 / c1 : 0) - (c0 > 0 ? s0 / c0 : 0),
      };
    };

    const obsRain = calcDiff(act, rain);
    const obsRainy = calcDiff(act, rainy);

    // 7-day circular block bootstrap CI for mean daily rainfall difference
    const rng = makeRng(77001 + tIdx * 313);
    const bootDiffs = new Float64Array(B);
    const bAct = new Array<number>(nJjas);
    const bRain = new Array<number>(nJjas);

    for (let b = 0; b < B; b++) {
      let idx = 0;
      while (idx < nJjas) {
        const start = Math.floor(rng() * nJjas);
        for (let k = 0; k < BLOCK_L && idx < nJjas; k++) {
          const pos = (start + k) % nJjas;
          bAct[idx] = act[pos];
          bRain[idx] = rain[pos];
          idx++;
        }
      }
      bootDiffs[b] = calcDiff(bAct, bRain).diff;
    }
    bootDiffs.sort();
    const ciLow = bootDiffs[Math.floor(0.025 * B)];
    const ciHigh = bootDiffs[Math.floor(0.975 * B)];

    // Circular block-shift null test (shifts rainfall array circularly against astronomical calendar, preserving BOTH calendars' exact autocorrelation!)
    const rngShift = makeRng(88001 + tIdx * 571);
    let geAbs = 0;
    const obsAbs = Math.abs(obsRain.diff);
    for (let b = 0; b < B; b++) {
      // Shift by random offset >= 7 days
      const shift = 7 + Math.floor(rngShift() * (nJjas - 14));
      let s1 = 0,
        c1 = 0,
        s0 = 0,
        c0 = 0;
      for (let i = 0; i < nJjas; i++) {
        const rv = rain[(i + shift) % nJjas];
        if (act[i] === 1) {
          s1 += rv;
          c1++;
        } else {
          s0 += rv;
          c0++;
        }
      }
      const dShift = (c1 > 0 ? s1 / c1 : 0) - (c0 > 0 ? s0 / c0 : 0);
      if (Math.abs(dShift) >= obsAbs - 1e-12) geAbs++;
    }
    const blockP = (1 + geAbs) / (1 + B);

    rawTestResults.push({
      spec,
      nAct: obsRain.c1,
      nInact: obsRain.c0,
      meanActMm: obsRain.m1,
      meanInactMm: obsRain.m0,
      diffMm: obsRain.diff,
      rainyRateActPct: obsRainy.m1 * 100,
      rainyRateInactPct: obsRainy.m0 * 100,
      diffRainyPct: obsRainy.diff * 100,
      bootCiLowMm: ciLow,
      bootCiHighMm: ciHigh,
      blockBootP: blockP,
    });
  }

  const fdrQs = bhFdr(rawTestResults.map((r) => r.blockBootP));
  const dailyAstroOut = rawTestResults.map((r, i) => {
    const q = fdrQs[i];
    const dirMatch =
      (r.spec.claimed_direction.includes('Wetter') && r.diffMm > 0) ||
      (r.spec.claimed_direction.includes('Drier') && r.diffMm < 0);
    const ciExcludesZero = r.bootCiLowMm > 0 || r.bootCiHighMm < 0;
    const verdict =
      dirMatch && q < 0.05 && ciExcludesZero
        ? 'supported'
        : dirMatch && r.blockBootP < 0.05
          ? 'weak'
          : 'not supported';
    return {
      test_id: r.spec.test_id,
      hypothesis: r.spec.hypothesis,
      source_basis: r.spec.source_basis,
      claimed_direction: r.spec.claimed_direction,
      n_days_total: nJjas,
      n_active_days: r.nAct,
      n_inactive_days: r.nInact,
      mean_active_mm: r.meanActMm.toFixed(2),
      mean_inactive_mm: r.meanInactMm.toFixed(2),
      diff_mm: r.diffMm.toFixed(2),
      rainy_rate_active_pct: r.rainyRateActPct.toFixed(1),
      rainy_rate_inactive_pct: r.rainyRateInactPct.toFixed(1),
      block_L_days: BLOCK_L,
      boot_ci_low_mm: r.bootCiLowMm.toFixed(2),
      boot_ci_high_mm: r.bootCiHighMm.toFixed(2),
      circular_shift_p: r.blockBootP.toFixed(4),
      bh_fdr_q: q.toFixed(4),
      verdict,
    };
  });

  fs.writeFileSync(
    path.join(dataDir, 'imd_indore_daily_astro_tests.csv'),
    Papa.unparse(dailyAstroOut),
  );

  // 5. Solar Nakṣatra Climatology across JJAS (Rohiṇī .. Hasta, Lahiri sidereal Sun)
  // Note: Solar nakṣatras track the annual seasonal cycle (calendar dates), NOT independent astronomical skill!
  const sunNaksMap = new Map<
    number,
    { nDays: number; totalMm: number; rainyDays: number; maxMm: number; dates: string[] }
  >();
  for (const d of jjasPool) {
    const cur = sunNaksMap.get(d.sun_naks_idx) ?? {
      nDays: 0,
      totalMm: 0,
      rainyDays: 0,
      maxMm: 0,
      dates: [],
    };
    cur.nDays += 1;
    cur.totalMm += d.district_mean_mm;
    cur.rainyDays += d.rainy_day;
    if (d.district_mean_mm > cur.maxMm) cur.maxMm = d.district_mean_mm;
    cur.dates.push(d.date.slice(5)); // MM-DD
    sunNaksMap.set(d.sun_naks_idx, cur);
  }

  const sunNaksRows = Array.from(sunNaksMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([idx, s]) => {
      const sortedDates = [...s.dates].sort();
      return {
        naks_idx: idx,
        solar_naksatra: NAKSATRA_NAMES[idx],
        approx_calendar_span: `${sortedDates[0]} to ${sortedDates[sortedDates.length - 1]}`,
        n_days: s.nDays,
        mean_daily_mm: (s.totalMm / s.nDays).toFixed(2),
        mean_per_season_mm: (s.totalMm / 5).toFixed(1),
        rainy_day_pct: ((s.rainyDays / s.nDays) * 100).toFixed(1),
        peak_day_mm: s.maxMm.toFixed(1),
      };
    });

  fs.writeFileSync(
    path.join(dataDir, 'imd_indore_solar_naksatra_rain.csv'),
    Papa.unparse(sunNaksRows),
  );

  // Console audit summary
  console.log('\n=== IMD NDCQ-2026-08-096 INDORE DISTRICT DAILY RAINFALL AUDIT ===');
  for (const a of auditRows) {
    console.log(
      `  ${String(a.station).padEnd(18)} | ${String(a.status).padEnd(28)} | days=${String(a.n_days).padStart(4)} | span=${a.start_date}..${a.end_date} | meanJJAS=${String(a.mean_jjas_mm || '—').padStart(6)} mm | peak=${a.peak_day_mm || '—'} mm (${a.peak_day_date})`,
    );
  }
  console.log('\n=== INDORE DISTRICT COMPOSITE ANNUAL SUMMARY (2020–2025) ===');
  for (const r of annualRows) {
    console.log(
      `  ${r.year} | stns=${r.active_stations_max} | MAM=${String(r.mam_mm).padStart(5)} mm | JJAS=${String(r.jjas_mm || '—').padStart(6)} mm | rainy=${String(r.jjas_rainy_days || '—').padStart(2)}d | localOnset=${r.local_indore_onset_date} | peak=${r.peak_jjas_day_mm || '—'} mm (${r.peak_jjas_day_date})`,
    );
  }
  console.log(`\n=== DAILY-SCALE ASTRONOMICAL TESTS (n=${nJjas} JJAS DAYS, L=7d BLOCK BOOTSTRAP, 10k REPS) ===`);
  for (const t of dailyAstroOut) {
    console.log(
      `  ${t.test_id} | diff=${String(t.diff_mm).padStart(6)} mm/d | 95%CI=[${t.boot_ci_low_mm}, ${t.boot_ci_high_mm}] | shiftP=${t.circular_shift_p} | BHq=${t.bh_fdr_q} | ${t.verdict}`,
    );
  }
}

main();
