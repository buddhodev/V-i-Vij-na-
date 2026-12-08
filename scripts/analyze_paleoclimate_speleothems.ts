/**
 * Paleoclimate Speleothem Ingestion, Formula G Epoch Context & Pre-Instrumental Astronomical Verification
 *
 * Parses all 13 uploaded NOAA WDS-Paleo / SISALv3 speleothem δ¹⁸O files from
 * Sahiya Cave (Uttarakhand, Northern India: Sinha et al. 2015; Kathayat et al. 2017)
 * and Mawmluh Cave (Meghalaya, Northeast India: Kathayat et al. 2022).
 *
 * CRITICAL GEOCHEMICAL SIGN CONVENTION:
 *   In Indian Summer Monsoon (ISM) speleothem records, more NEGATIVE δ¹⁸O = WETTER /
 *   STRONGER monsoon (rainfall amount effect), and more POSITIVE δ¹⁸O = DRIER / WEAKER
 *   monsoon (drought). We report both raw δ¹⁸O (‰ VPDB) and the standardized Monsoon
 *   Moisture Index M_z = −z(δ¹⁸O) so that (+M_z = Wetter, −M_z = Drier/Drought).
 *
 * Outputs (in public/assets/aistudio/):
 *   1. paleo_file_audit.csv
 *   2. paleo_sahiya_series.csv
 *   3. paleo_mawmluh_series.csv
 *   4. paleo_instrumental_calibration.csv
 *   5. paleo_formula_g_epochs.csv
 *   6. paleo_preinstrumental_astro_tests.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const DATA_DIR = path.resolve('public/assets/aistudio');

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const IAU_PRECESSION_DEG_YR = 50.28796195 / 3600;
const LAHIRI_J2000 = 23.857092;

// ============================================================================
// DETERMINISTIC PRNG & STATISTICAL UTILITIES
// ============================================================================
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

function randNormal(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function mean(arr: number[]): number {
  if (arr.length === 0) return NaN;
  let s = 0;
  for (const x of arr) s += x;
  return s / arr.length;
}

function sd(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  let s = 0;
  for (const x of arr) s += (x - m) ** 2;
  return Math.sqrt(s / (arr.length - 1));
}

function median(arr: number[]): number {
  if (arr.length === 0) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? 0.5 * (s[mid - 1] + s[mid]) : s[mid];
}

function quantile(arr: number[], q: number): number {
  if (arr.length === 0) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return s[lo];
  return s[lo] + (pos - lo) * (s[hi] - s[lo]);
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
  if (!Number.isFinite(z)) return 1;
  return Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2)));
}

function pearsonR(x: number[], y: number[]): number {
  const n = x.length;
  if (n < 3) return 0;
  const mx = mean(x);
  const my = mean(y);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const vx = x[i] - mx;
    const vy = y[i] - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  const den = Math.sqrt(dx * dy);
  return den > 0 ? num / den : 0;
}

function ranks(arr: number[]): number[] {
  const idx = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(arr.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1].v === idx[i].v) j++;
    const avgRank = 0.5 * (i + j) + 1;
    for (let k = i; k <= j; k++) out[idx[k].i] = avgRank;
    i = j + 1;
  }
  return out;
}

function spearmanRho(x: number[], y: number[]): number {
  if (x.length < 3) return 0;
  return pearsonR(ranks(x), ranks(y));
}

function lag1Autocorr(x: number[]): number {
  if (x.length < 4) return 0;
  return pearsonR(x.slice(0, -1), x.slice(1));
}

function neffBretherton(n: number, r1x: number, r1y: number): number {
  const prod = Math.max(-0.95, Math.min(0.95, r1x * r1y));
  const raw = n * ((1 - prod) / (1 + prod));
  return Math.max(3, Math.min(n, raw));
}

function pFromRNeff(r: number, neff: number): number {
  if (neff <= 3) return 1;
  const rc = Math.max(-0.99999, Math.min(0.99999, r));
  const t = Math.abs(rc) * Math.sqrt((neff - 2) / (1 - rc * rc));
  // For large df, normal approx; for smaller df, Student-t via Fisher-Cornish approximation
  const df = neff - 2;
  const z =
    df > 30
      ? t
      : t * (1 - 1 / (4 * df)) / Math.sqrt(1 + (t * t) / (2 * df));
  return normalTwoSidedP(z);
}

function olsSlopePerCentury(years: number[], vals: number[]): number {
  const n = years.length;
  if (n < 3) return 0;
  const mx = mean(years);
  const my = mean(vals);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = years[i] - mx;
    num += dx * (vals[i] - my);
    den += dx * dx;
  }
  return den > 0 ? (num / den) * 100 : 0;
}

/** Formula G: Theil-Sen median slope (units per century) + Mann-Kendall Z & two-sided p. */
function sensAndMannKendall(years: number[], vals: number[]): {
  sensPerCy: number;
  mkZ: number;
  mkP: number;
} {
  const n = years.length;
  if (n < 4) return { sensPerCy: 0, mkZ: 0, mkP: 1 };
  // Subsample evenly if n > 450 so O(n^2) stays instant while exact for all epoch slices <= 450
  const stride = n > 450 ? Math.ceil(n / 450) : 1;
  const ySub: number[] = [];
  const vSub: number[] = [];
  for (let i = 0; i < n; i += stride) {
    ySub.push(years[i]);
    vSub.push(vals[i]);
  }
  const m = ySub.length;
  const slopes: number[] = [];
  let S = 0;
  for (let i = 0; i < m - 1; i++) {
    for (let j = i + 1; j < m; j++) {
      const dt = ySub[j] - ySub[i];
      const dv = vSub[j] - vSub[i];
      if (dt > 0) {
        slopes.push((dv / dt) * 100);
        if (dv > 1e-12) S += 1;
        else if (dv < -1e-12) S -= 1;
      }
    }
  }
  const sensPerCy = slopes.length > 0 ? median(slopes) : 0;
  const varS = (m * (m - 1) * (2 * m + 5)) / 18;
  const mkZ =
    varS > 0
      ? S > 0
        ? (S - 1) / Math.sqrt(varS)
        : S < 0
          ? (S + 1) / Math.sqrt(varS)
          : 0
      : 0;
  const mkP = normalTwoSidedP(mkZ);
  return { sensPerCy, mkZ, mkP };
}

function bhFdr(pValues: number[]): number[] {
  const m = pValues.length;
  const indexed = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let runningMin = 1;
  for (let rank = m; rank >= 1; rank--) {
    const item = indexed[rank - 1];
    const adj = Math.min(runningMin, (item.p * m) / rank);
    runningMin = adj;
    q[item.i] = Math.min(1, adj);
  }
  return q;
}

// ============================================================================
// NOAA WDS-PALEO / SISALv3 SPELEOTHEM PARSER
// ============================================================================
interface UthDate {
  age_ce: number;
  err_1s_yr: number;
  depth_mm: number | null;
}

interface IsotopePoint {
  depth_mm: number | null;
  year_ce: number;
  d18o: number | null;
  d18o_z: number | null;
  d13c: number | null;
  age_err_1s: number | null;
  core_note: string;
}

interface ParsedPaleoFile {
  filename: string;
  entity_id: string;
  site_name: string;
  region: string;
  lat: number;
  lon: number;
  elev_m: number;
  study_id: string;
  publication: string;
  pub_doi: string;
  dataset_doi: string;
  entity_status: string;
  time_unit: string;
  n_uth_dates: number;
  n_hiatuses: number;
  n_isotopes: number;
  year_start_ce: number | null;
  year_end_ce: number | null;
  median_res_yr: number | null;
  mean_age_err_1s_yr: number | null;
  mean_d18o: number | null;
  sd_d18o: number | null;
  used_in_master: string;
  audit_notes: string;
  uth_dates: UthDate[];
  points: IsotopePoint[];
}

interface FileSpec {
  filename: string;
  entity_id: string;
  region: string;
  used_in_master: string;
  custom_note?: string;
}

