import type { RainfallRecord } from './loaders';
import { riskLabel } from './loaders';
import { REGION_KEY, RISK_KEY, TEXT, type Language } from './translations';

/**
 * Historical report generator (English, Hindi, Sanskrit).
 * Never implies that rainfall observations are forecasts.
 */
export function reportMarkdown(
  row: RainfallRecord,
  language: Language = 'en',
): string {
  const tr = TEXT[language];
  const region = tr[REGION_KEY[row.region]];
  const cls = tr[RISK_KEY[riskLabel(row.anomaly_pct)]];
  const year = row.year;
  const obs = row.JJAS;
  const normal = row.reference_mm;
  const anomaly = row.anomaly_pct;

  const msg =
    language === 'en'
      ? anomaly < -10
        ? 'The selected historical season recorded rainfall below the fixed reference average.'
        : anomaly > 10
          ? 'The selected historical season recorded rainfall above the fixed reference average.'
          : 'The selected historical season was close to the fixed reference average.'
      : language === 'hi'
        ? anomaly < -10
          ? 'चुने गए ऐतिहासिक मौसम में वर्षा संदर्भ औसत से कम रही।'
          : anomaly > 10
            ? 'चुने गए ऐतिहासिक मौसम में वर्षा संदर्भ औसत से अधिक रही।'
            : 'चुने गए ऐतिहासिक मौसम में वर्षा संदर्भ औसत के आसपास रही।'
        : anomaly < -10
          ? 'चयनिते ऐतिहासिक-प्रावृट्काले वृष्टिः निर्धारित-सन्दर्भमाध्यात् न्यूना अभवत्।'
          : anomaly > 10
            ? 'चयनिते ऐतिहासिक-प्रावृट्काले वृष्टिः निर्धारित-सन्दर्भमाध्यात् अधिका अभवत्।'
            : 'चयनिते ऐतिहासिक-प्रावृट्काले वृष्टिः निर्धारित-सन्दर्भमाध्यस्य समीपे आसीत्।';

  const sign = anomaly >= 0 ? '+' : '';
  return (
    `# ${tr.app} — ${tr.report_title}\n\n` +
    `- **${tr.region}:** ${region}\n` +
    `- **${tr.year}:** ${year}\n` +
    `- **${tr.observed}:** ${obs.toFixed(1)} mm\n` +
    `- **${tr.reference} (1871–1995):** ${normal.toFixed(1)} mm\n` +
    `- **${tr.anomaly}:** ${sign}${anomaly.toFixed(1)}%\n` +
    `- **${tr.category}:** ${cls}\n\n` +
    `## ${tr.interpretation}\n${msg}\n\n` +
    `## ${tr.impact}\n${tr.impact_hint}\n\n` +
    `---\n${tr.measurement}\n\n${tr.disclaimer}\n` +
    `${tr.classification_notice}\n`
  );
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string,
  withUtf8Bom = false,
): void {
  const payload = withUtf8Bom ? `\uFEFF${content}` : content;
  const blob = new Blob([payload], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsvString(
  headers: string[],
  rows: Record<string, unknown>[],
): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h])).join(','),
  );
  return [headerLine, ...bodyLines].join('\n');
}
