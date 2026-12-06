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

export type CorpusName =
  | 'Kṛṣi Parāśara'
  | 'Bṛhat Saṃhitā'
  | 'Nāradīya Mayūracitra'
  | 'Narapati Jayacaryā'
  | 'Gārgī Saṃhitā';

export const CORPORA: readonly CorpusName[] = [
  'Kṛṣi Parāśara',
  'Bṛhat Saṃhitā',
  'Nāradīya Mayūracitra',
  'Narapati Jayacaryā',
  'Gārgī Saṃhitā',
] as const;

export interface TraditionalRule {
  ruleId: string;
  corpus: CorpusName;
  methodCategory: string;
  methodSubCategory: string;
  criteria: string;
  resultCategory: string;
  resultSubCategory: string;
  result: string;
  sourceText: string;
  chapterSection: string;
  verse: string;
  verseNumber: string;
  englishTranslation: string;
  pdfPage: string;
  extraNote: string;
}

export interface EditorialNote {
  item: string;
  note: string;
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

export interface AstroRuleAuditRow {
  rule_id: string;
  source_texts: string;
  verse_ref: string;
  condition: string;
  claimed_direction: string;
  n_active: number;
  n_inactive: number;
  mean_anom_active_pct: number;
  mean_anom_inactive_pct: number;
  diff_pct: number;
  diff_mm: number;
  p_value: number;
  fdr_q_value: number;
  holdout_diff_pct: number;
  sign_match_full: string;
  sign_match_holdout: string;
  verdict: string;
}

export interface AstroFeatureRecord {
  year: number;
  caitra_weekday: number;
  caitra_benefic_score: number;
  mesa_time_score: number;
  mesa_weekday_benefic: number;
  samudra_cakra_score: number;
  makara_weekday_benefic: number;
  saptanadi_water_balance: number;
  mars_ahead_of_sun: number;
  jupiter_sidereal_sin: number;
  jupiter_sidereal_cos: number;
  saturn_mars_dry_naks: number;
  venus_jupiter_sep_cos: number;
  phalguna_rohini_yoga: number;
  gs_karttika_purnima_score: number;
  gs_venus_combust_phalguna: number;
  gs_five_sundays_caitra: number;
  gs_jyestha_pratipada_score: number;
  mesa_date_ist: string;
  caitra_date_ist: string;
  jupiter_naks_idx: number;
  mars_in_leo_or_dry: number;
}

export interface RollingCvRow {
  region: RegionName;
  scheme: 'Expanding Window' | 'Sliding Window (50 yr)';
  model: string;
  n_test_years: number;
  test_window: string;
  mae_mm: number;
  rmse_mm: number;
  mape_pct: number;
  skill_vs_naive_pct: number;
  skill_vs_clim_pct: number;
  beats_naive: string;
  beats_clim: string;
  boot_delta_mae_vs_clim_mm: number;
  boot_ci_low_mm: number;
  boot_ci_high_mm: number;
  boot_prob_beats_clim_pct: number;
  resid_bias_mm: number;
  resid_std_mm: number;
  lag1_acf: number;
  lb_q5: number;
  lb_p5: number;
  lb_q10: number;
  lb_p10: number;
  white_noise_verdict: string;
}

export interface Holdout8020Row {
  region: RegionName;
  model: string;
  train_window: string;
  test_window: string;
  n_train: number;
  n_test: number;
  mae_mm: number;
  rmse_mm: number;
  mape_pct: number;
  skill_vs_naive_pct: number;
  skill_vs_clim_pct: number;
  beats_naive: string;
  beats_clim: string;
  lb_q5: number;
  lb_p5: number;
  white_noise_verdict: string;
}

export interface ResidualAcfRow {
  region: RegionName;
  model: string;
  lag: number;
  acf: number;
  ci_bound: number;
  lb_q5: number;
  lb_p5: number;
  lb_q10: number;
  lb_p10: number;
}

export interface BlockBootstrapRuleRow {
  rule_id: string;
  source_texts: string;
  verse_ref: string;
  condition: string;
  claimed_direction: string;
  obs_diff_pct: number;
  block_len_yrs: number;
  n_replications: number;
  boot_ci_low_pct: number;
  boot_ci_high_pct: number;
  ci_includes_zero: string;
  perm_p_value: number;
  block_boot_p_value: number;
  block_boot_fdr_q: number;
}

export interface AppDataset {
  rainfall: RainfallRecord[];
  wholeIndiaArchive: WholeIndiaArchiveRecord[];
  rules: TraditionalRule[];
  editorialNotes: EditorialNote[];
  predictions: HoldoutPrediction[];
  scores: RegionModelScore[];
  ruleAudit: AstroRuleAuditRow[];
  astroFeatures: AstroFeatureRecord[];
  rollingCv: RollingCvRow[];
  holdout8020: Holdout8020Row[];
  residualsAcf: ResidualAcfRow[];
  blockBootstrapRules: BlockBootstrapRuleRow[];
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

function normalizeClassicalRuleRows(
  rows: Record<string, string>[],
  prefix: string,
  corpus: CorpusName,
): TraditionalRule[] {
  return rows
    .filter(
      (r) =>
        (r['Indicator / Condition'] ?? '').trim().length > 0 ||
        (r['Predicted Outcome'] ?? '').trim().length > 0,
    )
    .map((r, idx) => {
      const seqNum = (r['#'] ?? '').trim() || String(idx + 1);
      const chapter = (r['Chapter / Section'] ?? '').trim();
      const pdfPage = (r['PDF Page'] ?? '').trim();
      const translation = (r['English Translation'] ?? '').trim();
      return {
        ruleId: `${prefix}-${String(seqNum).padStart(3, '0')}`,
        corpus,
        methodCategory: (r['Domain'] ?? 'Astronomical').trim(),
        methodSubCategory: (r['Method Type'] ?? '').trim(),
        criteria: (r['Indicator / Condition'] ?? '').trim(),
        resultCategory: (r['Parameter'] ?? '').trim(),
        resultSubCategory: (r['Prediction Type'] ?? '').trim(),
        result: (r['Predicted Outcome'] ?? '').trim(),
        sourceText: (r['Source Text'] ?? corpus).trim(),
        chapterSection: chapter,
        verse: (r['Sanskrit Verse (as printed)'] ?? '')
          .replace(/\r\n/g, '\n')
          .trim(),
        verseNumber: (r['Verse No.'] ?? '').trim(),
        englishTranslation: translation,
        pdfPage,
        extraNote: [
          chapter ? `Section: ${chapter}` : '',
          pdfPage ? `PDF p. ${pdfPage}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      };
    });
}

export async function loadAllDatasets(): Promise<AppDataset> {
  const [
    rainText,
    archiveText,
    kpRulesText,
    bsRulesText,
    nmRulesText,
    njRulesText,
    gsRulesText,
    notesText,
    predsText,
    scoresText,
    auditText,
    astroFeatText,
    rollingCvText,
    holdout8020Text,
    residualsAcfText,
    blockBootText,
  ] = await Promise.all([
    fetchCsvText('/assets/aistudio/rainfall_clean_mm_6b4ab5ac.csv'),
    fetchCsvText(
      '/assets/aistudio/All_India_Monthly_and_Seasonal_Rainfall__mm__Series___Whole_India.xlsx_-_Whole_India_e695533b.csv',
    ),
    fetchCsvText('/assets/aistudio/traditional_rules_833fc647.csv'),
    fetchCsvText(
      '/assets/aistudio/Astronomical_Rain_Rules_BS_Narada_Narapati-Brihat_Samhita_28e06446.csv',
    ),
    fetchCsvText(
      '/assets/aistudio/Astronomical_Rain_Rules_BS_Narada_Narapati-Narada_Mayuracitra_e18189c7.csv',
    ),
    fetchCsvText(
      '/assets/aistudio/Astronomical_Rain_Rules_BS_Narada_Narapati-Narapati_Jayacarya_3f2a5334.csv',
    ),
    fetchCsvText('/assets/aistudio/Astronomical_Rain_Rules_Gargi_Samhita.csv'),
    fetchCsvText(
      '/assets/aistudio/Astronomical_Rain_Rules_BS_Narada_Narapati-Notes_8094c7d7.csv',
    ),
    fetchCsvText('/assets/aistudio/astro_ablation_predictions.csv'),
    fetchCsvText('/assets/aistudio/astro_ablation_scores.csv'),
    fetchCsvText('/assets/aistudio/astro_rule_audit.csv'),
    fetchCsvText('/assets/aistudio/astro_features_1871_2016.csv'),
    fetchCsvText('/assets/aistudio/validation_rolling_cv.csv'),
    fetchCsvText('/assets/aistudio/validation_holdout_80_20.csv'),
    fetchCsvText('/assets/aistudio/validation_residuals_acf.csv'),
    fetchCsvText('/assets/aistudio/validation_block_bootstrap_rules.csv'),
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

  // 1. Kṛṣi Parāśara (18 astronomical-only rules)
  const kpRules: TraditionalRule[] = parseCsvRows<Record<string, string>>(
    kpRulesText,
  )
    .filter(
      (r) =>
        (r['Method Category'] ?? '').trim().length > 0 ||
        (r['Criteria'] ?? '').trim().length > 0,
    )
    .map((r, idx) => ({
      ruleId: `KP-${String(idx + 1).padStart(2, '0')}`,
      corpus: 'Kṛṣi Parāśara',
      methodCategory: (r['Method Category'] ?? 'Astronomical').trim(),
      methodSubCategory: (r['Method Sub-Category'] ?? '').trim(),
      criteria: (r['Criteria'] ?? '').trim(),
      resultCategory: (r['Result Category'] ?? '').trim(),
      resultSubCategory: (r['Result Sub Category'] ?? '').trim(),
      result: (r['Result'] ?? '').trim(),
      sourceText: (r['Source Text'] ?? 'Kr̥ṣiparāśara').trim(),
      chapterSection: 'Kr̥ṣiparāśara (Astronomical Rain Rules)',
      verse: (r['Verse'] ?? '').replace(/\r\n/g, '\n').trim(),
      verseNumber: (r['Verse Number'] ?? '').trim(),
      englishTranslation: '',
      pdfPage: '',
      extraNote: (r['Extra Note'] ?? '').trim(),
    }));

  // 2–5. Classical astronomical corpora: Bṛhat Saṃhitā (200), Nāradīya Mayūracitra (205), Narapati Jayacaryā (56), Gārgī Saṃhitā (95)
  const bsRules = normalizeClassicalRuleRows(
    parseCsvRows<Record<string, string>>(bsRulesText),
    'BS',
    'Bṛhat Saṃhitā',
  );
  const nmRules = normalizeClassicalRuleRows(
    parseCsvRows<Record<string, string>>(nmRulesText),
    'NM',
    'Nāradīya Mayūracitra',
  );
  const njRules = normalizeClassicalRuleRows(
    parseCsvRows<Record<string, string>>(njRulesText),
    'NJ',
    'Narapati Jayacaryā',
  );
  const gsRules = normalizeClassicalRuleRows(
    parseCsvRows<Record<string, string>>(gsRulesText),
    'GS',
    'Gārgī Saṃhitā',
  );

  const rules: TraditionalRule[] = [
    ...kpRules,
    ...bsRules,
    ...nmRules,
    ...njRules,
    ...gsRules,
  ];

  const rawNotes = parseCsvRows<Record<string, string>>(notesText);
  const editorialNotes: EditorialNote[] = rawNotes
    .filter((r) => (r['Item'] ?? '').trim().length > 0)
    .map((r) => ({
      item: (r['Item'] ?? '').trim(),
      note: (r['Note'] ?? '').trim(),
    }))
    .map((n) =>
      n.item === 'Row counts'
        ? {
            item: 'Row counts (complete astronomical corpus)',
            note: `Kṛṣi Parāśara (astronomical only): ${kpRules.length}; Bṛhat Saṃhitā: ${bsRules.length}; Nāradīya Mayūracitra: ${nmRules.length}; Narapati Jayacaryā: ${njRules.length}; Gārgī Saṃhitā (Pariśiṣṭa): ${gsRules.length}; Total: ${rules.length} purely astronomical rules.`,
          }
        : n,
    );

  // Append explicit Kṛṣi Parāśara & Gārgī Saṃhitā provenance note if not already present
  editorialNotes.splice(2, 0, {
    item: 'Kṛṣi Parāśara',
    note: 'Filtered strictly to the 18 astronomical rain/crop prediction rules (Nakṣatra-based, Day-based, Solar Position, Planet-based). All non-astronomical rules (almanac multipliers, wind/sky/animal observations, rituals) were removed.',
  });
  editorialNotes.splice(6, 0, {
    item: 'Gārgī Saṃhitā (Pariśiṣṭa)',
    note: '95 astronomical rain/crop rules extracted from the Pariśiṣṭa appendix to Nāradīya Mayūracitra (ed. S. K. Jugnu & A. Chauhan, Parimal Sanskrit Series 133, PDF pp. 163–181).',
  });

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

  const rawAudit = parseCsvRows<Record<string, string>>(auditText);
  const ruleAudit: AstroRuleAuditRow[] = rawAudit
    .filter((r) => (r.rule_id ?? '').trim().length > 0)
    .map((r) => ({
      rule_id: r.rule_id.trim(),
      source_texts: (r.source_texts ?? '').trim(),
      verse_ref: (r.verse_ref ?? '').trim(),
      condition: (r.condition ?? '').trim(),
      claimed_direction: (r.claimed_direction ?? '').trim(),
      n_active: Number(r.n_active),
      n_inactive: Number(r.n_inactive),
      mean_anom_active_pct: Number(r.mean_anom_active_pct),
      mean_anom_inactive_pct: Number(r.mean_anom_inactive_pct),
      diff_pct: Number(r.diff_pct),
      diff_mm: Number(r.diff_mm),
      p_value: Number(r.p_value),
      fdr_q_value: Number(r.fdr_q_value),
      holdout_diff_pct: Number(r.holdout_diff_pct),
      sign_match_full: (r.sign_match_full ?? '').trim(),
      sign_match_holdout: (r.sign_match_holdout ?? '').trim(),
      verdict: (r.verdict ?? '').trim(),
    }));

  const rawAstroFeat = parseCsvRows<Record<string, string>>(astroFeatText);
  const astroFeatures: AstroFeatureRecord[] = rawAstroFeat
    .filter((r) => r.year)
    .map((r) => ({
      year: Number(r.year),
      caitra_weekday: Number(r.caitra_weekday),
      caitra_benefic_score: Number(r.caitra_benefic_score),
      mesa_time_score: Number(r.mesa_time_score),
      mesa_weekday_benefic: Number(r.mesa_weekday_benefic),
      samudra_cakra_score: Number(r.samudra_cakra_score),
      makara_weekday_benefic: Number(r.makara_weekday_benefic),
      saptanadi_water_balance: Number(r.saptanadi_water_balance),
      mars_ahead_of_sun: Number(r.mars_ahead_of_sun),
      jupiter_sidereal_sin: Number(r.jupiter_sidereal_sin),
      jupiter_sidereal_cos: Number(r.jupiter_sidereal_cos),
      saturn_mars_dry_naks: Number(r.saturn_mars_dry_naks),
      venus_jupiter_sep_cos: Number(r.venus_jupiter_sep_cos),
      phalguna_rohini_yoga: Number(r.phalguna_rohini_yoga),
      gs_karttika_purnima_score: Number(r.gs_karttika_purnima_score),
      gs_venus_combust_phalguna: Number(r.gs_venus_combust_phalguna),
      gs_five_sundays_caitra: Number(r.gs_five_sundays_caitra),
      gs_jyestha_pratipada_score: Number(r.gs_jyestha_pratipada_score),
      mesa_date_ist: (r.mesa_date_ist ?? '').trim(),
      caitra_date_ist: (r.caitra_date_ist ?? '').trim(),
      jupiter_naks_idx: Number(r.jupiter_naks_idx),
      mars_in_leo_or_dry: Number(r.mars_in_leo_or_dry),
    }));

  const rollingCv: RollingCvRow[] = parseCsvRows<Record<string, string>>(
    rollingCvText,
  )
    .filter((r) => r.region && r.model)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      scheme: r.scheme.trim() as RollingCvRow['scheme'],
      model: r.model.trim(),
      n_test_years: Number(r.n_test_years),
      test_window: (r.test_window ?? '').trim(),
      mae_mm: Number(r.mae_mm),
      rmse_mm: Number(r.rmse_mm),
      mape_pct: Number(r.mape_pct),
      skill_vs_naive_pct: Number(r.skill_vs_naive_pct),
      skill_vs_clim_pct: Number(r.skill_vs_clim_pct),
      beats_naive: (r.beats_naive ?? '').trim(),
      beats_clim: (r.beats_clim ?? '').trim(),
      boot_delta_mae_vs_clim_mm: Number(r.boot_delta_mae_vs_clim_mm),
      boot_ci_low_mm: Number(r.boot_ci_low_mm),
      boot_ci_high_mm: Number(r.boot_ci_high_mm),
      boot_prob_beats_clim_pct: Number(r.boot_prob_beats_clim_pct),
      resid_bias_mm: Number(r.resid_bias_mm),
      resid_std_mm: Number(r.resid_std_mm),
      lag1_acf: Number(r.lag1_acf),
      lb_q5: Number(r.lb_q5),
      lb_p5: Number(r.lb_p5),
      lb_q10: Number(r.lb_q10),
      lb_p10: Number(r.lb_p10),
      white_noise_verdict: (r.white_noise_verdict ?? '').trim(),
    }));

  const holdout8020: Holdout8020Row[] = parseCsvRows<Record<string, string>>(
    holdout8020Text,
  )
    .filter((r) => r.region && r.model)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      model: r.model.trim(),
      train_window: (r.train_window ?? '').trim(),
      test_window: (r.test_window ?? '').trim(),
      n_train: Number(r.n_train),
      n_test: Number(r.n_test),
      mae_mm: Number(r.mae_mm),
      rmse_mm: Number(r.rmse_mm),
      mape_pct: Number(r.mape_pct),
      skill_vs_naive_pct: Number(r.skill_vs_naive_pct),
      skill_vs_clim_pct: Number(r.skill_vs_clim_pct),
      beats_naive: (r.beats_naive ?? '').trim(),
      beats_clim: (r.beats_clim ?? '').trim(),
      lb_q5: Number(r.lb_q5),
      lb_p5: Number(r.lb_p5),
      white_noise_verdict: (r.white_noise_verdict ?? '').trim(),
    }));

  const residualsAcf: ResidualAcfRow[] = parseCsvRows<Record<string, string>>(
    residualsAcfText,
  )
    .filter((r) => r.region && r.model)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      model: r.model.trim(),
      lag: Number(r.lag),
      acf: Number(r.acf),
      ci_bound: Number(r.ci_bound),
      lb_q5: Number(r.lb_q5),
      lb_p5: Number(r.lb_p5),
      lb_q10: Number(r.lb_q10),
      lb_p10: Number(r.lb_p10),
    }));

  const blockBootstrapRules: BlockBootstrapRuleRow[] = parseCsvRows<
    Record<string, string>
  >(blockBootText)
    .filter((r) => (r.rule_id ?? '').trim().length > 0)
    .map((r) => ({
      rule_id: r.rule_id.trim(),
      source_texts: (r.source_texts ?? '').trim(),
      verse_ref: (r.verse_ref ?? '').trim(),
      condition: (r.condition ?? '').trim(),
      claimed_direction: (r.claimed_direction ?? '').trim(),
      obs_diff_pct: Number(r.obs_diff_pct),
      block_len_yrs: Number(r.block_len_yrs),
      n_replications: Number(r.n_replications),
      boot_ci_low_pct: Number(r.boot_ci_low_pct),
      boot_ci_high_pct: Number(r.boot_ci_high_pct),
      ci_includes_zero: (r.ci_includes_zero ?? '').trim(),
      perm_p_value: Number(r.perm_p_value),
      block_boot_p_value: Number(r.block_boot_p_value),
      block_boot_fdr_q: Number(r.block_boot_fdr_q),
    }));

  return {
    rainfall,
    wholeIndiaArchive,
    rules,
    editorialNotes,
    predictions,
    scores,
    ruleAudit,
    astroFeatures,
    rollingCv,
    holdout8020,
    residualsAcf,
    blockBootstrapRules,
  };
}