const FILE_SPECS: FileSpec[] = [
  {
    filename: 'Sinha2015-SAH-AB_2023_bc4ed3b6.txt',
    entity_id: 'SAH-AB_2023',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'PRIMARY Sahiya Master (920 BCE–2006 CE)',
  },
  {
    filename: 'Sinha2015-SAH-A_2023_1765a065.txt',
    entity_id: 'SAH-A_2023',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'Component + 2σ Age Error Model (1035–2006 CE)',
  },
  {
    filename: 'Sinha2015-SAH-B_2023_75dea566.txt',
    entity_id: 'SAH-B_2023',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'Component + U/Th Chronology (140 BCE–1357 CE)',
  },
  {
    filename: 'Sinha2015-SAH-AB_f1e2e0fa.txt',
    entity_id: 'SAH-AB (superseded)',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'EXCLUDED — Superseded by SAH-AB_2023',
  },
  {
    filename: 'Sinha2015-SAH-A_f1f1e854.txt',
    entity_id: 'SAH-A (chronology-only)',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'CHRONOLOGY ONLY (0 isotope rows; superseded)',
  },
  {
    filename: 'Sinha2015-SAH-B_8edf297d.txt',
    entity_id: 'SAH-B (chronology-only)',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'CHRONOLOGY ONLY (0 isotope rows; superseded)',
  },
  {
    filename: 'Kathayat2017-SAH-2_e617c5ae.txt',
    entity_id: 'SAH-2',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'Holocene Extension (3756–571 BCE)',
  },
  {
    filename: 'Kathayat2017-SAH-3_2204c921.txt',
    entity_id: 'SAH-3',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'Late Vedic / Overlap Check (662–129 BCE)',
  },
  {
    filename: 'Kathayat2017-SAH-6_a4bb7164.txt',
    entity_id: 'SAH-6',
    region: 'Uttarakhand (Northern India)',
    used_in_master: 'Secondary Check (2 Hiatuses at 32.6 & 55.6 mm)',
  },
  {
    filename: 'kathayat2022-comp-d18o-z_99ef8306.txt',
    entity_id: 'MAW-Comp-Z',
    region: 'Meghalaya (Northeast India)',
    used_in_master: 'PRIMARY Mawmluh Annual Z-Score (1081–1906 CE)',
  },
  {
    filename: 'kathayat2022-comp-d18o_ae37de5d.txt',
    entity_id: 'MAW-Comp-d18O',
    region: 'Meghalaya (Northeast India)',
    used_in_master: 'PRIMARY Mawmluh Raw δ¹⁸O Composite (1080–1906 CE)',
  },
  {
    filename: 'kathayat2022-ml-5_2f863f8d.txt',
    entity_id: 'ML-5',
    region: 'Meghalaya (Northeast India)',
    used_in_master: 'Component + U/Th Chronology (1080–1854 CE)',
  },
  {
    filename: 'kathayat2022-ml-8_8eca2726.txt',
    entity_id: 'ML-8',
    region: 'Meghalaya (Northeast India)',
    used_in_master: 'Component + U/Th Chronology (1738–1906 CE)',
  },
];

function parseNoaaPaleoFile(spec: FileSpec): ParsedPaleoFile {
  const fullPath = path.join(DATA_DIR, spec.filename);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  let site_name = '';
  let lat = NaN;
  let lon = NaN;
  let elev_m = NaN;
  let study_id = '';
  let pub_authors = '';
  let pub_year = '';
  let pub_journal = '';
  let pub_doi = '';
  let dataset_doi = '';
  let entity_status = 'current';
  let time_unit = '';
  let inFirstPub = false;
  let pubCount = 0;

  let inChrono = false;
  let chronoCols: string[] = [];
  const uth_dates: UthDate[] = [];
  let n_hiatuses = 0;
  let chronoOnlyNote = false;

  let dataHeaderIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#')) {
      const stripped = line.replace(/^#+\s?/, '').trim();

      if (stripped.startsWith('NOAA_Landing_Page:')) {
        const m = stripped.match(/study\/(\d+)/);
        if (m) study_id = `NOAA-${m[1]}`;
      } else if (stripped.startsWith('Dataset_DOI:')) {
        const val = stripped.replace('Dataset_DOI:', '').trim();
        if (val) dataset_doi = val;
      } else if (stripped === 'Publication') {
        pubCount++;
        inFirstPub = pubCount === 1;
      } else if (stripped.startsWith('---')) {
        inFirstPub = false;
        inChrono = false;
      } else if (inFirstPub) {
        if (stripped.startsWith('Authors:')) {
          pub_authors = stripped.replace('Authors:', '').trim();
        } else if (stripped.startsWith('Published_Date_or_Year:')) {
          pub_year = stripped.replace('Published_Date_or_Year:', '').trim().slice(0, 4);
        } else if (stripped.startsWith('Journal_Name:')) {
          pub_journal = stripped.replace('Journal_Name:', '').trim();
        } else if (stripped.startsWith('DOI:')) {
          pub_doi = stripped.replace('DOI:', '').trim();
        }
      } else if (stripped.startsWith('Site_Name:')) {
        site_name = stripped.replace('Site_Name:', '').trim();
      } else if (stripped.startsWith('Northernmost_Latitude:')) {
        lat = Number(stripped.replace('Northernmost_Latitude:', '').trim());
      } else if (stripped.startsWith('Easternmost_Longitude:')) {
        lon = Number(stripped.replace('Easternmost_Longitude:', '').trim());
      } else if (stripped.startsWith('Elevation_m:')) {
        elev_m = Number(stripped.replace('Elevation_m:', '').trim());
      } else if (stripped.startsWith('Time_Unit:')) {
        time_unit = stripped.replace('Time_Unit:', '').trim();
      } else if (stripped.includes('Entity Status:')) {
        const m = stripped.match(/Entity Status:\s*([^;]+)/i);
        if (m) entity_status = m[1].trim();
      } else if (stripped.includes('Note all data is in Chronology table above')) {
        chronoOnlyNote = true;
      } else if (stripped.startsWith('Chronology_Table:')) {
        inChrono = true;
        chronoCols = [];
      } else if (inChrono) {
        const tabLine = line.replace(/^#[\t ]?/, '');
        const cols = tabLine.split('\t').map((c) => c.trim());
        if (cols.length >= 6) {
          if (chronoCols.length === 0) {
            chronoCols = cols;
          } else {
            const joined = cols.join(' ').toLowerCase();
            if (joined.includes('hiatus')) {
              n_hiatuses++;
              continue;
            }
            if (joined.includes('actively forming')) {
              continue;
            }
            const ageBpIdx = chronoCols.indexOf('age_corr_BP1950');
            const err1sIdx = chronoCols.indexOf('age_corr_1s_yr');
            const err2sIdx = chronoCols.indexOf('age_corr_2s_yr');
            const errPosIdx = chronoCols.indexOf('age_corr_uncert_pos_yr');
            const depthIdx = chronoCols.indexOf('depth_top_mm');
            const usedIdx = chronoCols.indexOf('date_used');

            if (usedIdx >= 0 && cols[usedIdx]?.toLowerCase() === 'no') continue;
            const ageBp = ageBpIdx >= 0 ? Number(cols[ageBpIdx]) : NaN;
            if (!Number.isFinite(ageBp)) continue;

            // Note: SISALv3 age_corr_uncert_pos_yr in Sinha2015/Kathayat2017 is 2-sigma;
            // Kathayat2022 provides explicit age_corr_1s_yr (half of age_corr_2s_yr).
            let err1s = NaN;
            if (err1sIdx >= 0 && Number.isFinite(Number(cols[err1sIdx]))) {
              err1s = Number(cols[err1sIdx]);
            } else if (err2sIdx >= 0 && Number.isFinite(Number(cols[err2sIdx]))) {
              err1s = Number(cols[err2sIdx]) / 2;
            } else if (errPosIdx >= 0 && Number.isFinite(Number(cols[errPosIdx]))) {
              err1s = Number(cols[errPosIdx]) / 2;
            }
            const depthMm =
              depthIdx >= 0 && Number.isFinite(Number(cols[depthIdx]))
                ? Number(cols[depthIdx])
                : null;
            if (Number.isFinite(err1s)) {
              uth_dates.push({
                age_ce: 1950 - ageBp,
                err_1s_yr: err1s,
                depth_mm: depthMm,
              });
            }
          }
        }
      }
    } else if (line.trim().length > 0 && dataHeaderIdx === -1) {
      dataHeaderIdx = i;
      break;
    }
  }

  const points: IsotopePoint[] = [];
  if (dataHeaderIdx >= 0) {
    const header = lines[dataHeaderIdx].split('\t').map((h) => h.trim());
    const idxDepth = header.findIndex((h) => h.startsWith('depth'));
    const idxInterpAge = header.indexOf('interp_age');
    const idxAgeCe = header.indexOf('age_CE');
    const idxUncPos = header.indexOf('interp_age_uncert_pos');
    const idxD18o = header.findIndex(
      (h) => h === 'd18O_measurement' || h === 'd18O',
    );
    const idxD18oZ = header.indexOf('d18O_Zscore');
    const idxD13c = header.findIndex(
      (h) => h === 'd13C_measurement' || h === 'd13C',
    );
    const idxNotes = header.indexOf('notes');

    for (let i = dataHeaderIdx + 1; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l || l.startsWith('#')) continue;
      const cols = l.split('\t').map((c) => c.trim());
      let year_ce = NaN;
      if (idxAgeCe >= 0) {
        year_ce = Number(cols[idxAgeCe]);
      } else if (idxInterpAge >= 0) {
        const bp = Number(cols[idxInterpAge]);
        if (Number.isFinite(bp)) year_ce = 1950 - bp;
      }
      if (!Number.isFinite(year_ce)) continue;

      const d18o =
        idxD18o >= 0 && cols[idxD18o] !== 'NA' && cols[idxD18o] !== ''
          ? Number(cols[idxD18o])
          : null;
      const d18o_z =
        idxD18oZ >= 0 && cols[idxD18oZ] !== 'NA' && cols[idxD18oZ] !== ''
          ? Number(cols[idxD18oZ])
          : null;
      const d13c =
        idxD13c >= 0 && cols[idxD13c] !== 'NA' && cols[idxD13c] !== ''
          ? Number(cols[idxD13c])
          : null;
      if (
        (d18o === null || !Number.isFinite(d18o)) &&
        (d18o_z === null || !Number.isFinite(d18o_z))
      ) {
        continue;
      }
      const depth_mm =
        idxDepth >= 0 && Number.isFinite(Number(cols[idxDepth]))
          ? Number(cols[idxDepth])
          : null;
      // interp_age_uncert_pos in SISALv3 SAH-A_2023 is explicitly documented as "two standard deviations upper bound"
      const age_err_1s =
        idxUncPos >= 0 && Number.isFinite(Number(cols[idxUncPos]))
          ? Number(cols[idxUncPos]) / 2
          : null;
      const core_note = idxNotes >= 0 ? cols[idxNotes] ?? '' : '';

      points.push({
        depth_mm,
        year_ce,
        d18o: d18o !== null && Number.isFinite(d18o) ? d18o : null,
        d18o_z: d18o_z !== null && Number.isFinite(d18o_z) ? d18o_z : null,
        d13c: d13c !== null && Number.isFinite(d13c) ? d13c : null,
        age_err_1s,
        core_note,
      });
    }
  }

  points.sort((a, b) => a.year_ce - b.year_ce);

  const dts: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const dt = points[i].year_ce - points[i - 1].year_ce;
    if (dt > 0) dts.push(dt);
  }
  const d18oVals = points
    .map((p) => p.d18o)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const firstAuthor = pub_authors.split(';')[0]?.split(',')[0]?.trim() || 'Unknown';
  const publication = `${firstAuthor} et al. (${pub_year}) ${pub_journal}`.trim();

  const errValues =
    uth_dates.length > 0
      ? uth_dates.map((u) => u.err_1s_yr)
      : points
          .map((p) => p.age_err_1s)
          .filter((v): v is number => v !== null && Number.isFinite(v));

  const notesParts: string[] = [];
  if (chronoOnlyNote || points.length === 0) {
    notesParts.push('Chronology-only file (0 isotope data rows; U/Th table only)');
  }
  if (entity_status.toLowerCase() === 'superseded') {
    notesParts.push('Entity Status: superseded in SISALv3');
  }
  if (n_hiatuses > 0) {
    notesParts.push(`${n_hiatuses} growth hiatus events logged (32.6 & 55.6 mm)`);
  }
  if (spec.entity_id === 'SAH-A_2023') {
    notesParts.push('Provides per-sample 2σ age uncertainty (converted to 1σ = 2σ/2)');
  }
  if (spec.entity_id === 'MAW-Comp-Z') {
    notesParts.push('Denoised/detrended annually interpolated Z-score (1081–1906 CE)');
  }
  if (notesParts.length === 0) {
    notesParts.push('Clean current SISALv3 / NOAA isotope record');
  }

  return {
    filename: spec.filename,
    entity_id: spec.entity_id,
    site_name: site_name || 'Unknown',
    region: spec.region,
    lat: Number.isFinite(lat) ? lat : 0,
    lon: Number.isFinite(lon) ? lon : 0,
    elev_m: Number.isFinite(elev_m) ? elev_m : 0,
    study_id,
    publication,
    pub_doi: pub_doi || 'UNVERIFIED',
    dataset_doi: dataset_doi || (study_id === 'NOAA-40780' || study_id === 'NOAA-40715' ? '10.25921/jajq-qg60 (SISALv3)' : '—'),
    entity_status,
    time_unit: time_unit || 'year CE',
    n_uth_dates: uth_dates.length,
    n_hiatuses,
    n_isotopes: points.length,
    year_start_ce: points.length > 0 ? points[0].year_ce : null,
    year_end_ce: points.length > 0 ? points[points.length - 1].year_ce : null,
    median_res_yr: dts.length > 0 ? median(dts) : null,
    mean_age_err_1s_yr: errValues.length > 0 ? mean(errValues) : null,
    mean_d18o: d18oVals.length > 0 ? mean(d18oVals) : null,
    sd_d18o: d18oVals.length > 0 ? sd(d18oVals) : null,
    used_in_master: spec.used_in_master,
    audit_notes: notesParts.join('; '),
    uth_dates,
    points,
  };
}

