import Papa from 'papaparse';
import type { ModelName, RainfallClass, RegionName } from './translations';

export interface RainfallRecord {
  region: RegionName;
  year: number;
  JAN: number;
  FEB: number;
  MAR: number;
  APR: number;
  MAY: number;
  JUN: number;
  JUL: number;
  AUG: number;
  SEP: number;
  OCT: number;
  NOV: number;
  DEC: number;
  JF: number;
  MAM: number;
  JJAS: number;
  OND: number;
  ANN: number;
  reference_mm: number;
  anomaly_pct: number;
  rainfall_class: RainfallClass;
}

export interface WholeIndiaArchiveRecord {
  year: number;
  JAN: number;
  FEB: number;
  MAR: number;
  APR: number;
  MAY: number;
  JUN: number;
  JUL: number;
  AUG: number;
  SEP: number;
  OCT: number;
  NOV: number;
  DEC: number;
  ANN: number;
  JF: number;
  MAM: number;
  JJAS: number;
  OND: number;
  reference_mm: number;
  anomaly_pct: number;
  rainfall_class: RainfallClass;
}

export interface TraditionalRule {
  ruleId: string;
  methodCategory: string;
  methodSubCategory: string;
  criteria: string;
  resultCategory: string;
  resultSubCategory: string;
  result: string;
  sourceText: string;
  verse: string;
  verseNumber: string;
  extraNote: string;
}

export interface HoldoutPrediction {
  region: RegionName;
  year: number;
  model: ModelName;
  observed_mm: number;
  predicted_mm: number;
  observed_anomaly_pct: number;
  predicted_anomaly_pct: number;
  actual_class: RainfallClass;
  predicted_class: RainfallClass;
  reference_mm: number;
}

export interface RegionModelScore {
  region: RegionName;
  model: ModelName;
  n_test_years: number;
  mae_mm: number;
  rmse_mm: number;
  balanced_accuracy: number;
  macro_f1: number;
}

export interface AppDataset {
  rainfall: RainfallRecord[];
  wholeIndiaArchive: WholeIndiaArchiveRecord[];
  rules: TraditionalRule[];
  predictions: HoldoutPrediction[];
  scores: RegionModelScore[];
}

export function riskLabel(anomalyPct: number, threshold = 10.0): RainfallClass {
  if (anomalyPct < -threshold) return 'Below normal';
  if (anomalyPct > threshold) return 'Above normal';
  return 'Near normal';
}

