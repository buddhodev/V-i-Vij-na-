/**
 * Ingest IITM Longest Instrumental Rainfall Series (1813–2006, 8 regions in mm)
 * and the 306-station IITM Rain-Gauge Network Metadata (`iitm-imr-stn_3e43b192.txt`).
 *
 * Outputs (in public/assets/aistudio/):
 *   - iitm_extended_1813_2006_mm.csv
 *   - iitm_stations_306.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

interface RegionalFileSpec {
  code: string;
  name: string;
  filename: string;
}

const REGIONAL_FILES: RegionalFileSpec[] = [
  {
    code: 'AI',
    name: 'Whole India (AI, 1813–2006)',
    filename: 'Whole_India__AI__1813-2006_633a217e.txt',
  },
  {
    code: 'SPI',
    name: 'South Peninsular India (SPI, 1813–2006)',
    filename: 'South_Peninsular_India__SPI__1813-2006_fdb41a0b.txt',
  },
  {
    code: 'WPI',
    name: 'West Peninsular India (WPI, 1817–2006)',
    filename: 'West_Peninsular_India__WPI__1817-2006_b56cc4ff.txt',
  },
  {
    code: 'NWI',
    name: 'North West India (NWI, 1826–2006)',
    filename: 'North_West_India__NWI__1826-2006_9166783f.txt',
  },
  {
    code: 'NEI',
    name: 'North East India (NEI, 1829–2006)',
    filename: 'North_East_India__NEI__1829-2006_d486d496.txt',
  },
  {
    code: 'NCI',
    name: 'North Central India (NCI, 1831–2006)',
    filename: 'North_Central_India__NCI__1831-2006_c426b400.txt',
  },
  {
    code: 'NMI',
    name: 'North Mountainous India (NMI, 1844–2006)',
    filename: 'North_Mountainous_India__NMI__1844-2006_ea35e06a.txt',
  },
  {
    code: 'EPI',
    name: 'East Peninsular India (EPI, 1848–2006)',
    filename: 'East_Peninsular_India__EPI__1848-2006_676ab49d.txt',
  },
];

/**
 * Fixed-width column parser for IITM 1813–2006 files.
 * Handles blank monthly/seasonal entries cleanly (e.g., WPI 1817–1825 has JJAS only; NWI 1832–1842 is blank).
 */
function parseIitmRegionalFile(
  filePath: string,
  spec: RegionalFileSpec,
): Array<Record<string, string | number>> {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  // Locate header line starting with YEAR
  const headerIdx = lines.findIndex((l) => /^\s*YEAR\s+J\s+F\s+M/i.test(l));
  if (headerIdx < 0) {
    throw new Error(`YEAR header not found in ${spec.filename}`);
  }
  const headerLine = lines[headerIdx];
  const colNames = [
    'YEAR',
    'J',
    'F',
    'M',
    'A',
    'M2',
    'J2',
    'JU',
    'A2',
    'S',
    'O',
    'N',
    'D',
    'ANN',
    'JF',
    'MAM',
    'JJAS',
    'OND',
  ];
  // Extract exact right-aligned end-positions of each header token
  const tokenRegex = /\S+/g;
  const ends: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(headerLine)) !== null) {
    ends.push(match.index + match[0].length);
  }
  if (ends.length !== 18) {
    throw new Error(
      `Expected 18 columns in ${spec.filename}, got ${ends.length}`,
    );
  }

  const out: Array<Record<string, string | number>> = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!/^\s*\d{4}/.test(line)) continue;
    const year = Number(line.slice(0, ends[0]).trim());
    if (!Number.isFinite(year) || year < 1800 || year > 2050) continue;

    // Slice each fixed-width column using header token end positions
    const vals: (number | null)[] = [];
    for (let c = 1; c < 18; c++) {
      const start = ends[c - 1];
      const end = c === 17 ? line.length : ends[c];
      const raw = line.slice(start, end).trim();
      if (!raw) {
        vals.push(null);
      } else {
        const num = Number(raw);
        vals.push(Number.isFinite(num) ? num : null);
      }
    }

    const [
      JAN,
      FEB,
      MAR,
      APR,
      MAY,
      JUN,
      JUL,
      AUG,
      SEP,
      OCT,
      NOV,
      DEC,
      ANN,
      JF,
      MAM,
      JJAS,
      OND,
    ] = vals;

    // Require valid JJAS (or compute from JUN+JUL+AUG+SEP if all 4 exist)
    const jjasVal =
      JJAS !== null
        ? JJAS
        : JUN !== null && JUL !== null && AUG !== null && SEP !== null
          ? Number((JUN + JUL + AUG + SEP).toFixed(1))
          : null;
    if (jjasVal === null) continue;

    out.push({
      region_code: spec.code,
      region: spec.name,
      year,
      JAN: JAN ?? '',
      FEB: FEB ?? '',
      MAR: MAR ?? '',
      APR: APR ?? '',
      MAY: MAY ?? '',
      JUN: JUN ?? '',
      JUL: JUL ?? '',
      AUG: AUG ?? '',
      SEP: SEP ?? '',
      OCT: OCT ?? '',
      NOV: NOV ?? '',
      DEC: DEC ?? '',
      JF: JF ?? '',
      MAM: MAM ?? '',
      JJAS: jjasVal,
      OND: OND ?? '',
      ANN: ANN ?? '',
    });
  }
  return out;
}