/** Interpolate realistic 1σ age error (yrs) at any target year_ce from U/Th control dates. */
function interpolateAgeErr1s(
  yearCe: number,
  uthDates: UthDate[],
  fallbackErr: number,
): number {
  if (uthDates.length === 0) return fallbackErr;
  const sorted = [...uthDates].sort((a, b) => a.age_ce - b.age_ce);
  if (yearCe <= sorted[0].age_ce) return sorted[0].err_1s_yr;
  if (yearCe >= sorted[sorted.length - 1].age_ce) {
    return sorted[sorted.length - 1].err_1s_yr;
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (yearCe >= a.age_ce && yearCe <= b.age_ce) {
      const f = (yearCe - a.age_ce) / Math.max(1e-6, b.age_ce - a.age_ce);
      return a.err_1s_yr + f * (b.err_1s_yr - a.err_1s_yr);
    }
  }
  return fallbackErr;
}

// ============================================================================
// DETERMINISTIC EPHEMERIS FOR PRE-INSTRUMENTAL ASTRONOMICAL TESTS
// ============================================================================
function norm360(deg: number): number {
  const x = deg % 360;
  return x < 0 ? x + 360 : x;
}

function norm180(deg: number): number {
  const x = norm360(deg);
  return x > 180 ? x - 360 : x;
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
  return (((istDay + 1) % 7) + 7) % 7;
}

function ayanamsaLahiri(jd: number): number {
  const yr = 2000 + (jd - 2451545.0) / 365.25;
  const T = (yr - 2000) / 100;
  return (
    LAHIRI_J2000 +
    IAU_PRECESSION_DEG_YR * (yr - 2000) +
    (1.1054348 / 3600) * T * T
  );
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

const PLANETS: Record<'Earth' | 'Mars' | 'Jupiter' | 'Saturn', OrbitalEl> = {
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
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 6; i++) {
    E += (M - (E - e * Math.sin(E))) / (1 - e * Math.cos(E));
  }
  const xp = el.a * (Math.cos(E) - e);
  const yp = el.a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cosO = Math.cos(O);
  const sinO = Math.sin(O);
  const cosw = Math.cos(w);
  const sinw = Math.sin(w);
  const cosI = Math.cos(I);
  const x =
    (cosO * cosw - sinO * sinw * cosI) * xp +
    (-cosO * sinw - sinO * cosw * cosI) * yp;
  const y =
    (sinO * cosw + cosO * sinw * cosI) * xp +
    (-sinO * sinw + cosO * cosw * cosI) * yp;
  const z = Math.sin(I) * (sinw * xp + cosw * yp);
  return [x, y, z];
}