async function fetchCsvText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load dataset ${url} (${res.status})`);
  }
  return res.text();
}

function parseCsvRows<T extends Record<string, string>>(text: string): T[] {
  const parsed = Papa.parse<T>(text, {
    header: true,
    skipEmptyLines: 'greedy',
  });
  return parsed.data;
}

export async function loadAllDatasets(): Promise<AppDataset> {
  const [rainText, archiveText, rulesText, predsText, scoresText] =
    await Promise.all([
      fetchCsvText('/assets/aistudio/rainfall_clean_mm_6b4ab5ac.csv'),
      fetchCsvText(
        '/assets/aistudio/All_India_Monthly_and_Seasonal_Rainfall__mm__Series___Whole_India.xlsx_-_Whole_India_e695533b.csv',
      ),
      fetchCsvText('/assets/aistudio/traditional_rules_833fc647.csv'),
      fetchCsvText('/assets/aistudio/holdout_predictions_c8a65e77.csv'),
      fetchCsvText('/assets/aistudio/evaluation_by_region_0f8f9738.csv'),
    ]);

  const rawRain = parseCsvRows<Record<string, string>>(rainText);
  const numericRain = rawRain
    .filter((r) => r.region && r.year)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      year: Number(r.year),
      JAN: Number(r.JAN),
      FEB: Number(r.FEB),
      MAR: Number(r.MAR),
      APR: Number(r.APR),
      MAY: Number(r.MAY),
      JUN: Number(r.JUN),
      JUL: Number(r.JUL),
      AUG: Number(r.AUG),
      SEP: Number(r.SEP),
      OCT: Number(r.OCT),
      NOV: Number(r.NOV),
      DEC: Number(r.DEC),
      JF: Number(r.JF),
      MAM: Number(r.MAM),
      JJAS: Number(r.JJAS),
      OND: Number(r.OND),
      ANN: Number(r.ANN),
    }));

  // Compute fixed 1871–1995 training-era per-region reference mean (no holdout leakage)
  const sumByRegion = new Map<string, { sum: number; count: number }>();
  for (const row of numericRain) {
    if (row.year >= 1871 && row.year <= 1995) {
      const entry = sumByRegion.get(row.region) ?? { sum: 0, count: 0 };
      entry.sum += row.JJAS;
      entry.count += 1;
      sumByRegion.set(row.region, entry);
    }
  }
  const refByRegion = new Map<string, number>();
  for (const [reg, { sum, count }] of sumByRegion.entries()) {
    refByRegion.set(reg, sum / count);
  }

  const rainfall: RainfallRecord[] = numericRain
    .map((row) => {
      const reference_mm = refByRegion.get(row.region) ?? 0;
      const anomaly_pct = (row.JJAS / reference_mm - 1) * 100;
      return {
        ...row,
        reference_mm,
        anomaly_pct,
        rainfall_class: riskLabel(anomaly_pct),
      };
    })
    .sort((a, b) =>
      a.region === b.region ? a.year - b.year : a.region.localeCompare(b.region),
    );

  // Parse stored 1901–2024 Whole-India examination archive (skipping secondary label row)
  const rawArchive = parseCsvRows<Record<string, string>>(archiveText);
  const numericArchive = rawArchive
    .filter((r) => /^\d{4}$/.test((r['Year'] ?? '').trim()))
    .map((r) => ({
      year: Number(r['Year']),
      JAN: Number(r['Jan']),
      FEB: Number(r['Feb']),
      MAR: Number(r['Mar']),
      APR: Number(r['Apr']),
      MAY: Number(r['May']),
      JUN: Number(r['Jun']),
      JUL: Number(r['Jul']),
      AUG: Number(r['Aug']),
      SEP: Number(r['Sep']),
      OCT: Number(r['Oct']),
      NOV: Number(r['Nov']),
      DEC: Number(r['Dec']),
      ANN: Number(r['Annual']),
      JF: Number(r['Winter Season']),
      MAM: Number(r['Pre-Monsoon Season']),
      JJAS: Number(r['Monsoon Season']),
      OND: Number(r['Post-Monsoon Season']),
    }))
    .sort((a, b) => a.year - b.year);

  const archiveRefRows = numericArchive.filter(
    (r) => r.year >= 1901 && r.year <= 1995,
  );
  const archiveRefMean =
    archiveRefRows.length > 0
      ? archiveRefRows.reduce((acc, r) => acc + r.JJAS, 0) /
        archiveRefRows.length
      : 0;

  const wholeIndiaArchive: WholeIndiaArchiveRecord[] = numericArchive.map(
    (row) => {
      const anomaly_pct =
        archiveRefMean > 0 ? (row.JJAS / archiveRefMean - 1) * 100 : 0;
      return {
        ...row,
        reference_mm: archiveRefMean,
        anomaly_pct,
        rainfall_class: riskLabel(anomaly_pct),
      };
    },
  );

  const rawRules = parseCsvRows<Record<string, string>>(rulesText);
  const rules: TraditionalRule[] = rawRules
    .filter(
      (r) =>
        (r['Method Category'] ?? '').trim().length > 0 ||
        (r['Criteria'] ?? '').trim().length > 0,
    )
    .map((r, idx) => ({
      ruleId: `TEK-${String(idx + 1).padStart(2, '0')}`,
      methodCategory: (r['Method Category'] ?? '').trim(),
      methodSubCategory: (r['Method Sub-Category'] ?? '').trim(),
      criteria: (r['Criteria'] ?? '').trim(),
      resultCategory: (r['Result Category'] ?? '').trim(),
      resultSubCategory: (r['Result Sub Category'] ?? '').trim(),
      result: (r['Result'] ?? '').trim(),
      sourceText: (r['Source Text'] ?? '').trim(),
      verse: (r['Verse'] ?? '').replace(/\r\n/g, '\n').trim(),
      verseNumber: (r['Verse Number'] ?? '').trim(),
      extraNote: (r['Extra Note'] ?? '').trim(),
    }));

  const rawPreds = parseCsvRows<Record<string, string>>(predsText);
  const predictions: HoldoutPrediction[] = rawPreds
    .filter((r) => r.region && r.year && r.model)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      year: Number(r.year),
      model: r.model.trim() as ModelName,
      observed_mm: Number(r.observed_mm),
      predicted_mm: Number(r.predicted_mm),
      observed_anomaly_pct: Number(r.observed_anomaly_pct),
      predicted_anomaly_pct: Number(r.predicted_anomaly_pct),
      actual_class: r.actual_class.trim() as RainfallClass,
      predicted_class: r.predicted_class.trim() as RainfallClass,
      reference_mm: Number(r.reference_mm),
    }));

  const rawScores = parseCsvRows<Record<string, string>>(scoresText);
  const scores: RegionModelScore[] = rawScores
    .filter((r) => r.region && r.model)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      model: r.model.trim() as ModelName,
      n_test_years: Number(r.n_test_years),
      mae_mm: Number(r.mae_mm),
      rmse_mm: Number(r.rmse_mm),
      balanced_accuracy: Number(r.balanced_accuracy),
      macro_f1: Number(r.macro_f1),
    }));

  return { rainfall, wholeIndiaArchive, rules, predictions, scores };
}