function parseStationsFile(
  filePath: string,
): Array<Record<string, string | number>> {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const stations: Array<Record<string, string | number>> = [];
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith('---') || line.startsWith('District')) continue;
    // Match Lat (e.g. 2637N) and Lon (e.g. 9247E) + optional Alt (e.g. 79M)
    const coordMatch = line.match(/(\d{4})N\s+(\d{4})E\s*(\d*)M?/);
    if (!coordMatch) continue;
    const latRaw = coordMatch[1];
    const lonRaw = coordMatch[2];
    const altRaw = coordMatch[3];
    const latDeg =
      Number(latRaw.slice(0, 2)) + Number(latRaw.slice(2, 4)) / 60;
    const lonDeg =
      Number(lonRaw.slice(0, 2)) + Number(lonRaw.slice(2, 4)) / 60;
    const district = line.slice(0, 18).trim();
    const midChunk = line.slice(17, coordMatch.index).trim();
    const subDivMatch = midChunk.match(/^(\d{2}\.\D+)/);
    const rawSubdiv = subDivMatch
      ? subDivMatch[1].trim()
      : line.slice(18, 41).replace(/\s+\d+$/, '').trim();
    const subdivision = rawSubdiv.replace(/\.\s+/g, '.').replace(/\s+/g, ' ').trim();
    const wmoMatch = midChunk
      .slice(subDivMatch ? subDivMatch[1].length : 0)
      .replace(/\s+/g, '')
      .trim();

    stations.push({
      district,
      subdivision,
      wmo_no: wmoMatch,
      lat_deg: Number(latDeg.toFixed(3)),
      lon_deg: Number(lonDeg.toFixed(3)),
      alt_m: altRaw ? Number(altRaw) : '',
    });
  }
  return stations;
}

function main() {
  const dataDir = path.resolve(process.cwd(), 'public/assets/aistudio');
  const allRows: Array<Record<string, string | number>> = [];

  for (const spec of REGIONAL_FILES) {
    const fp = path.join(dataDir, spec.filename);
    const rows = parseIitmRegionalFile(fp, spec);
    const years = rows.map((r) => Number(r.year));
    const minY = Math.min(...years);
    const maxY = Math.max(...years);
    const meanJjas =
      rows.reduce((s, r) => s + Number(r.JJAS), 0) / rows.length;
    console.log(
      `Parsed ${spec.code.padEnd(4)} (${spec.name.padEnd(40)}): ${String(rows.length).padStart(3)} valid JJAS yrs (${minY}–${maxY}), mean=${meanJjas.toFixed(1)} mm`,
    );
    allRows.push(...rows);
  }

  fs.writeFileSync(
    path.join(dataDir, 'iitm_extended_1813_2006_mm.csv'),
    Papa.unparse(allRows),
  );

  const stations = parseStationsFile(
    path.join(dataDir, 'iitm-imr-stn_3e43b192.txt'),
  );
  console.log(
    `Parsed IITM station catalog: ${stations.length} rain-gauge stations across ${new Set(stations.map((s) => s.subdivision)).size} subdivisions`,
  );
  fs.writeFileSync(
    path.join(dataDir, 'iitm_stations_306.csv'),
    Papa.unparse(stations),
  );
}

main();