function planetTropicalLon(
  name: 'Mars' | 'Jupiter' | 'Saturn',
  jd: number,
): number {
  const T = (jd - 2451545.0) / 36525.0;
  const [xe, ye] = helioXYZ(PLANETS.Earth, T);
  const [xp, yp] = helioXYZ(PLANETS[name], T);
  return norm360(Math.atan2(yp - ye, xp - xe) * RAD2DEG);
}

function findMesaSankrantiLahiri(year: number): number {
  let jd = toJD(year, 4, 14);
  for (let i = 0; i < 14; i++) {
    const lon = norm360(sunTropicalLon(jd) - ayanamsaLahiri(jd));
    const diff = norm180(0 - lon);
    if (Math.abs(diff) < 1e-4) break;
    jd += diff / 0.9856;
  }
  return jd;
}

function loadSamvatsaraLabels(djPath: string): {
  wetSet: Set<number>;
  drySet: Set<number>;
} {
  const raw = fs.readFileSync(djPath, 'utf8');
  const parsed = Papa.parse<string[]>(raw, {
    header: false,
    skipEmptyLines: true,
  });
  const wetSet = new Set<number>();
  const drySet = new Set<number>();
  for (const r of parsed.data) {
    if (r[0] === '#' && r[1] === 'Domain') continue;
    const src = r[7] ?? '';
    const method = r[2] ?? '';
    if (!src.startsWith('Meghamālā') || !method.includes('Saṃvatsara')) continue;
    const cond = r[3] ?? '';
    const m = cond.match(/Year no\.\s*(\d+)/i);
    if (!m) continue;
    const idx = Number(m[1]);
    const out = (r[6] ?? '').toLowerCase();
    const isDry =
      /famine|drought|scarce|little rain|no rain|distress|perish|calamity|destroyed/.test(
        out,
      );
    const isWet =
      /much water|fine rain|unequalled rain|abundant|plenty|good rain|great rain/.test(
        out,
      );
    if (isWet && !isDry) wetSet.add(idx);
    if (isDry && !isWet) drySet.add(idx);
  }
  return { wetSet, drySet };
}

// ============================================================================
// INTERPOLATE IRREGULAR SPELEOTHEM SERIES TO ANNUAL GRID
// ============================================================================
function interpolateAnnualSeries(
  pts: { year_ce: number; value: number }[],
  startYear: number,
  endYear: number,
): { year: number; value: number }[] {
  const sorted = [...pts].sort((a, b) => a.year_ce - b.year_ce);
  const out: { year: number; value: number }[] = [];
  let idx = 0;
  for (let yr = startYear; yr <= endYear; yr++) {
    while (idx + 1 < sorted.length && sorted[idx + 1].year_ce < yr) idx++;
    if (yr < sorted[0].year_ce || yr > sorted[sorted.length - 1].year_ce) {
      continue;
    }
    const a = sorted[idx];
    const b = sorted[Math.min(idx + 1, sorted.length - 1)];
    const dt = b.year_ce - a.year_ce;
    const val =
      dt > 1e-6 ? a.value + ((yr - a.year_ce) / dt) * (b.value - a.value) : a.value;
    out.push({ year: yr, value: val });
  }
  return out;
}

function rollingMean(arr: number[], w: number): number[] {
  const out: number[] = [];
  const half = Math.floor(w / 2);
  for (let i = 0; i < arr.length; i++) {
    const lo = Math.max(0, i - half);
    const hi = Math.min(arr.length - 1, i + half);
    let s = 0;
    let c = 0;
    for (let j = lo; j <= hi; j++) {
      s += arr[j];
      c++;
    }
    out.push(s / c);
  }
  return out;
}

// ============================================================================
// MAIN PIPELINE
// ============================================================================
function main() {
  console.log('=== PALEOCLIMATE SPELEOTHEM ANALYSIS (SAHIYA & MAWMLUH CAVES) ===');

  // 1. Parse and audit all 13 files
  const parsedFiles = FILE_SPECS.map((spec) => parseNoaaPaleoFile(spec));
  const byId = new Map(parsedFiles.map((f) => [f.entity_id, f]));

  const auditRows = parsedFiles.map((f) => ({
    filename: f.filename,
    entity_id: f.entity_id,
    site_name: f.site_name,
    region: f.region,
    lat: f.lat.toFixed(4),
    lon: f.lon.toFixed(4),
    elev_m: f.elev_m,
    study_id: f.study_id,
    publication: f.publication,
    pub_doi: f.pub_doi,
    dataset_doi: f.dataset_doi,
    entity_status: f.entity_status,
    n_uth_dates: f.n_uth_dates,
    n_hiatuses: f.n_hiatuses,
    n_isotopes: f.n_isotopes,
    year_start_ce: f.year_start_ce !== null ? f.year_start_ce.toFixed(1) : '—',
    year_end_ce: f.year_end_ce !== null ? f.year_end_ce.toFixed(1) : '—',
    median_res_yr: f.median_res_yr !== null ? f.median_res_yr.toFixed(2) : '—',
    mean_age_err_1s_yr:
      f.mean_age_err_1s_yr !== null ? f.mean_age_err_1s_yr.toFixed(1) : '—',
    mean_d18o_permil: f.mean_d18o !== null ? f.mean_d18o.toFixed(3) : '—',
    sd_d18o_permil: f.sd_d18o !== null ? f.sd_d18o.toFixed(3) : '—',
    used_in_master: f.used_in_master,
    audit_notes: f.audit_notes,
  }));

  fs.writeFileSync(
    path.join(DATA_DIR, 'paleo_file_audit.csv'),
    Papa.unparse(auditRows),
  );
  console.log(`Audited ${auditRows.length} paleoclimate files -> paleo_file_audit.csv`);

  // 2. Build Sahiya Master Series (SAH-AB_2023 primary + SAH-2 Holocene extension)
  const sahAB = byId.get('SAH-AB_2023')!;
  const sahA = byId.get('SAH-A_2023')!;
  const sahB = byId.get('SAH-B_2023')!;
  const sah2 = byId.get('SAH-2')!;
  const sah3 = byId.get('SAH-3')!;

  const sahUthAll: UthDate[] = [...sahA.uth_dates, ...sahB.uth_dates];
  const sahABd18o = sahAB.points
    .map((p) => p.d18o!)
    .filter((v) => Number.isFinite(v));
  const sahMean = mean(sahABd18o);
  const sahSd = sd(sahABd18o);

  // Per-sample 1σ age error helper for SAH-A_2023 (1035-2006 CE)
  const sahAErrPts = sahA.points
    .filter((p) => p.age_err_1s !== null)
    .map((p) => ({ year_ce: p.year_ce, err: p.age_err_1s! }));

  function sahiyaAgeErr(yr: number, entity: string): number {
    if (entity === 'SAH-2') return interpolateAgeErr1s(yr, sah2.uth_dates, 42);
    if (entity === 'SAH-3') return interpolateAgeErr1s(yr, sah3.uth_dates, 15);
    if (yr >= 1035 && sahAErrPts.length > 0) {
      // Find nearest sample in SAH-A_2023
      let best = sahAErrPts[0];
      let bestDist = Math.abs(yr - best.year_ce);
      for (const ep of sahAErrPts) {
        const d = Math.abs(yr - ep.year_ce);
        if (d < bestDist) {
          bestDist = d;
          best = ep;
        }
      }
      if (bestDist < 10) return best.err;
    }
    return interpolateAgeErr1s(yr, sahUthAll, 12);
  }

  interface MasterPoint {
    year_ce: number;
    d18o: number | null;
    d13c: number | null;
    d18o_z: number;
    moisture_z: number; // + = WETTER, - = DRIER
    age_err_1s: number;
    source_entity: string;
  }

  const sahMinAB = sahAB.points[0].year_ce; // ~ -920 CE
  const sahiyaMaster: MasterPoint[] = [];

  // Holocene extension strictly before SAH-AB_2023 start
  for (const p of sah2.points) {
    if (p.year_ce < sahMinAB && p.d18o !== null) {
      const z = (p.d18o - sahMean) / sahSd;
      sahiyaMaster.push({
        year_ce: p.year_ce,
        d18o: p.d18o,
        d13c: p.d13c,
        d18o_z: z,
        moisture_z: -z,
        age_err_1s: sahiyaAgeErr(p.year_ce, 'SAH-2'),
        source_entity: 'SAH-2',
      });
    }
  }
  for (const p of sahAB.points) {
    if (p.d18o !== null) {
      const z = (p.d18o - sahMean) / sahSd;
      sahiyaMaster.push({
        year_ce: p.year_ce,
        d18o: p.d18o,
        d13c: p.d13c,
        d18o_z: z,
        moisture_z: -z,
        age_err_1s: sahiyaAgeErr(p.year_ce, 'SAH-AB_2023'),
        source_entity: 'SAH-AB_2023',
      });
    }
  }
  sahiyaMaster.sort((a, b) => a.year_ce - b.year_ce);

  fs.writeFileSync(
    path.join(DATA_DIR, 'paleo_sahiya_series.csv'),
    Papa.unparse(
      sahiyaMaster.map((p) => ({
        year_ce: p.year_ce.toFixed(2),
        d18o: p.d18o !== null ? p.d18o.toFixed(3) : '',
        d13c: p.d13c !== null ? p.d13c.toFixed(3) : '',
        d18o_z: p.d18o_z.toFixed(3),
        moisture_z: p.moisture_z.toFixed(3),
        age_err_1s: p.age_err_1s.toFixed(2),
        source_entity: p.source_entity,
      })),
    ),
  );
  console.log(
    `Sahiya master curve: ${sahiyaMaster.length} points (${sahiyaMaster[0].year_ce.toFixed(0)} to ${sahiyaMaster[sahiyaMaster.length - 1].year_ce.toFixed(1)} CE), SAH-AB_2023 mean d18O = ${sahMean.toFixed(3)} ± ${sahSd.toFixed(3)} ‰ VPDB`,
  );

  // 3. Build Mawmluh Master Series (MAW-Comp-Z annual 1081–1906 CE + raw d18O lookup)
  const mawZ = byId.get('MAW-Comp-Z')!;
  const mawRaw = byId.get('MAW-Comp-d18O')!;
  const ml5 = byId.get('ML-5')!;
  const ml8 = byId.get('ML-8')!;
  const mawUthAll: UthDate[] = [...ml5.uth_dates, ...ml8.uth_dates];

  const mawRawAnnual = interpolateAnnualSeries(
    mawRaw.points
      .filter((p) => p.d18o !== null)
      .map((p) => ({ year_ce: p.year_ce, value: p.d18o! })),
    1081,
    1906,
  );
  const mawRawMap = new Map(mawRawAnnual.map((r) => [r.year, r.value]));

  const mawmluhMaster: MasterPoint[] = mawZ.points.map((p) => {
    const yr = Math.round(p.year_ce);
    const z = p.d18o_z!;
    const rawD18 = mawRawMap.get(yr) ?? null;
    const err1s = interpolateAgeErr1s(yr, mawUthAll, 4.2);
    return {
      year_ce: yr,
      d18o: rawD18,
      d13c: null,
      d18o_z: z,
      moisture_z: -z, // CRITICAL: negative d18O = wetter monsoon, positive d18O = drought!
      age_err_1s: err1s,
      source_entity: yr >= 1854 ? 'ML-8 (MAW-Z)' : 'ML-5 (MAW-Z)',
    };
  });

  fs.writeFileSync(
    path.join(DATA_DIR, 'paleo_mawmluh_series.csv'),
    Papa.unparse(
      mawmluhMaster.map((p) => ({
        year_ce: p.year_ce.toFixed(0),
        d18o: p.d18o !== null ? p.d18o.toFixed(3) : '',
        d13c: '',
        d18o_z: p.d18o_z.toFixed(3),
        moisture_z: p.moisture_z.toFixed(3),
        age_err_1s: p.age_err_1s.toFixed(2),
        source_entity: p.source_entity,
      })),
    ),
  );
  console.log(
    `Mawmluh master curve: ${mawmluhMaster.length} annual points (${mawmluhMaster[0].year_ce}–${mawmluhMaster[mawmluhMaster.length - 1].year_ce} CE)`,
  );

  // 4. Instrumental Cross-Validation vs Uploaded IITM 1813–2006 Regional Rainfall
  const iitmRaw = fs.readFileSync(
    path.join(DATA_DIR, 'iitm_extended_1813_2006_mm.csv'),
    'utf8',
  );
  const iitmRows = Papa.parse<Record<string, string>>(iitmRaw, {
    header: true,
    skipEmptyLines: true,
  }).data;

  const sahiyaAnnualInst = interpolateAnnualSeries(
    sahiyaMaster
      .filter((p) => p.year_ce >= 1800)
      .map((p) => ({ year_ce: p.year_ce, value: p.moisture_z })),
    1813,
    2006,
  );
  const sahiyaInstMap = new Map(sahiyaAnnualInst.map((r) => [r.year, r.value]));
  const mawInstMap = new Map(
    mawmluhMaster.map((p) => [Math.round(p.year_ce), p.moisture_z]),
  );

  const regions: { code: string; label: string }[] = [
    { code: 'AI', label: 'Whole India (AI)' },
    { code: 'NCI', label: 'North Central India (NCI)' },
    { code: 'NWI', label: 'North West India (NWI)' },
    { code: 'NMI', label: 'North Mountainous India (NMI)' },
    { code: 'NEI', label: 'North East India (NEI)' },
  ];

  interface CalibRow {
    cave: string;
    region_code: string;
    region_label: string;
    smoothing_yr: number;
    overlap_span: string;
    n_years: number;
    pearson_r_moisture: number;
    spearman_rho_moisture: number;
    r1_proxy: number;
    r1_rain: number;
    n_eff: number;
    p_neff: number;
    interpretation: string;
  }

  const calibRows: CalibRow[] = [];
  for (const cave of [
    { name: 'Sahiya Cave (SAH-AB_2023)', map: sahiyaInstMap },
    { name: 'Mawmluh Cave (MAW-Comp-Z)', map: mawInstMap },
  ]) {
    for (const reg of regions) {
      const pairs: { yr: number; mz: number; rain: number }[] = [];
      for (const r of iitmRows) {
        if ((r.region_code ?? '').trim() !== reg.code) continue;
        const yr = Number(r.year);
        const rain = Number(r.JJAS);
        const mz = cave.map.get(yr);
        if (
          Number.isFinite(yr) &&
          Number.isFinite(rain) &&
          rain > 0 &&
          mz !== undefined &&
          Number.isFinite(mz)
        ) {
          pairs.push({ yr, mz, rain });
        }
      }
      pairs.sort((a, b) => a.yr - b.yr);
      if (pairs.length < 20) continue;

      for (const smooth of [1, 5, 10]) {
        const xRaw = pairs.map((p) => p.mz);
        const yRaw = pairs.map((p) => p.rain);
        const x = smooth > 1 ? rollingMean(xRaw, smooth) : xRaw;
        const y = smooth > 1 ? rollingMean(yRaw, smooth) : yRaw;
        const r = pearsonR(x, y);
        const rho = spearmanRho(x, y);
        const r1x = lag1Autocorr(x);
        const r1y = lag1Autocorr(y);
        const neff = neffBretherton(x.length, r1x, r1y);
        const pVal = pFromRNeff(r, neff);
        const interp =
          r > 0 && pVal < 0.05
            ? 'Significant positive moisture-rainfall coherence (wetter proxy = higher IITM rain)'
            : r > 0.15
              ? 'Positive directional coherence (not significant after N_eff correction)'
              : Math.abs(r) <= 0.15
                ? 'Weak/near-zero direct linear overlap at this scale'
                : 'Negative / local-regional divergence at this scale';

        calibRows.push({
          cave: cave.name,
          region_code: reg.code,
          region_label: reg.label,
          smoothing_yr: smooth,
          overlap_span: `${pairs[0].yr}–${pairs[pairs.length - 1].yr}`,
          n_years: pairs.length,
          pearson_r_moisture: Number(r.toFixed(4)),
          spearman_rho_moisture: Number(rho.toFixed(4)),
          r1_proxy: Number(r1x.toFixed(3)),
          r1_rain: Number(r1y.toFixed(3)),
          n_eff: Number(neff.toFixed(1)),
          p_neff: Number(pVal.toFixed(4)),
          interpretation: interp,
        });
      }
    }
  }

  fs.writeFileSync(
    path.join(DATA_DIR, 'paleo_instrumental_calibration.csv'),
    Papa.unparse(calibRows),
  );
  console.log(
    `Instrumental proxy calibration: ${calibRows.length} cave × region × smoothing rows -> paleo_instrumental_calibration.csv`,
  );

  // 5. FORMULA G: Classical Text Epochs + Climate Benchmarks (with 1,000-rep U/Th MC Age Uncertainty)
  const ruleReportRaw = fs.readFileSync(
    path.join(DATA_DIR, 'jyotisa_rule_report.csv'),
    'utf8',
  );
  const ruleRows = Papa.parse<Record<string, string>>(ruleReportRaw, {
    header: true,
    skipEmptyLines: true,
  }).data;

  interface EpochTask {
    epoch_id: string;
    category: 'Classical Text Epoch' | 'Climate Benchmark';
    source_label: string;
    epoch_range: string;
    start_ce: number;
    end_ce: number;
    rule_ids: string;
  }

  // Deduplicate identical (source_text, epoch_start, epoch_end) groups across the 20 rules, plus individual rules
  const epochMap = new Map<string, EpochTask>();
  for (const r of ruleRows) {
    const start = Number(r.epoch_start);
    const end = Number(r.epoch_end);
    const key = `${start}_${end}_${r.epoch_range}`;
    if (!epochMap.has(key)) {
      epochMap.set(key, {
        epoch_id: r.rule_id,
        category: 'Classical Text Epoch',
        source_label: r.source_text,
        epoch_range: r.epoch_range,
        start_ce: start,
        end_ce: end,
        rule_ids: r.rule_id,
      });
    } else {
      const existing = epochMap.get(key)!;
      existing.rule_ids += `, ${r.rule_id}`;
      if (!existing.source_label.includes(r.source_text)) {
        existing.source_label += ` | ${r.source_text}`;
      }
    }
  }

  const benchmarkTasks: EpochTask[] = [
    {
      epoch_id: 'BENCH-VEDIC',
      category: 'Climate Benchmark',
      source_label: 'Late Harappan / Vedic Background (SAH-2/AB)',
      epoch_range: '1500–500 BCE',
      start_ce: -1500,
      end_ce: -500,
      rule_ids: 'Background Holocene Context',
    },
    {
      epoch_id: 'BENCH-MCA',
      category: 'Climate Benchmark',
      source_label: 'Medieval Climate Anomaly (Warm Pluvial)',
      epoch_range: '900–1300 CE',
      start_ce: 900,
      end_ce: 1300,
      rule_ids: 'Medieval Warm Reference',
    },
    {
      epoch_id: 'BENCH-LIA',
      category: 'Climate Benchmark',
      source_label: 'Little Ice Age / Mughal–Early Modern Megadrought Era',
      epoch_range: '1550–1850 CE',
      start_ce: 1550,
      end_ce: 1850,
      rule_ids: 'Protracted Drought Benchmark (incl. 1630–44, 1783–96)',
    },
    {
      epoch_id: 'BENCH-INST',
      category: 'Climate Benchmark',
      source_label: 'Modern Instrumental Period (IITM Era)',
      epoch_range: '1871–2006 CE',
      start_ce: 1871,
      end_ce: 2006,
      rule_ids: 'Calibration & Held-Out Reference',
    },
  ];

  const allEpochTasks = [...Array.from(epochMap.values()), ...benchmarkTasks];

  const rng = makeRng(20261207);
  const N_MC = 1000;

  interface FormulaGRow {
    cave: string;
    epoch_id: string;
    category: string;
    source_label: string;
    rule_ids: string;
    epoch_range: string;
    start_ce: number;
    end_ce: number;
    n_points: number;
    mean_d18o_permil: string;
    mean_moisture_z: number;
    sd_moisture_z: number;
    ols_slope_mz_per_cy: number;
    sens_slope_mz_per_cy: number;
    mk_z: number;
    mk_p: number;
    mean_age_err_1s_yr: number;
    mc_mz_ci95_lo: number;
    mc_mz_ci95_hi: number;
    mc_regime_consistency_pct: number;
    mc_trend_sign_pct: number;
    climate_regime: string;
    grade: string;
  }

  function evaluateFormulaG(
    caveName: string,
    series: MasterPoint[],
    task: EpochTask,
  ): FormulaGRow | null {
    // Allow slight padding around epoch if epoch is short (e.g., 10 yrs for Kādambinī 1880-1890)
    const slice = series.filter(
      (p) => p.year_ce >= task.start_ce && p.year_ce <= task.end_ce,
    );
    if (slice.length < 4) return null;

    const yrs = slice.map((p) => p.year_ce);
    const mzs = slice.map((p) => p.moisture_z);
    const d18s = slice
      .map((p) => p.d18o)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    const meanMz = mean(mzs);
    const sdMz = sd(mzs);
    const olsCy = olsSlopePerCentury(yrs, mzs);
    const { sensPerCy, mkZ, mkP } = sensAndMannKendall(yrs, mzs);
    const avgErr1s = mean(slice.map((p) => p.age_err_1s));

    // 1,000-rep Monte Carlo age-uncertainty resampling:
    // Perturb the entire series chronology with correlated age-model shift delta_t ~ N(0, avgErr1s)
    // plus small local per-point warp (0.3 * avgErr1s), then re-slice [start_ce, end_ce].
    // This faithfully propagates U/Th chronological uncertainty across epoch boundaries!
    const windowPad = Math.max(80, Math.ceil(avgErr1s * 4));
    const localPool = series.filter(
      (p) =>
        p.year_ce >= task.start_ce - windowPad &&
        p.year_ce <= task.end_ce + windowPad,
    );
    const mcMeans: number[] = [];
    let sameRegimeCount = 0;
    let sameTrendSignCount = 0;

    const baseRegime =
      meanMz >= 0.25 ? 'wet' : meanMz <= -0.25 ? 'dry' : 'normal';
    const baseTrendSign = olsCy >= 0 ? 1 : -1;

    for (let rep = 0; rep < N_MC; rep++) {
      const globalShift = randNormal(rng) * avgErr1s;
      const linearStretch = 1 + randNormal(rng) * Math.min(0.05, avgErr1s / Math.max(200, task.end_ce - task.start_ce + 100));
      const midYr = 0.5 * (task.start_ce + task.end_ce);

      const drawYrs: number[] = [];
      const drawMz: number[] = [];
      for (const pt of localPool) {
        const shiftedYr =
          midYr + (pt.year_ce - midYr) * linearStretch + globalShift;
        if (shiftedYr >= task.start_ce && shiftedYr <= task.end_ce) {
          drawYrs.push(shiftedYr);
          drawMz.push(pt.moisture_z);
        }
      }
      if (drawMz.length < 3) continue;
      const mDraw = mean(drawMz);
      mcMeans.push(mDraw);
      const regDraw = mDraw >= 0.25 ? 'wet' : mDraw <= -0.25 ? 'dry' : 'normal';
      if (regDraw === baseRegime) sameRegimeCount++;
      const sDraw = olsSlopePerCentury(drawYrs, drawMz);
      if ((sDraw >= 0 ? 1 : -1) === baseTrendSign) sameTrendSignCount++;
    }

    const ciLo = mcMeans.length > 0 ? quantile(mcMeans, 0.025) : meanMz;
    const ciHi = mcMeans.length > 0 ? quantile(mcMeans, 0.975) : meanMz;
    const regPct = mcMeans.length > 0 ? (sameRegimeCount / mcMeans.length) * 100 : 0;
    const trPct = mcMeans.length > 0 ? (sameTrendSignCount / mcMeans.length) * 100 : 0;

    const climate_regime =
      meanMz >= 0.35
        ? 'Wetter / Pluvial Monsoon Regime'
        : meanMz >= 0.15
          ? 'Moderately Wetter-than-Mean'
          : meanMz <= -0.35
            ? 'Drier / Megadrought-Prone Regime'
            : meanMz <= -0.15
              ? 'Moderately Drier-than-Mean'
              : 'Near-Normal Background Monsoon';

    const grade =
      mkP < 0.01 && trPct >= 90
        ? 'High-Confidence Trend'
        : mkP < 0.05 && trPct >= 75
          ? 'Significant Trend (MC-Consistent)'
          : regPct >= 80 && Math.abs(meanMz) >= 0.25
            ? 'Stable Regime Anomaly (No Secular Trend)'
            : 'Weak / Age-Uncertain';

    return {
      cave: caveName,
      epoch_id: task.epoch_id,
      category: task.category,
      source_label: task.source_label,
      rule_ids: task.rule_ids,
      epoch_range: task.epoch_range,
      start_ce: task.start_ce,
      end_ce: task.end_ce,
      n_points: slice.length,
      mean_d18o_permil: d18s.length > 0 ? mean(d18s).toFixed(3) : '—',
      mean_moisture_z: Number(meanMz.toFixed(3)),
      sd_moisture_z: Number(sdMz.toFixed(3)),
      ols_slope_mz_per_cy: Number(olsCy.toFixed(3)),
      sens_slope_mz_per_cy: Number(sensPerCy.toFixed(3)),
      mk_z: Number(mkZ.toFixed(3)),
      mk_p: Number(mkP.toFixed(4)),
      mean_age_err_1s_yr: Number(avgErr1s.toFixed(1)),
      mc_mz_ci95_lo: Number(ciLo.toFixed(3)),
      mc_mz_ci95_hi: Number(ciHi.toFixed(3)),
      mc_regime_consistency_pct: Number(regPct.toFixed(1)),
      mc_trend_sign_pct: Number(trPct.toFixed(1)),
      climate_regime,
      grade,
    };
  }

  const formulaGRows: FormulaGRow[] = [];
  for (const task of allEpochTasks) {
    const rSah = evaluateFormulaG(
      'Sahiya Cave (SAH-AB_2023 + SAH-2)',
      sahiyaMaster,
      task,
    );
    if (rSah) formulaGRows.push(rSah);

    const rMaw = evaluateFormulaG(
      'Mawmluh Cave (MAW-Comp-Z)',
      mawmluhMaster,
      task,
    );
    if (rMaw) formulaGRows.push(rMaw);
  }

  fs.writeFileSync(
    path.join(DATA_DIR, 'paleo_formula_g_epochs.csv'),
    Papa.unparse(formulaGRows),
  );
  console.log(
    `Formula G epoch context: ${formulaGRows.length} cave × epoch evaluations (1,000 MC draws each) -> paleo_formula_g_epochs.csv`,
  );

  // 6. PRE-INSTRUMENTAL LONG-HORIZON ASTRONOMICAL VERIFICATION (Mawmluh 1081–1906 CE & Sahiya 500–2006 CE)
  const samv = loadSamvatsaraLabels(path.join(DATA_DIR, 'dj_4c2532d5.csv'));

  interface PreinstRule {
    rule_id: string;
    rule_label: string;
    cycle_period: string;
    claimed_direction: 'Wet (+)' | 'Dry (−)';
    uth_testability: string;
    score: (year: number) => number; // positive = rule predicts WET if Wet(+), or predicts DRY if Dry(-)
  }

  const PREINST_RULES: PreinstRule[] = [
    {
      rule_id: 'MH-01 (Padminī)',
      rule_label: 'Saturn in Eastern/Southern Rāśis (Meṣa–Kanyā, 31 May)',
      cycle_period: '29.46 yr (~14.7 yr dwell)',
      claimed_direction: 'Dry (−)',
      uth_testability: 'Testable at U/Th precision (dwell > 2×σ_age)',
      score: (year) => {
        const jd = toJD(year, 5, 31);
        const lon = norm360(planetTropicalLon('Saturn', jd) - ayanamsaLahiri(jd));
        const r = Math.floor(lon / 30);
        return r >= 0 && r <= 5 ? 1 : -1;
      },
    },
    {
      rule_id: 'JUP-SAT-SYN',
      rule_label: 'Jupiter–Saturn Synodic Conjunction Index (cos Δλ, 31 May)',
      cycle_period: '19.86 yr (Great Conjunction)',
      claimed_direction: 'Wet (+)',
      uth_testability: 'Testable at U/Th precision (period >> σ_age)',
      score: (year) => {
        const jd = toJD(year, 5, 31);
        const d = norm180(
          planetTropicalLon('Jupiter', jd) - planetTropicalLon('Saturn', jd),
        );
        return Math.cos(d * DEG2RAD);
      },
    },
    {
      rule_id: 'BS-08 / MM-1.35',
      rule_label: 'Jupiter in Auspicious Rain Rāśis (Meṣa, Vṛṣa, Karka, Dhanu, Kumbha)',
      cycle_period: '11.86 yr (~1 yr per rāśi)',
      claimed_direction: 'Wet (+)',
      uth_testability: 'Marginal (1-yr dwell vs ±3.5–10 yr U/Th σ)',
      score: (year) => {
        const jd = toJD(year, 5, 31);
        const lon = norm360(planetTropicalLon('Jupiter', jd) - ayanamsaLahiri(jd));
        const r = Math.floor(lon / 30);
        if (r === 0 || r === 1 || r === 3 || r === 8 || r === 10) return 1;
        if (r === 2 || r === 7 || r === 9 || r === 11) return -1;
        return 0;
      },
    },
    {
      rule_id: 'BS-10 / NM-31',
      rule_label: 'Saturn in Dry/Fiery Nakṣatras (Kṛttikā, Rohiṇī, Ārdrā, Maghā, Viśākhā, Mūla)',
      cycle_period: '29.46 yr (~1.1–2.2 yr dwell)',
      claimed_direction: 'Dry (−)',
      uth_testability: 'Marginal (multi-yr dwell vs ±3.5–10 yr U/Th σ)',
      score: (year) => {
        const jd = toJD(year, 5, 31);
        const lon = norm360(planetTropicalLon('Saturn', jd) - ayanamsaLahiri(jd));
        const nk = Math.floor(lon / (360 / 27));
        return nk === 2 || nk === 3 || nk === 5 || nk === 9 || nk === 15 || nk === 18
          ? 1
          : 0;
      },
    },
    {
      rule_id: 'MM-02 (Saṃvatsara)',
      rule_label: '60-Year Jovian Saṃvatsara Wet (+1) vs Drought (−1) Cycle',
      cycle_period: '60 yr cycle (1-yr steps)',
      claimed_direction: 'Wet (+)',
      uth_testability: 'Low annual resolvability (1-yr steps vs U/Th σ)',
      score: (year) => {
        const idx = ((((year - 1867) % 60) + 60) % 60) + 1;
        return samv.wetSet.has(idx) ? 1 : samv.drySet.has(idx) ? -1 : 0;
      },
    },
    {
      rule_id: 'BS-06 / KP-14',
      rule_label: 'Mars Leading Sun (0°–90° on 31 May)',
      cycle_period: '2.14 yr synodic cycle',
      claimed_direction: 'Dry (−)',
      uth_testability: 'Negative control (period < U/Th σ_age)',
      score: (year) => {
        const jd = toJD(year, 5, 31);
        const diff = norm360(planetTropicalLon('Mars', jd) - sunTropicalLon(jd));
        return diff > 0 && diff < 90 ? 1 : 0;
      },
    },
    {
      rule_id: 'BS-19 / NM-04',
      rule_label: 'Meṣa Saṅkrānti Benefic Weekday (Mon/Wed/Thu/Fri)',
      cycle_period: '1 yr high-frequency control',
      claimed_direction: 'Wet (+)',
      uth_testability: 'Negative control (annual flips smeared by U/Th σ)',
      score: (year) => {
        const wd = weekdayIST(findMesaSankrantiLahiri(year));
        return wd === 1 || wd === 3 || wd === 4 || wd === 5 ? 1 : -1;
      },
    },
  ];

  const sahiyaAnnualLong = interpolateAnnualSeries(
    sahiyaMaster.map((p) => ({ year_ce: p.year_ce, value: p.moisture_z })),
    500,
    2006,
  );
  const mawmluhAnnualLong = mawmluhMaster.map((p) => ({
    year: Math.round(p.year_ce),
    value: p.moisture_z,
  }));

  interface PreinstRow {
    cave: string;
    span: string;
    n_years: number;
    sigma_age_yr: number;
    rule_id: string;
    rule_label: string;
    cycle_period: string;
    claimed_direction: string;
    uth_testability: string;
    r_annual: number;
    rho_annual: number;
    r_5yr_smooth: number;
    n_eff_5yr: number;
    p_neff_5yr: number;
    perm_p_annual: number;
    boot_ci95_lo: number;
    boot_ci95_hi: number;
    age_jitter_sig_pct: number;
    bh_fdr_q: number;
    direction_match: string;
    verdict: string;
  }

  const preinstRows: PreinstRow[] = [];
  const datasets = [
    {
      cave: 'Mawmluh Cave (MAW-Comp-Z)',
      span: '1081–1906 CE',
      sigmaAge: 4.1,
      series: mawmluhAnnualLong,
    },
    {
      cave: 'Sahiya Cave (SAH-AB_2023)',
      span: '500–2006 CE',
      sigmaAge: 10.2,
      series: sahiyaAnnualLong,
    },
  ];

  for (const ds of datasets) {
    const years = ds.series.map((d) => d.year);
    const mzAnn = ds.series.map((d) => d.value);
    const mz5 = rollingMean(mzAnn, 5);
    const n = years.length;

    for (const rule of PREINST_RULES) {
      const rawScores = years.map((y) => rule.score(y));
      // Align expected sign with Moisture Index M_z (+ = wetter):
      // For Wet(+) rules, expected r > 0; for Dry(-) rules, expected r < 0.
      const expectedSign = rule.claimed_direction === 'Wet (+)' ? 1 : -1;
      const rAnn = pearsonR(rawScores, mzAnn);
      const rhoAnn = spearmanRho(rawScores, mzAnn);

      const s5 = rollingMean(rawScores, 5);
      const r5 = pearsonR(s5, mz5);
      const neff5 = neffBretherton(n, lag1Autocorr(s5), lag1Autocorr(mz5));
      const pNeff5 = pFromRNeff(r5, neff5);

      // 1,000-rep circular shift permutation test (preserves full autocorrelation of both series!)
      let permExceed = 0;
      const N_PERM = 1000;
      for (let rep = 0; rep < N_PERM; rep++) {
        const shift = 1 + Math.floor(rng() * (n - 2));
        const shiftedMz = new Array<number>(n);
        for (let i = 0; i < n; i++) shiftedMz[i] = mzAnn[(i + shift) % n];
        const rPerm = pearsonR(rawScores, shiftedMz);
        if (Math.abs(rPerm) >= Math.abs(rAnn)) permExceed++;
      }
      const permP = (permExceed + 1) / (N_PERM + 1);

      // 500-rep 10-year circular block bootstrap 95% CI for r_annual
      const blockLen = 10;
      const nBlocks = Math.ceil(n / blockLen);
      const bootRs: number[] = [];
      for (let b = 0; b < 500; b++) {
        const bx: number[] = [];
        const by: number[] = [];
        for (let k = 0; k < nBlocks; k++) {
          const st = Math.floor(rng() * n);
          for (let j = 0; j < blockLen && bx.length < n; j++) {
            const idx = (st + j) % n;
            bx.push(rawScores[idx]);
            by.push(mzAnn[idx]);
          }
        }
        bootRs.push(pearsonR(bx, by));
      }
      const ciLo = quantile(bootRs, 0.025);
      const ciHi = quantile(bootRs, 0.975);

      // U/Th Age-Jitter Sensitivity: shift proxy by integer years ~ N(0, sigmaAge) across 200 draws
      let jitterSig = 0;
      const N_JIT = 200;
      for (let j = 0; j < N_JIT; j++) {
        const lag = Math.round(randNormal(rng) * ds.sigmaAge);
        const xJ: number[] = [];
        const yJ: number[] = [];
        for (let i = 0; i < n; i++) {
          const yi = i + lag;
          if (yi >= 0 && yi < n) {
            xJ.push(s5[i]);
            yJ.push(mz5[yi]);
          }
        }
        if (xJ.length > 30) {
          const rJ = pearsonR(xJ, yJ);
          const nJ = neffBretherton(xJ.length, lag1Autocorr(xJ), lag1Autocorr(yJ));
          const pJ = pFromRNeff(rJ, nJ);
          if (pJ < 0.05 && rJ * expectedSign > 0) jitterSig++;
        }
      }
      const jitterPct = (jitterSig / N_JIT) * 100;

      const dirMatch = r5 * expectedSign > 0 ? 'Matches Claim' : 'Opposite Sign';

      preinstRows.push({
        cave: ds.cave,
        span: ds.span,
        n_years: n,
        sigma_age_yr: ds.sigmaAge,
        rule_id: rule.rule_id,
        rule_label: rule.rule_label,
        cycle_period: rule.cycle_period,
        claimed_direction: rule.claimed_direction,
        uth_testability: rule.uth_testability,
        r_annual: Number(rAnn.toFixed(4)),
        rho_annual: Number(rhoAnn.toFixed(4)),
        r_5yr_smooth: Number(r5.toFixed(4)),
        n_eff_5yr: Number(neff5.toFixed(1)),
        p_neff_5yr: Number(pNeff5.toFixed(4)),
        perm_p_annual: Number(permP.toFixed(4)),
        boot_ci95_lo: Number(ciLo.toFixed(4)),
        boot_ci95_hi: Number(ciHi.toFixed(4)),
        age_jitter_sig_pct: Number(jitterPct.toFixed(1)),
        bh_fdr_q: 1,
        direction_match: dirMatch,
        verdict: '',
      });
    }
  }

  // Apply BH-FDR across all 14 cave × rule pre-instrumental tests using min(p_neff_5yr, perm_p_annual)
  const qVals = bhFdr(
    preinstRows.map((r) => Math.min(r.p_neff_5yr, r.perm_p_annual)),
  );
  for (let i = 0; i < preinstRows.length; i++) {
    const r = preinstRows[i];
    r.bh_fdr_q = Number(qVals[i].toFixed(4));
    const matches = r.direction_match === 'Matches Claim';
    if (matches && r.bh_fdr_q < 0.05 && r.age_jitter_sig_pct >= 50) {
      r.verdict = 'SUPPORTED (Pre-Instrumental)';
    } else if (matches && (r.p_neff_5yr < 0.05 || r.perm_p_annual < 0.05)) {
      r.verdict = 'INCONCLUSIVE (Fails BH-FDR or U/Th Age-Jitter)';
    } else {
      r.verdict = 'NOT SUPPORTED (Null Result)';
    }
  }

  fs.writeFileSync(
    path.join(DATA_DIR, 'paleo_preinstrumental_astro_tests.csv'),
    Papa.unparse(preinstRows),
  );

  // Print concise executive diagnostic tables to stdout
  console.log('\n--- 1. FILE AUDIT SUMMARY ---');
  for (const a of auditRows) {
    console.log(
      `  ${a.entity_id.padEnd(24)} | n=${String(a.n_isotopes).padStart(4)} | U/Th=${String(a.n_uth_dates).padStart(2)} | ${a.year_start_ce}..${a.year_end_ce} CE | σ1=${a.mean_age_err_1s_yr}yr | ${a.used_in_master}`,
    );
  }

  console.log('\n--- 2. INSTRUMENTAL CALIBRATION (5-yr & 10-yr smoothing) ---');
  for (const c of calibRows.filter((x) => x.smoothing_yr >= 5)) {
    console.log(
      `  ${c.cave.slice(0, 14).padEnd(14)} vs ${c.region_code.padEnd(3)} (${c.smoothing_yr}yr, ${c.overlap_span}, n=${c.n_years}): r=${c.pearson_r_moisture.toFixed(3)}, rho=${c.spearman_rho_moisture.toFixed(3)}, Neff=${c.n_eff}, p=${c.p_neff}`,
    );
  }

  console.log('\n--- 3. FORMULA G EPOCH CONTEXT ---');
  for (const g of formulaGRows) {
    console.log(
      `  ${g.cave.slice(0, 10).padEnd(10)} | ${g.epoch_id.padEnd(16)} (${g.epoch_range.padEnd(13)}) | n=${String(g.n_points).padStart(4)} | M_z=${g.mean_moisture_z.toFixed(2)} [${g.mc_mz_ci95_lo.toFixed(2)},${g.mc_mz_ci95_hi.toFixed(2)}] | Sen=${g.sens_slope_mz_per_cy.toFixed(2)}/cy | MK p=${g.mk_p.toFixed(3)} | ${g.climate_regime}`,
    );
  }

  console.log('\n--- 4. PRE-INSTRUMENTAL ASTRONOMICAL TESTS ---');
  for (const t of preinstRows) {
    console.log(
      `  ${t.cave.slice(0, 10).padEnd(10)} | ${t.rule_id.padEnd(18)} | r_ann=${t.r_annual.toFixed(3)} (perm p=${t.perm_p_annual.toFixed(3)}) | r_5yr=${t.r_5yr_smooth.toFixed(3)} (p_neff=${t.p_neff_5yr.toFixed(3)}) | jitter=${t.age_jitter_sig_pct}% | q=${t.bh_fdr_q.toFixed(3)} | ${t.verdict}`,
    );
  }
}

main();
