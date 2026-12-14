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
  | 'Gārgī Saṃhitā'
  | 'Gurusaṃhitā'
  | 'Meghamālā'
  | 'Meghamahodaya'
  | 'Kādambinī'
  | 'Rājasthānī Proverbs'
  | 'Khanār Bacan'
  | 'Bhadrabāhu Saṃhitā'
  | 'Śārdūlakarṇāvadāna'
  | 'ICAR / CRIDA ITK';

export const CORPORA: readonly CorpusName[] = [
  'Kṛṣi Parāśara',
  'Bṛhat Saṃhitā',
  'Nāradīya Mayūracitra',
  'Narapati Jayacaryā',
  'Gārgī Saṃhitā',
  'Gurusaṃhitā',
  'Meghamālā',
  'Meghamahodaya',
  'Kādambinī',
  'Rājasthānī Proverbs',
  'Khanār Bacan',
  'Bhadrabāhu Saṃhitā',
  'Śārdūlakarṇāvadāna',
  'ICAR / CRIDA ITK',
] as const;

export type AstroScopeTag = 'Pure Astronomical' | 'Mixed (Non-Astro Dropped)';

export interface TraditionalRule {
  ruleId: string;
  corpus: CorpusName;
  astroScope: AstroScopeTag;
  droppedNonAstro: string;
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

export interface ModelClassificationRow {
  region: RegionName;
  eval_window: 'Holdout (1996–2016)' | 'Expanding CV (1966–2016)';
  model: string;
  n_samples: number;
  accuracy: number;
  balanced_accuracy: number;
  macro_precision: number;
  macro_recall: number;
  macro_f1: number;
  prec_below: number;
  rec_below: number;
  f1_below: number;
  prec_near: number;
  rec_near: number;
  f1_near: number;
  prec_above: number;
  rec_above: number;
  f1_above: number;
  cm_b_b: number;
  cm_b_n: number;
  cm_b_a: number;
  cm_n_b: number;
  cm_n_n: number;
  cm_n_a: number;
  cm_a_b: number;
  cm_a_n: number;
  cm_a_a: number;
}

export interface RuleClassificationRow {
  region: RegionName;
  rule_id: string;
  indicator: string;
  source: string;
  claimed_direction: string;
  target_definition: string;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  balanced_accuracy: number;
}

export interface StatisticalAssociationRow {
  region: RegionName;
  target_var: 'JJAS' | 'MAM' | 'ANN';
  rule_id: string;
  indicator_key: string;
  indicator_label: string;
  source: string;
  n_years: number;
  pearson_r: number;
  pearson_p: number;
  pearson_q: number;
  spearman_rho: number;
  spearman_p: number;
  spearman_q: number;
  chi2_stat: number;
  chi2_df: number;
  chi2_p: number;
  chi2_q: number;
  cramers_v: number;
}

export interface LaggedCorrelationRow {
  region: RegionName;
  rule_id: string;
  indicator_key: string;
  indicator_label: string;
  lag_years: number;
  n_pairs: number;
  pearson_r: number;
  pearson_p: number;
  spearman_rho: number;
  spearman_p: number;
  ci_95_bound: number;
}

export interface JyotisaRuleReportRow {
  rule_id: string;
  source_text: string;
  verse_ref: string;
  epoch_range: string;
  epoch_start: number;
  epoch_mid: number;
  epoch_end: number;
  epoch_provenance: string;
  formalised_condition: string;
  predicted_outcome: string;
  claimed_direction: string;
  ambiguity_flag: string;
  ambiguity_notes: string;
  dropped_non_astro: string;
  drift_deg_start: number;
  drift_deg_mid: number;
  drift_deg_end: number;
  drift_days_mid: number;
  best_ayanamsa_cal: string;
  best_window_cal: number;
  cal_n: number;
  cal_a: number;
  cal_b: number;
  cal_c: number;
  cal_d: number;
  cal_hss: number;
  cal_pss: number;
  cal_ets: number;
  cal_acc: number;
  ho_n: number;
  ho_a: number;
  ho_b: number;
  ho_c: number;
  ho_d: number;
  ho_H: number;
  ho_FAR: number;
  ho_F: number;
  ho_acc: number;
  ho_hss: number;
  ho_pss: number;
  ho_ets: number;
  ho_brier: number;
  ho_brier_clim: number;
  ho_bss: number;
  ho_roc_auc: number;
  ho_pearson_r: number;
  ho_spearman_rho: number;
  ho_mae_pct: number;
  ho_rmse_pct: number;
  ho_msess: number;
  skill_gap_hss: number;
  block_L: number;
  boot_hss_ci_low: number;
  boot_hss_ci_high: number;
  perm_p_hss: number;
  lag1_r1: number;
  n_eff: number;
  fdr_m_total: number;
  bh_fdr_q: number;
  verdict: 'supported' | 'weak' | 'not supported' | 'untestable';
}

export interface JyotisaSensitivityRow {
  rule_id: string;
  ayanamsa: string;
  window_yrs: number;
  epoch_point: 'start' | 'midpoint' | 'end';
  epoch_year: number;
  cal_hss: number;
  cal_pss: number;
  ho_hss: number;
  ho_pss: number;
  ho_bss: number;
  ho_roc_auc: number;
  ho_pearson_r: number;
  ho_spearman_rho: number;
  ho_a: number;
  ho_b: number;
  ho_c: number;
  ho_d: number;
}

export interface JyotisaPrecessionRow {
  year: number;
  label: string;
  delta_lambda_from_j2000_deg: number;
  seasonal_shift_days_from_j2000: number;
  ayanamsa_lahiri_deg: number;
  ayanamsa_raman_deg: number;
  ayanamsa_kp_deg: number;
  ayanamsa_tropical_deg: number;
  drift_500ce_to_year_deg: number;
  drift_500ce_to_year_days: number;
}

export interface JyotisaMulticatHssRow {
  region: RegionName;
  eval_period: string;
  model: string;
  n_years: number;
  generalised_hss: number;
  accuracy: number;
  balanced_accuracy: number;
  brier_drought: number;
  bss_drought: number;
  roc_auc_drought: number;
  mae_mm: number;
  rmse_mm: number;
  msess: number;
}

export interface IitmExtendedRecord {
  region_code: string;
  region: string;
  year: number;
  JAN: number | null;
  FEB: number | null;
  MAR: number | null;
  APR: number | null;
  MAY: number | null;
  JUN: number | null;
  JUL: number | null;
  AUG: number | null;
  SEP: number | null;
  OCT: number | null;
  NOV: number | null;
  DEC: number | null;
  JF: number | null;
  MAM: number | null;
  JJAS: number;
  OND: number | null;
  ANN: number | null;
  reference_mm: number;
  anomaly_pct: number;
  rainfall_class: RainfallClass;
}

export interface IitmStationRecord {
  district: string;
  subdivision: string;
  wmo_no: string;
  lat_deg: number;
  lon_deg: number;
  alt_m: number | null;
}

export interface JyotisaExtendedRuleReportRow extends JyotisaRuleReportRow {
  region_code: string;
  region_name: string;
  span_label: string;
  cal_mean_mm: number;
  fdr_m_global: number;
  bh_fdr_q_global: number;
}

export interface JyotisaExtendedSensitivityRow extends JyotisaSensitivityRow {
  region_code: string;
}

export interface IndoreStationAuditRow {
  station: string;
  station_id: string;
  lat_deg: number;
  lon_deg: number;
  status: string;
  start_date: string;
  end_date: string;
  n_days: number;
  full_jjas_years: number;
  mean_jjas_mm: number | null;
  rainy_days_ge2_5mm: number;
  heavy_days_ge64_5mm: number;
  peak_day_mm: number | null;
  peak_day_date: string;
}

export interface IndoreAnnualSummaryRow {
  year: number;
  coverage: string;
  active_stations_max: number;
  mam_mm: number;
  jjas_mm: number | null;
  annual_mm: number | null;
  jjas_rainy_days: number | null;
  jjas_heavy_days: number | null;
  local_indore_onset_date: string;
  local_indore_onset_doy: number | null;
  peak_jjas_day_mm: number | null;
  peak_jjas_day_date: string;
}

export interface IndoreDailyCompositeRow {
  date: string;
  year: number;
  month: number;
  day: number;
  doy: number;
  n_stations: number;
  district_mean_mm: number;
  district_max_mm: number;
  rainy_day: number;
  sun_naks_idx: number;
  sun_naks: string;
  moon_naks_idx: number;
  moon_naks: string;
  tithi: number;
  paksa: string;
  weekday: number;
}

export interface IndoreDailyAstroTestRow {
  test_id: string;
  hypothesis: string;
  source_basis: string;
  claimed_direction: string;
  n_days_total: number;
  n_active_days: number;
  n_inactive_days: number;
  mean_active_mm: number;
  mean_inactive_mm: number;
  diff_mm: number;
  rainy_rate_active_pct: number;
  rainy_rate_inactive_pct: number;
  block_L_days: number;
  boot_ci_low_mm: number;
  boot_ci_high_mm: number;
  circular_shift_p: number;
  bh_fdr_q: number;
  verdict: 'supported' | 'weak' | 'not supported' | 'untestable';
}

export interface IndoreSolarNaksatraRow {
  naks_idx: number;
  solar_naksatra: string;
  approx_calendar_span: string;
  n_days: number;
  mean_daily_mm: number;
  mean_per_season_mm: number;
  rainy_day_pct: number;
  peak_day_mm: number;
}

export interface PaleoFileAuditRow {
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
  n_uth_dates: number;
  n_hiatuses: number;
  n_isotopes: number;
  year_start_ce: string;
  year_end_ce: string;
  median_res_yr: string;
  mean_age_err_1s_yr: string;
  mean_d18o_permil: string;
  sd_d18o_permil: string;
  used_in_master: string;
  audit_notes: string;
}

export interface PaleoSeriesPointRow {
  year_ce: number;
  d18o: number | null;
  d13c: number | null;
  d18o_z: number;
  moisture_z: number;
  age_err_1s: number;
  source_entity: string;
}

export interface PaleoCalibrationRow {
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

export interface PaleoFormulaGEpochRow {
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

export interface PaleoPreinstAstroRow {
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

export interface ImdKeralaOnsetRow {
  year: number;
  provenance: string;
  actual_date: string;
  south_kerala_date: string;
  days_from_june1: number;
  doy_standard: number;
  doy_calendar: number;
  onset_category: string;
  imd_forecast_date: string;
  imd_forecast_days_from_june1: number | null;
  imd_error_days: number | null;
  imd_abs_error_days: number | null;
  imd_within_4d: string;
}

export interface ImdLrfAnnualRow {
  year: number;
  era: string;
  imd_model_era: string;
  forecast_label: string;
  stage1_apr_forecast_pct_lpa: number;
  forecast_pct_lpa: number;
  actual_pct_lpa: number;
  stage1_error_pct_lpa: number;
  stage1_abs_error_pct_lpa: number;
  error_pct_lpa: number;
  abs_error_pct_lpa: number;
  forecast_class_pm10: string;
  actual_class_pm10: string;
  forecast_class_imd4: string;
  actual_class_imd4: string;
}

export interface ImdRegionalTargetRow {
  year: number;
  region: string;
  jun_pct_lpa: number;
  jul_pct_lpa: number;
  aug_pct_lpa: number;
  sep_pct_lpa: number;
  jjas_pct_lpa: number;
  category: string;
}

export interface ImdLrfBenchmarkRow {
  subset_id: string;
  model_label: string;
  span: string;
  class_scheme: string;
  n_years: number;
  mae_pct_lpa: number;
  rmse_pct_lpa: number;
  bias_pct_lpa: number;
  msess_vs_lpa100: number;
  pearson_r: number;
  spearman_rho: number;
  within_4pct_rate: number;
  accuracy: number;
  balanced_accuracy: number;
  macro_precision: number;
  macro_recall: number;
  macro_f1: number;
  generalised_hss: number;
  drought_hit_rate: number;
  drought_far: number;
  drought_hss: number;
  cm_b_b: number;
  cm_b_n: number;
  cm_b_a: number;
  cm_n_b: number;
  cm_n_n: number;
  cm_n_a: number;
  cm_a_b: number;
  cm_a_n: number;
  cm_a_a: number;
}

export interface ImdOnsetVerificationRow {
  rule_id: string;
  model_name: string;
  category: string;
  source_basis: string;
  eval_span: string;
  n_years: number;
  mae_days: number;
  rmse_days: number;
  bias_days: number;
  within_4d_pct: number;
  msess: number;
  pearson_r: number;
  spearman_rho: number;
  full_1901_2026_r: number;
  full_1870_2026_r: number;
  early_hss: number;
  early_pss: number;
  early_ets: number;
  early_acc: number;
  boot_hss_ci_lo: number;
  boot_hss_ci_hi: number;
  perm_p: number;
  bh_fdr_q: number;
  verdict: string;
}

export interface ImdResidualCorrectionRow {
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
  bh_fdr_q: number;
  verdict: string;
}

export interface ImdGriddedAudit {
  source_filename: string;
  source_size_bytes: number;
  processed_at: string;
  total_rows_scanned: number;
  valid_rainfall_rows: number;
  unique_days: number;
  years_detected: number;
  year_min: number;
  year_max: number;
  unique_grid_cells: number;
  lat_bounds: [number, number] | null;
  lon_bounds: [number, number] | null;
  all_india_jjas_mean_mm: number | null;
  all_india_ann_mean_mm: number | null;
  jjas_days_analyzed: number;
  peak_all_india_day: {
    date: string;
    mm: number;
    maxCell: number;
    heavyPct: number;
  };
  supported_astro_tests: number;
  total_astro_tests: number;
  central_india_heavy_post1950_sen: number | null;
  central_india_heavy_post1950_p: number | null;
}

export interface ImdGriddedRegionalAnnualRow {
  region: string;
  year: number;
  n_valid_obs: number;
  mean_daily_ann_mm: number;
  ann_mm: number;
  jjas_obs: number;
  mean_daily_jjas_mm: number;
  jjas_mm: number;
  rainy_obs_pct: number;
  heavy_obs_pct: number;
  reference_jjas_mm: number;
  reference_ann_mm: number;
  anomaly_pct: number;
  rainfall_class: string;
}

export interface ImdGriddedCellRow {
  lat: number;
  lon: number;
  region: string;
  n_valid_days: number;
  mean_daily_ann_mm: number;
  est_ann_mm: number;
  jjas_days: number;
  mean_daily_jjas_mm: number;
  est_jjas_mm: number;
  rainy_day_pct: number;
  heavy_day_pct: number;
  peak_day_mm: number;
}

export interface ImdGriddedTrendRow {
  region: string;
  n_years: number;
  mean_jjas_mm: number;
  mean_ann_mm: number;
  jjas_sen_mm_per_decade: number;
  jjas_mk_z: number;
  jjas_mk_p: number;
  rainy_pct_early: number;
  rainy_pct_late: number;
  rainy_sen_pct_per_decade: number;
  rainy_mk_p: number;
  heavy_pct_early: number;
  heavy_pct_late: number;
  heavy_sen_pct_per_decade: number;
  heavy_mk_z: number;
  heavy_mk_p: number;
  heavy_post1950_sen_per_decade: number;
  heavy_post1950_mk_p: number;
}

export interface ImdGriddedSolarNaksRow {
  naks_idx: number;
  solar_naksatra: string;
  n_days_1901_2024: number;
  mean_daily_mm: number;
  mean_per_season_mm: number;
  mean_rainy_cells_pct: number;
  mean_heavy_cells_pct: number;
  peak_all_india_day_mm: number;
}

export interface ImdGriddedAstroTestRow {
  test_id: string;
  scale: string;
  target_metric: string;
  hypothesis: string;
  source_basis: string;
  claimed_direction: string;
  n_active: number;
  n_inactive: number;
  mean_active: number;
  mean_inactive: number;
  diff: number;
  boot_ci_lo: number;
  boot_ci_hi: number;
  perm_p: number;
  bh_fdr_q: number;
  verdict: string;
}

export interface ClimateDriverAnnualRow {
  year: number;
  nino34_djf: number | null;
  nino34_mam: number | null;
  nino34_may: number | null;
  nino34_tendency: number | null;
  nino34_jjas: number | null;
  dmi_djf: number | null;
  dmi_mam: number | null;
  dmi_may: number | null;
  dmi_tendency: number | null;
  dmi_jjas: number | null;
  dmi_son: number | null;
  enso_phase_jjas: string;
  iod_phase_jjas: string;
  iitm_all_india_anom_pct: number | null;
  gridded_all_india_anom_pct: number | null;
  imd_lrf_residual_pct: number | null;
  kerala_onset_days_june1: number | null;
}

export interface ClimateDriverCorrRow {
  target: string;
  span: string;
  driver: string;
  timing: string;
  n_years: number;
  pearson_r: number;
  spearman_rho: number;
  r_squared_pct: number;
  p_value: number;
  significant_005: string;
}

export interface ClimatePhysicalAblationRow {
  region: string;
  eval_window: string;
  model_id: string;
  model_label: string;
  category: string;
  n_test_years: number;
  mae_pct_lpa: number;
  rmse_pct_lpa: number;
  pearson_r: number;
  msess_vs_clim: number;
  delta_rmse_vs_phys_pre: number;
  prob_beats_phys_pre_pct: number;
}

export interface ClimatePartialCorrTkRow {
  feature_id: string;
  feature_label: string;
  n_years: number;
  phys_enso_iod_r2_pct: number;
  raw_pearson_r: number;
  raw_p_value: number;
  partial_r_after_enso_iod: number;
  partial_r2_pct: number;
  partial_p_value: number;
  bh_fdr_q: number;
  verdict: string;
}

export interface AppDataset {
  rainfall: RainfallRecord[];
  wholeIndiaArchive: WholeIndiaArchiveRecord[];
  iitmExtended: IitmExtendedRecord[];
  iitmStations: IitmStationRecord[];
  indoreStationAudit: IndoreStationAuditRow[];
  indoreAnnualSummary: IndoreAnnualSummaryRow[];
  indoreDailyComposite: IndoreDailyCompositeRow[];
  indoreDailyAstroTests: IndoreDailyAstroTestRow[];
  indoreSolarNaksatras: IndoreSolarNaksatraRow[];
  paleoFileAudit: PaleoFileAuditRow[];
  paleoSahiyaSeries: PaleoSeriesPointRow[];
  paleoMawmluhSeries: PaleoSeriesPointRow[];
  paleoCalibration: PaleoCalibrationRow[];
  paleoFormulaGEpochs: PaleoFormulaGEpochRow[];
  paleoPreinstAstroTests: PaleoPreinstAstroRow[];
  imdKeralaOnset: ImdKeralaOnsetRow[];
  imdLrfAnnual: ImdLrfAnnualRow[];
  imdLrfBenchmark: ImdLrfBenchmarkRow[];
  imdRegionalTargets: ImdRegionalTargetRow[];
  imdOnsetVerification: ImdOnsetVerificationRow[];
  imdResidualCorrection: ImdResidualCorrectionRow[];
  imdGriddedAudit: ImdGriddedAudit;
  imdGriddedRegionalAnnual: ImdGriddedRegionalAnnualRow[];
  imdGriddedCells: ImdGriddedCellRow[];
  imdGriddedTrends: ImdGriddedTrendRow[];
  imdGriddedSolarNaksatras: ImdGriddedSolarNaksRow[];
  imdGriddedAstroTests: ImdGriddedAstroTestRow[];
  climateDriversAnnual: ClimateDriverAnnualRow[];
  climateDriverCorrs: ClimateDriverCorrRow[];
  climatePhysicalAblation: ClimatePhysicalAblationRow[];
  climatePartialCorrTk: ClimatePartialCorrTkRow[];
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
  modelClassification: ModelClassificationRow[];
  ruleClassification: RuleClassificationRow[];
  statisticalAssociations: StatisticalAssociationRow[];
  laggedCorrelations: LaggedCorrelationRow[];
  jyotisaRuleReport: JyotisaRuleReportRow[];
  jyotisaSensitivity: JyotisaSensitivityRow[];
  jyotisaPrecession: JyotisaPrecessionRow[];
  jyotisaMulticatHss: JyotisaMulticatHssRow[];
  jyotisaExtendedReport: JyotisaExtendedRuleReportRow[];
  jyotisaExtendedSensitivity: JyotisaExtendedSensitivityRow[];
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

const NON_ASTRO_TERMS: Array<[RegExp, string]> = [
  [/\b(wind|winds|vāyu|vāta|breeze|storm|gale)\b/i, 'wind'],
  [/\b(cloud|clouds|megha|abhra|overcast|sky colour|dark sky)\b/i, 'cloud/sky'],
  [/\b(lightning|thunder|vidyut|rainbow|halo|pariveṣa|meteor|dust|fog|mist|dew|frost)\b/i, 'atmospheric/optical omen'],
  [/\b(rain on|rains on|if it rains|first rain|shower on|drizzle)\b/i, 'observed pre-season/in-season rain'],
  [/\b(bird|crow|ant|ants|frog|snake|cattle|cow|dog|jackal|peacock|animal|insect|termite)\b/i, 'animal behavior'],
  [/\b(tree|plant|flower|blossom|leaf|leaves|grass|crop appearance|bamboo|neem|mango)\b/i, 'plant phenology'],
  [/\b(opium|lamp|oil|pot|water jar|ritual|omens?)\b/i, 'folk omen/ritual'],
];

function classifyAstroScope(criteria: string, methodType: string): {
  astroScope: AstroScopeTag;
  droppedNonAstro: string;
} {
  const hay = `${methodType} ${criteria}`;
  const found: string[] = [];
  for (const [rx, label] of NON_ASTRO_TERMS) {
    if (rx.test(hay)) found.push(label);
  }
  if (found.length === 0) {
    return { astroScope: 'Pure Astronomical', droppedNonAstro: '' };
  }
  return {
    astroScope: 'Mixed (Non-Astro Dropped)',
    droppedNonAstro: found.join(', '),
  };
}

function mapDjSourceToCorpus(sourceText: string): {
  corpus: CorpusName;
  prefix: string;
} {
  const s = sourceText.toLowerCase();
  if (s.includes('meghamālā')) return { corpus: 'Meghamālā', prefix: 'MM' };
  if (s.includes('meghamahodaya') || s.includes('varṣaprabodha')) {
    return { corpus: 'Meghamahodaya', prefix: 'MH' };
  }
  if (s.includes('rājasthānī') || s.includes('kahāvato')) {
    return { corpus: 'Rājasthānī Proverbs', prefix: 'RK' };
  }
  if (s.includes('kādambinī') || s.includes('madhusūdana')) {
    return { corpus: 'Kādambinī', prefix: 'KD' };
  }
  if (s.includes('śārdūlakarṇāvadāna')) {
    return { corpus: 'Śārdūlakarṇāvadāna', prefix: 'SK' };
  }
  return { corpus: 'ICAR / CRIDA ITK', prefix: 'ITK' };
}

function parseDjConcatenatedCsv(text: string): TraditionalRule[] {
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: 'greedy',
  });
  const out: TraditionalRule[] = [];
  const counters = new Map<string, number>();

  for (const cols of parsed.data) {
    if (!cols || cols.length < 8) continue;
    const c0 = (cols[0] ?? '').trim();
    const c1 = (cols[1] ?? '').trim();
    if (c0 === '#' && c1 === 'Domain') continue;

    const criteria = (cols[3] ?? '').trim();
    const result = (cols[6] ?? '').trim();
    if (!criteria && !result) continue;

    const sourceText = (cols[7] ?? '').trim();
    const { corpus, prefix } = mapDjSourceToCorpus(sourceText);
    const nextIdx = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, nextIdx);

    const methodSub = (cols[2] ?? '').trim();
    const chapter = (cols[8] ?? '').trim();
    const pdfPage = (cols[12] ?? '').trim();
    const { astroScope, droppedNonAstro } = classifyAstroScope(
      criteria,
      methodSub,
    );

    out.push({
      ruleId: `${prefix}-${String(nextIdx).padStart(3, '0')}`,
      corpus,
      astroScope,
      droppedNonAstro,
      methodCategory: c1 || 'Astronomical',
      methodSubCategory: methodSub,
      criteria,
      resultCategory: (cols[4] ?? '').trim(),
      resultSubCategory: (cols[5] ?? '').trim(),
      result,
      sourceText: sourceText || corpus,
      chapterSection: chapter,
      verse: (cols[9] ?? '').replace(/\r\n/g, '\n').trim(),
      verseNumber: (cols[10] ?? '').trim(),
      englishTranslation: (cols[11] ?? '').trim(),
      pdfPage,
      extraNote: [
        chapter ? `Section: ${chapter}` : '',
        pdfPage ? `PDF p. ${pdfPage}` : '',
        droppedNonAstro ? `Non-astro dropped on testing: ${droppedNonAstro}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    });
  }
  return out;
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
      const criteria = (r['Indicator / Condition'] ?? '').trim();
      const methodSub = (r['Method Type'] ?? '').trim();
      const { astroScope, droppedNonAstro } = classifyAstroScope(
        criteria,
        methodSub,
      );
      return {
        ruleId: `${prefix}-${String(seqNum).padStart(3, '0')}`,
        corpus,
        astroScope,
        droppedNonAstro,
        methodCategory: (r['Domain'] ?? 'Astronomical').trim(),
        methodSubCategory: methodSub,
        criteria,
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
          droppedNonAstro ? `Non-astro dropped on testing: ${droppedNonAstro}` : '',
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
    guruRulesText,
    khanarRulesText,
    bhadrabahuRulesText,
    djRulesText,
    notesText,
    predsText,
    scoresText,
    auditText,
    astroFeatText,
    rollingCvText,
    holdout8020Text,
    residualsAcfText,
    blockBootText,
    modelClassText,
    ruleClassText,
    statAssocText,
    laggedCorrText,
    jyotisaRuleText,
    jyotisaSensText,
    jyotisaPrecText,
    jyotisaMultiText,
    iitmExtText,
    iitmStnText,
    jyotisaExtRepText,
    jyotisaExtSensText,
    indoreAuditText,
    indoreAnnualText,
    indoreCompText,
    indoreTestsText,
    indoreSolarText,
    paleoAuditText,
    paleoSahiyaText,
    paleoMawmluhText,
    paleoCalibText,
    paleoFormulaGText,
    paleoPreinstText,
    imdOnsetText,
    imdLrfAnnualText,
    imdLrfBenchText,
    imdRegionalTargetsText,
    imdOnsetVerifText,
    imdResidTestText,
    imdGridAuditText,
    imdGridRegText,
    imdGridCellsText,
    imdGridTrendsText,
    imdGridNaksText,
    imdGridAstroText,
    climateAnnualText,
    climateCorrText,
    climateAblationText,
    climatePartialText,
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
    fetchCsvText('/assets/aistudio/Book1_ebb622d1.csv'),
    fetchCsvText('/assets/aistudio/Astronomical_Rain_Rules_Khanar_Bacan.csv'),
    fetchCsvText(
      '/assets/aistudio/Astronomical_Rain_Rules_Bhadrabahu_Samhita.csv',
    ),
    fetchCsvText('/assets/aistudio/dj_4c2532d5.csv'),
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
    fetchCsvText('/assets/aistudio/classification_metrics_by_model.csv'),
    fetchCsvText('/assets/aistudio/classification_metrics_traditional_rules.csv'),
    fetchCsvText('/assets/aistudio/statistical_associations.csv'),
    fetchCsvText('/assets/aistudio/lagged_correlations.csv'),
    fetchCsvText('/assets/aistudio/jyotisa_rule_report.csv'),
    fetchCsvText('/assets/aistudio/jyotisa_sensitivity_grid.csv'),
    fetchCsvText('/assets/aistudio/jyotisa_precession_drift.csv'),
    fetchCsvText('/assets/aistudio/jyotisa_multicat_hss.csv'),
    fetchCsvText('/assets/aistudio/iitm_extended_1813_2006_mm.csv'),
    fetchCsvText('/assets/aistudio/iitm_stations_306.csv'),
    fetchCsvText('/assets/aistudio/jyotisa_extended_1813_2006_report.csv'),
    fetchCsvText('/assets/aistudio/jyotisa_extended_1813_2006_sensitivity.csv'),
    fetchCsvText('/assets/aistudio/imd_indore_station_audit.csv'),
    fetchCsvText('/assets/aistudio/imd_indore_annual_summary.csv'),
    fetchCsvText('/assets/aistudio/imd_indore_daily_composite.csv'),
    fetchCsvText('/assets/aistudio/imd_indore_daily_astro_tests.csv'),
    fetchCsvText('/assets/aistudio/imd_indore_solar_naksatra_rain.csv'),
    fetchCsvText('/assets/aistudio/paleo_file_audit.csv'),
    fetchCsvText('/assets/aistudio/paleo_sahiya_series.csv'),
    fetchCsvText('/assets/aistudio/paleo_mawmluh_series.csv'),
    fetchCsvText('/assets/aistudio/paleo_instrumental_calibration.csv'),
    fetchCsvText('/assets/aistudio/paleo_formula_g_epochs.csv'),
    fetchCsvText('/assets/aistudio/paleo_preinstrumental_astro_tests.csv'),
    fetchCsvText('/assets/aistudio/imd_kerala_onset_1870_2026.csv'),
    fetchCsvText('/assets/aistudio/imd_lrf_all_india_1988_2026.csv'),
    fetchCsvText('/assets/aistudio/imd_lrf_verification_benchmark.csv'),
    fetchCsvText(
      '/assets/aistudio/IMD_Regional_Seasonal_Targets_2025_2026_344ca282.csv',
    ),
    fetchCsvText('/assets/aistudio/imd_onset_verification_report.csv'),
    fetchCsvText('/assets/aistudio/imd_residual_correction_tests.csv'),
    fetchCsvText('/assets/aistudio/imd_gridded_audit.json'),
    fetchCsvText('/assets/aistudio/imd_gridded_regional_annual.csv'),
    fetchCsvText('/assets/aistudio/imd_gridded_grid_climatology.csv'),
    fetchCsvText('/assets/aistudio/imd_gridded_trends.csv'),
    fetchCsvText('/assets/aistudio/imd_gridded_solar_naksatras.csv'),
    fetchCsvText('/assets/aistudio/imd_gridded_daily_astro_tests.csv'),
    fetchCsvText('/assets/aistudio/climate_drivers_annual_1870_2026.csv'),
    fetchCsvText('/assets/aistudio/climate_drivers_correlations.csv'),
    fetchCsvText('/assets/aistudio/climate_physical_vs_tk_ablation.csv'),
    fetchCsvText('/assets/aistudio/climate_partial_corr_tk_tests.csv'),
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
    .map((r, idx) => {
      const criteria = (r['Criteria'] ?? '').trim();
      const methodSub = (r['Method Sub-Category'] ?? '').trim();
      const { astroScope, droppedNonAstro } = classifyAstroScope(
        criteria,
        methodSub,
      );
      return {
        ruleId: `KP-${String(idx + 1).padStart(2, '0')}`,
        corpus: 'Kṛṣi Parāśara',
        astroScope,
        droppedNonAstro,
        methodCategory: (r['Method Category'] ?? 'Astronomical').trim(),
        methodSubCategory: methodSub,
        criteria,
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
      };
    });

  // 2–6. Classical astronomical corpora: Bṛhat Saṃhitā (200), Nāradīya Mayūracitra (205), Narapati Jayacaryā (56), Gārgī Saṃhitā (95), Gurusaṃhitā (252)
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
  const guruRules = normalizeClassicalRuleRows(
    parseCsvRows<Record<string, string>>(guruRulesText),
    'GRU',
    'Gurusaṃhitā',
  );
  const khanarRules = normalizeClassicalRuleRows(
    parseCsvRows<Record<string, string>>(khanarRulesText),
    'KB',
    'Khanār Bacan',
  );
  const bhadrabahuRules = normalizeClassicalRuleRows(
    parseCsvRows<Record<string, string>>(bhadrabahuRulesText),
    'BB',
    'Bhadrabāhu Saṃhitā',
  );

  // 9–14. Uploaded 6-text concatenated astronomical corpus (1,774 rules)
  const djRules = parseDjConcatenatedCsv(djRulesText);

  const rules: TraditionalRule[] = [
    ...kpRules,
    ...bsRules,
    ...nmRules,
    ...njRules,
    ...gsRules,
    ...guruRules,
    ...khanarRules,
    ...bhadrabahuRules,
    ...djRules,
  ];

  const pureAstroCount = rules.filter(
    (r) => r.astroScope === 'Pure Astronomical',
  ).length;
  const mixedCount = rules.length - pureAstroCount;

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
            item: `Row counts (${CORPORA.length}-text astronomical corpus)`,
            note: `Total: ${rules.length} rules across ${CORPORA.length} texts (${pureAstroCount} pure astronomical; ${mixedCount} mixed astronomical + atmospheric/omen whose non-astronomical terms are logged & dropped during falsification testing). Breakdown: KP ${kpRules.length}, BS ${bsRules.length}, NM ${nmRules.length}, NJ ${njRules.length}, GS ${gsRules.length}, Gurusaṃhitā ${guruRules.length}, Khanār Bacan ${khanarRules.length}, Bhadrabāhu Saṃhitā ${bhadrabahuRules.length}, Meghamālā / Meghamahodaya / Kādambinī / Rājasthānī Proverbs / Śārdūlakarṇāvadāna / ICAR-CRIDA ITK: ${djRules.length}.`,
          }
        : n,
    );

  editorialNotes.splice(2, 0, {
    item: 'Kṛṣi Parāśara',
    note: 'Filtered strictly to the 18 astronomical rain/crop prediction rules (Nakṣatra-based, Day-based, Solar Position, Planet-based). All non-astronomical rules (almanac multipliers, wind/sky/animal observations, rituals) were removed.',
  });
  editorialNotes.splice(6, 0, {
    item: 'Gārgī Saṃhitā (Pariśiṣṭa)',
    note: '95 astronomical rain/crop rules extracted from the Pariśiṣṭa appendix to Nāradīya Mayūracitra (ed. S. K. Jugnu & A. Chauhan, Parimal Sanskrit Series 133, PDF pp. 163–181).',
  });
  editorialNotes.splice(7, 0, {
    item: 'Gurusaṃhitā',
    note: '252 astronomical rain, crop, and grain-price prediction rules across 18 chapters (Kārtikamāsaphalam through Saṅkrāntiphalam and Anyasaṅkramaphalam), extracted from Gurusaṃhitā, ed. Lallanji Gopal, Monographs of the Dept. of Ancient Indian History, Culture & Archaeology No. 10, Banaras Hindu University, Varanasi (PDF pp. 69–113).',
  });
  editorialNotes.splice(8, 0, {
    item: 'Khanār Bacan (খনার বচন)',
    note: '27 astronomical rain, crop, and agricultural-calendar sayings from Khanār Bacan bā Jyotiṣ Saṃgraha (coll. & publ. Rāmlāl Śīl, Calcutta, B.S. 1332; Prathama & Dvitīya Adhyāya, PDF pp. 15–47, plus 7 Pariśiṣṭa ka appendix sayings), with Sanskrit verse renderings, original Bengali verses, and English translations.',
  });
  editorialNotes.splice(9, 0, {
    item: 'Bhadrabāhu Saṃhitā',
    note: '43 astronomical monsoon and cloud-conception (garbha) rules from Bhadrabāhu Saṃhitā, ed. & Hindi tr. Nemichandra Shastri Jyotishacharya (Bharatiya Jnanpith), covering Daśama Adhyāya (Varṣaṇa — first rain by nakṣatra, vv. 10.2–54) and Dvādaśa Adhyāya (Garbhavāta-lakṣaṇa, vv. 12.2–33).',
  });
  editorialNotes.push({
    item: '6-Text Expansion (dj.csv)',
    note: '1,774 additional rules from Meghamālā (387), Meghamahodaya / Varṣaprabodha (517), Rājasthānī Kahāvatoṃ meṃ Varṣā (73), Kādambinī of Madhusūdana Ojhā (735), Śārdūlakarṇāvadāna (35), and ICAR/CRIDA ITK (27). Records combining astronomical triggers with cloud, wind, lightning, halo, or animal/plant omens are tagged "Mixed (Non-Astro Dropped)" so only the pure astronomical component enters quantitative testing.',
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

  const modelClassification: ModelClassificationRow[] = parseCsvRows<
    Record<string, string>
  >(modelClassText)
    .filter((r) => r.region && r.model)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      eval_window: r.eval_window.trim() as ModelClassificationRow['eval_window'],
      model: r.model.trim(),
      n_samples: Number(r.n_samples),
      accuracy: Number(r.accuracy),
      balanced_accuracy: Number(r.balanced_accuracy),
      macro_precision: Number(r.macro_precision),
      macro_recall: Number(r.macro_recall),
      macro_f1: Number(r.macro_f1),
      prec_below: Number(r.prec_below),
      rec_below: Number(r.rec_below),
      f1_below: Number(r.f1_below),
      prec_near: Number(r.prec_near),
      rec_near: Number(r.rec_near),
      f1_near: Number(r.f1_near),
      prec_above: Number(r.prec_above),
      rec_above: Number(r.rec_above),
      f1_above: Number(r.f1_above),
      cm_b_b: Number(r.cm_b_b),
      cm_b_n: Number(r.cm_b_n),
      cm_b_a: Number(r.cm_b_a),
      cm_n_b: Number(r.cm_n_b),
      cm_n_n: Number(r.cm_n_n),
      cm_n_a: Number(r.cm_n_a),
      cm_a_b: Number(r.cm_a_b),
      cm_a_n: Number(r.cm_a_n),
      cm_a_a: Number(r.cm_a_a),
    }));

  const ruleClassification: RuleClassificationRow[] = parseCsvRows<
    Record<string, string>
  >(ruleClassText)
    .filter((r) => r.region && r.rule_id)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      rule_id: r.rule_id.trim(),
      indicator: (r.indicator ?? '').trim(),
      source: (r.source ?? '').trim(),
      claimed_direction: (r.claimed_direction ?? '').trim(),
      target_definition: (r.target_definition ?? '').trim(),
      tp: Number(r.tp),
      fp: Number(r.fp),
      fn: Number(r.fn),
      tn: Number(r.tn),
      accuracy: Number(r.accuracy),
      precision: Number(r.precision),
      recall: Number(r.recall),
      f1_score: Number(r.f1_score),
      balanced_accuracy: Number(r.balanced_accuracy),
    }));

  const statisticalAssociations: StatisticalAssociationRow[] = parseCsvRows<
    Record<string, string>
  >(statAssocText)
    .filter((r) => r.region && r.indicator_key)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      target_var: r.target_var.trim() as StatisticalAssociationRow['target_var'],
      rule_id: (r.rule_id ?? '').trim(),
      indicator_key: r.indicator_key.trim(),
      indicator_label: (r.indicator_label ?? '').trim(),
      source: (r.source ?? '').trim(),
      n_years: Number(r.n_years),
      pearson_r: Number(r.pearson_r),
      pearson_p: Number(r.pearson_p),
      pearson_q: Number(r.pearson_q),
      spearman_rho: Number(r.spearman_rho),
      spearman_p: Number(r.spearman_p),
      spearman_q: Number(r.spearman_q),
      chi2_stat: Number(r.chi2_stat),
      chi2_df: Number(r.chi2_df),
      chi2_p: Number(r.chi2_p),
      chi2_q: Number(r.chi2_q),
      cramers_v: Number(r.cramers_v),
    }));

  const laggedCorrelations: LaggedCorrelationRow[] = parseCsvRows<
    Record<string, string>
  >(laggedCorrText)
    .filter((r) => r.region && r.indicator_key)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      rule_id: (r.rule_id ?? '').trim(),
      indicator_key: r.indicator_key.trim(),
      indicator_label: (r.indicator_label ?? '').trim(),
      lag_years: Number(r.lag_years),
      n_pairs: Number(r.n_pairs),
      pearson_r: Number(r.pearson_r),
      pearson_p: Number(r.pearson_p),
      spearman_rho: Number(r.spearman_rho),
      spearman_p: Number(r.spearman_p),
      ci_95_bound: Number(r.ci_95_bound),
    }));

  const jyotisaRuleReport: JyotisaRuleReportRow[] = parseCsvRows<
    Record<string, string>
  >(jyotisaRuleText)
    .filter((r) => (r.rule_id ?? '').trim().length > 0)
    .map((r) => ({
      rule_id: r.rule_id.trim(),
      source_text: (r.source_text ?? '').trim(),
      verse_ref: (r.verse_ref ?? '').trim(),
      epoch_range: (r.epoch_range ?? '').trim(),
      epoch_start: Number(r.epoch_start),
      epoch_mid: Number(r.epoch_mid),
      epoch_end: Number(r.epoch_end),
      epoch_provenance: (r.epoch_provenance ?? '').trim(),
      formalised_condition: (r.formalised_condition ?? '').trim(),
      predicted_outcome: (r.predicted_outcome ?? '').trim(),
      claimed_direction: (r.claimed_direction ?? '').trim(),
      ambiguity_flag: (r.ambiguity_flag ?? '').trim(),
      ambiguity_notes: (r.ambiguity_notes ?? '').trim(),
      dropped_non_astro: (r.dropped_non_astro ?? '').trim(),
      drift_deg_start: Number(r.drift_deg_start),
      drift_deg_mid: Number(r.drift_deg_mid),
      drift_deg_end: Number(r.drift_deg_end),
      drift_days_mid: Number(r.drift_days_mid),
      best_ayanamsa_cal: (r.best_ayanamsa_cal ?? '').trim(),
      best_window_cal: Number(r.best_window_cal),
      cal_n: Number(r.cal_n),
      cal_a: Number(r.cal_a),
      cal_b: Number(r.cal_b),
      cal_c: Number(r.cal_c),
      cal_d: Number(r.cal_d),
      cal_hss: Number(r.cal_hss),
      cal_pss: Number(r.cal_pss),
      cal_ets: Number(r.cal_ets),
      cal_acc: Number(r.cal_acc),
      ho_n: Number(r.ho_n),
      ho_a: Number(r.ho_a),
      ho_b: Number(r.ho_b),
      ho_c: Number(r.ho_c),
      ho_d: Number(r.ho_d),
      ho_H: Number(r.ho_H),
      ho_FAR: Number(r.ho_FAR),
      ho_F: Number(r.ho_F),
      ho_acc: Number(r.ho_acc),
      ho_hss: Number(r.ho_hss),
      ho_pss: Number(r.ho_pss),
      ho_ets: Number(r.ho_ets),
      ho_brier: Number(r.ho_brier),
      ho_brier_clim: Number(r.ho_brier_clim),
      ho_bss: Number(r.ho_bss),
      ho_roc_auc: Number(r.ho_roc_auc),
      ho_pearson_r: Number(r.ho_pearson_r),
      ho_spearman_rho: Number(r.ho_spearman_rho),
      ho_mae_pct: Number(r.ho_mae_pct),
      ho_rmse_pct: Number(r.ho_rmse_pct),
      ho_msess: Number(r.ho_msess),
      skill_gap_hss: Number(r.skill_gap_hss),
      block_L: Number(r.block_L),
      boot_hss_ci_low: Number(r.boot_hss_ci_low),
      boot_hss_ci_high: Number(r.boot_hss_ci_high),
      perm_p_hss: Number(r.perm_p_hss),
      lag1_r1: Number(r.lag1_r1),
      n_eff: Number(r.n_eff),
      fdr_m_total: Number(r.fdr_m_total),
      bh_fdr_q: Number(r.bh_fdr_q),
      verdict: (r.verdict ?? 'not supported').trim() as JyotisaRuleReportRow['verdict'],
    }));

  const jyotisaSensitivity: JyotisaSensitivityRow[] = parseCsvRows<
    Record<string, string>
  >(jyotisaSensText)
    .filter((r) => (r.rule_id ?? '').trim().length > 0)
    .map((r) => ({
      rule_id: r.rule_id.trim(),
      ayanamsa: (r.ayanamsa ?? '').trim(),
      window_yrs: Number(r.window_yrs),
      epoch_point: (r.epoch_point ?? 'midpoint').trim() as JyotisaSensitivityRow['epoch_point'],
      epoch_year: Number(r.epoch_year),
      cal_hss: Number(r.cal_hss),
      cal_pss: Number(r.cal_pss),
      ho_hss: Number(r.ho_hss),
      ho_pss: Number(r.ho_pss),
      ho_bss: Number(r.ho_bss),
      ho_roc_auc: Number(r.ho_roc_auc),
      ho_pearson_r: Number(r.ho_pearson_r),
      ho_spearman_rho: Number(r.ho_spearman_rho),
      ho_a: Number(r.ho_a),
      ho_b: Number(r.ho_b),
      ho_c: Number(r.ho_c),
      ho_d: Number(r.ho_d),
    }));

  const jyotisaPrecession: JyotisaPrecessionRow[] = parseCsvRows<
    Record<string, string>
  >(jyotisaPrecText)
    .filter((r) => r.year)
    .map((r) => ({
      year: Number(r.year),
      label: (r.label ?? '').trim(),
      delta_lambda_from_j2000_deg: Number(r.delta_lambda_from_j2000_deg),
      seasonal_shift_days_from_j2000: Number(r.seasonal_shift_days_from_j2000),
      ayanamsa_lahiri_deg: Number(r.ayanamsa_lahiri_deg),
      ayanamsa_raman_deg: Number(r.ayanamsa_raman_deg),
      ayanamsa_kp_deg: Number(r.ayanamsa_kp_deg),
      ayanamsa_tropical_deg: Number(r.ayanamsa_tropical_deg),
      drift_500ce_to_year_deg: Number(r.drift_500ce_to_year_deg),
      drift_500ce_to_year_days: Number(r.drift_500ce_to_year_days),
    }));

  const jyotisaMulticatHss: JyotisaMulticatHssRow[] = parseCsvRows<
    Record<string, string>
  >(jyotisaMultiText)
    .filter((r) => r.region && r.model)
    .map((r) => ({
      region: r.region.trim() as RegionName,
      eval_period: (r.eval_period ?? '').trim(),
      model: r.model.trim(),
      n_years: Number(r.n_years),
      generalised_hss: Number(r.generalised_hss),
      accuracy: Number(r.accuracy),
      balanced_accuracy: Number(r.balanced_accuracy),
      brier_drought: Number(r.brier_drought),
      bss_drought: Number(r.bss_drought),
      roc_auc_drought: Number(r.roc_auc_drought),
      mae_mm: Number(r.mae_mm),
      rmse_mm: Number(r.rmse_mm),
      msess: Number(r.msess),
    }));

  const optNum = (v?: string): number | null => {
    const s = (v ?? '').trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };

  // Parse IITM Extended 1813–2006 (8 regions) with calibration-era (<=1940) mean per region
  const rawIitmExt = parseCsvRows<Record<string, string>>(iitmExtText).filter(
    (r) => r.region_code && r.year && r.JJAS,
  );
  const extCalSums = new Map<string, { sum: number; count: number }>();
  for (const r of rawIitmExt) {
    const yr = Number(r.year);
    const code = r.region_code.trim();
    if (yr <= 1940) {
      const cur = extCalSums.get(code) ?? { sum: 0, count: 0 };
      cur.sum += Number(r.JJAS);
      cur.count += 1;
      extCalSums.set(code, cur);
    }
  }
  const iitmExtended: IitmExtendedRecord[] = rawIitmExt
    .map((r) => {
      const code = r.region_code.trim();
      const jjas = Number(r.JJAS);
      const refEntry = extCalSums.get(code);
      const reference_mm =
        refEntry && refEntry.count > 0 ? refEntry.sum / refEntry.count : jjas;
      const anomaly_pct =
        reference_mm > 0 ? (jjas / reference_mm - 1) * 100 : 0;
      return {
        region_code: code,
        region: (r.region ?? code).trim(),
        year: Number(r.year),
        JAN: optNum(r.JAN),
        FEB: optNum(r.FEB),
        MAR: optNum(r.MAR),
        APR: optNum(r.APR),
        MAY: optNum(r.MAY),
        JUN: optNum(r.JUN),
        JUL: optNum(r.JUL),
        AUG: optNum(r.AUG),
        SEP: optNum(r.SEP),
        OCT: optNum(r.OCT),
        NOV: optNum(r.NOV),
        DEC: optNum(r.DEC),
        JF: optNum(r.JF),
        MAM: optNum(r.MAM),
        JJAS: jjas,
        OND: optNum(r.OND),
        ANN: optNum(r.ANN),
        reference_mm,
        anomaly_pct,
        rainfall_class: riskLabel(anomaly_pct),
      };
    })
    .sort((a, b) =>
      a.region_code === b.region_code
        ? a.year - b.year
        : a.region_code.localeCompare(b.region_code),
    );

  const iitmStations: IitmStationRecord[] = parseCsvRows<Record<string, string>>(
    iitmStnText,
  )
    .filter((r) => (r.district ?? '').trim().length > 0)
    .map((r) => ({
      district: r.district.trim(),
      subdivision: (r.subdivision ?? '').trim(),
      wmo_no: (r.wmo_no ?? '').trim(),
      lat_deg: Number(r.lat_deg),
      lon_deg: Number(r.lon_deg),
      alt_m: optNum(r.alt_m),
    }));

  const jyotisaExtendedReport: JyotisaExtendedRuleReportRow[] = parseCsvRows<
    Record<string, string>
  >(jyotisaExtRepText)
    .filter((r) => (r.region_code ?? '').trim().length > 0 && r.rule_id)
    .map((r) => ({
      region_code: r.region_code.trim(),
      region_name: (r.region_name ?? r.region_code).trim(),
      span_label: (r.span_label ?? '').trim(),
      cal_mean_mm: Number(r.cal_mean_mm),
      rule_id: r.rule_id.trim(),
      source_text: (r.source_text ?? '').trim(),
      verse_ref: (r.verse_ref ?? '').trim(),
      epoch_range: (r.epoch_range ?? '').trim(),
      epoch_start: Number(r.epoch_start),
      epoch_mid: Number(r.epoch_mid),
      epoch_end: Number(r.epoch_end),
      epoch_provenance: (r.epoch_provenance ?? '').trim(),
      formalised_condition: (r.formalised_condition ?? '').trim(),
      predicted_outcome: (r.predicted_outcome ?? '').trim(),
      claimed_direction: (r.claimed_direction ?? '').trim(),
      ambiguity_flag: (r.ambiguity_flag ?? '').trim(),
      ambiguity_notes: (r.ambiguity_notes ?? '').trim(),
      dropped_non_astro: (r.dropped_non_astro ?? '').trim(),
      drift_deg_start: Number(r.drift_deg_start),
      drift_deg_mid: Number(r.drift_deg_mid),
      drift_deg_end: Number(r.drift_deg_end),
      drift_days_mid: Number(r.drift_days_mid),
      best_ayanamsa_cal: (r.best_ayanamsa_cal ?? '').trim(),
      best_window_cal: Number(r.best_window_cal),
      cal_n: Number(r.cal_n),
      cal_a: Number(r.cal_a),
      cal_b: Number(r.cal_b),
      cal_c: Number(r.cal_c),
      cal_d: Number(r.cal_d),
      cal_hss: Number(r.cal_hss),
      cal_pss: Number(r.cal_pss),
      cal_ets: Number(r.cal_ets),
      cal_acc: Number(r.cal_acc),
      ho_n: Number(r.ho_n),
      ho_a: Number(r.ho_a),
      ho_b: Number(r.ho_b),
      ho_c: Number(r.ho_c),
      ho_d: Number(r.ho_d),
      ho_H: Number(r.ho_H),
      ho_FAR: Number(r.ho_FAR),
      ho_F: Number(r.ho_F),
      ho_acc: Number(r.ho_acc),
      ho_hss: Number(r.ho_hss),
      ho_pss: Number(r.ho_pss),
      ho_ets: Number(r.ho_ets),
      ho_brier: Number(r.ho_brier),
      ho_brier_clim: Number(r.ho_brier_clim),
      ho_bss: Number(r.ho_bss),
      ho_roc_auc: Number(r.ho_roc_auc),
      ho_pearson_r: Number(r.ho_pearson_r),
      ho_spearman_rho: Number(r.ho_spearman_rho),
      ho_mae_pct: Number(r.ho_mae_pct),
      ho_rmse_pct: Number(r.ho_rmse_pct),
      ho_msess: Number(r.ho_msess),
      skill_gap_hss: Number(r.skill_gap_hss),
      block_L: Number(r.block_L),
      boot_hss_ci_low: Number(r.boot_hss_ci_low),
      boot_hss_ci_high: Number(r.boot_hss_ci_high),
      perm_p_hss: Number(r.perm_p_hss),
      lag1_r1: Number(r.lag1_r1),
      n_eff: Number(r.n_eff),
      fdr_m_total: Number(r.fdr_m_total),
      bh_fdr_q: Number(r.bh_fdr_q),
      fdr_m_global: Number(r.fdr_m_global),
      bh_fdr_q_global: Number(r.bh_fdr_q_global),
      verdict: (r.verdict ?? 'not supported').trim() as JyotisaRuleReportRow['verdict'],
    }));

  const jyotisaExtendedSensitivity: JyotisaExtendedSensitivityRow[] =
    parseCsvRows<Record<string, string>>(jyotisaExtSensText)
      .filter((r) => (r.region_code ?? '').trim().length > 0 && r.rule_id)
      .map((r) => ({
        region_code: r.region_code.trim(),
        rule_id: r.rule_id.trim(),
        ayanamsa: (r.ayanamsa ?? '').trim(),
        window_yrs: Number(r.window_yrs),
        epoch_point: (r.epoch_point ?? 'midpoint').trim() as JyotisaSensitivityRow['epoch_point'],
        epoch_year: Number(r.epoch_year),
        cal_hss: Number(r.cal_hss),
        cal_pss: Number(r.cal_pss),
        ho_hss: Number(r.ho_hss),
        ho_pss: Number(r.ho_pss),
        ho_bss: Number(r.ho_bss),
        ho_roc_auc: Number(r.ho_roc_auc),
        ho_pearson_r: Number(r.ho_pearson_r),
        ho_spearman_rho: Number(r.ho_spearman_rho),
        ho_a: Number(r.ho_a),
        ho_b: Number(r.ho_b),
        ho_c: Number(r.ho_c),
        ho_d: Number(r.ho_d),
      }));

  const indoreStationAudit: IndoreStationAuditRow[] = parseCsvRows<
    Record<string, string>
  >(indoreAuditText)
    .filter((r) => (r.station ?? '').trim().length > 0)
    .map((r) => ({
      station: r.station.trim(),
      station_id: (r.station_id ?? '').trim(),
      lat_deg: Number(r.lat_deg),
      lon_deg: Number(r.lon_deg),
      status: (r.status ?? '').trim(),
      start_date: (r.start_date ?? '—').trim(),
      end_date: (r.end_date ?? '—').trim(),
      n_days: Number(r.n_days),
      full_jjas_years: Number(r.full_jjas_years),
      mean_jjas_mm: optNum(r.mean_jjas_mm),
      rainy_days_ge2_5mm: Number(r.rainy_days_ge2_5mm),
      heavy_days_ge64_5mm: Number(r.heavy_days_ge64_5mm),
      peak_day_mm: optNum(r.peak_day_mm),
      peak_day_date: (r.peak_day_date ?? '—').trim(),
    }));

  const indoreAnnualSummary: IndoreAnnualSummaryRow[] = parseCsvRows<
    Record<string, string>
  >(indoreAnnualText)
    .filter((r) => r.year)
    .map((r) => ({
      year: Number(r.year),
      coverage: (r.coverage ?? '').trim(),
      active_stations_max: Number(r.active_stations_max),
      mam_mm: Number(r.mam_mm),
      jjas_mm: optNum(r.jjas_mm),
      annual_mm: optNum(r.annual_mm),
      jjas_rainy_days: optNum(r.jjas_rainy_days),
      jjas_heavy_days: optNum(r.jjas_heavy_days),
      local_indore_onset_date: (r.local_indore_onset_date ?? '—').trim(),
      local_indore_onset_doy: optNum(r.local_indore_onset_doy),
      peak_jjas_day_mm: optNum(r.peak_jjas_day_mm),
      peak_jjas_day_date: (r.peak_jjas_day_date ?? '—').trim(),
    }));

  const indoreDailyComposite: IndoreDailyCompositeRow[] = parseCsvRows<
    Record<string, string>
  >(indoreCompText)
    .filter((r) => (r.date ?? '').trim().length > 0)
    .map((r) => ({
      date: r.date.trim(),
      year: Number(r.year),
      month: Number(r.month),
      day: Number(r.day),
      doy: Number(r.doy),
      n_stations: Number(r.n_stations),
      district_mean_mm: Number(r.district_mean_mm),
      district_max_mm: Number(r.district_max_mm),
      rainy_day: Number(r.rainy_day),
      sun_naks_idx: Number(r.sun_naks_idx),
      sun_naks: (r.sun_naks ?? '').trim(),
      moon_naks_idx: Number(r.moon_naks_idx),
      moon_naks: (r.moon_naks ?? '').trim(),
      tithi: Number(r.tithi),
      paksa: (r.paksa ?? '').trim(),
      weekday: Number(r.weekday),
    }));

  const indoreDailyAstroTests: IndoreDailyAstroTestRow[] = parseCsvRows<
    Record<string, string>
  >(indoreTestsText)
    .filter((r) => (r.test_id ?? '').trim().length > 0)
    .map((r) => ({
      test_id: r.test_id.trim(),
      hypothesis: (r.hypothesis ?? '').trim(),
      source_basis: (r.source_basis ?? '').trim(),
      claimed_direction: (r.claimed_direction ?? '').trim(),
      n_days_total: Number(r.n_days_total),
      n_active_days: Number(r.n_active_days),
      n_inactive_days: Number(r.n_inactive_days),
      mean_active_mm: Number(r.mean_active_mm),
      mean_inactive_mm: Number(r.mean_inactive_mm),
      diff_mm: Number(r.diff_mm),
      rainy_rate_active_pct: Number(r.rainy_rate_active_pct),
      rainy_rate_inactive_pct: Number(r.rainy_rate_inactive_pct),
      block_L_days: Number(r.block_L_days),
      boot_ci_low_mm: Number(r.boot_ci_low_mm),
      boot_ci_high_mm: Number(r.boot_ci_high_mm),
      circular_shift_p: Number(r.circular_shift_p),
      bh_fdr_q: Number(r.bh_fdr_q),
      verdict: (r.verdict ?? 'not supported').trim() as IndoreDailyAstroTestRow['verdict'],
    }));

  const indoreSolarNaksatras: IndoreSolarNaksatraRow[] = parseCsvRows<
    Record<string, string>
  >(indoreSolarText)
    .filter((r) => (r.solar_naksatra ?? '').trim().length > 0)
    .map((r) => ({
      naks_idx: Number(r.naks_idx),
      solar_naksatra: r.solar_naksatra.trim(),
      approx_calendar_span: (r.approx_calendar_span ?? '').trim(),
      n_days: Number(r.n_days),
      mean_daily_mm: Number(r.mean_daily_mm),
      mean_per_season_mm: Number(r.mean_per_season_mm),
      rainy_day_pct: Number(r.rainy_day_pct),
      peak_day_mm: Number(r.peak_day_mm),
    }));

  const paleoFileAudit: PaleoFileAuditRow[] = parseCsvRows<
    Record<string, string>
  >(paleoAuditText)
    .filter((r) => (r.entity_id ?? '').trim().length > 0)
    .map((r) => ({
      filename: (r.filename ?? '').trim(),
      entity_id: r.entity_id.trim(),
      site_name: (r.site_name ?? '').trim(),
      region: (r.region ?? '').trim(),
      lat: Number(r.lat),
      lon: Number(r.lon),
      elev_m: Number(r.elev_m),
      study_id: (r.study_id ?? '').trim(),
      publication: (r.publication ?? '').trim(),
      pub_doi: (r.pub_doi ?? '').trim(),
      dataset_doi: (r.dataset_doi ?? '').trim(),
      entity_status: (r.entity_status ?? '').trim(),
      n_uth_dates: Number(r.n_uth_dates),
      n_hiatuses: Number(r.n_hiatuses),
      n_isotopes: Number(r.n_isotopes),
      year_start_ce: (r.year_start_ce ?? '—').trim(),
      year_end_ce: (r.year_end_ce ?? '—').trim(),
      median_res_yr: (r.median_res_yr ?? '—').trim(),
      mean_age_err_1s_yr: (r.mean_age_err_1s_yr ?? '—').trim(),
      mean_d18o_permil: (r.mean_d18o_permil ?? '—').trim(),
      sd_d18o_permil: (r.sd_d18o_permil ?? '—').trim(),
      used_in_master: (r.used_in_master ?? '').trim(),
      audit_notes: (r.audit_notes ?? '').trim(),
    }));

  const parseSeries = (txt: string): PaleoSeriesPointRow[] =>
    parseCsvRows<Record<string, string>>(txt)
      .filter((r) => (r.year_ce ?? '').trim().length > 0)
      .map((r) => ({
        year_ce: Number(r.year_ce),
        d18o: optNum(r.d18o),
        d13c: optNum(r.d13c),
        d18o_z: Number(r.d18o_z),
        moisture_z: Number(r.moisture_z),
        age_err_1s: Number(r.age_err_1s),
        source_entity: (r.source_entity ?? '').trim(),
      }));

  const paleoSahiyaSeries = parseSeries(paleoSahiyaText);
  const paleoMawmluhSeries = parseSeries(paleoMawmluhText);

  const paleoCalibration: PaleoCalibrationRow[] = parseCsvRows<
    Record<string, string>
  >(paleoCalibText)
    .filter((r) => (r.cave ?? '').trim().length > 0)
    .map((r) => ({
      cave: r.cave.trim(),
      region_code: (r.region_code ?? '').trim(),
      region_label: (r.region_label ?? '').trim(),
      smoothing_yr: Number(r.smoothing_yr),
      overlap_span: (r.overlap_span ?? '').trim(),
      n_years: Number(r.n_years),
      pearson_r_moisture: Number(r.pearson_r_moisture),
      spearman_rho_moisture: Number(r.spearman_rho_moisture),
      r1_proxy: Number(r.r1_proxy),
      r1_rain: Number(r.r1_rain),
      n_eff: Number(r.n_eff),
      p_neff: Number(r.p_neff),
      interpretation: (r.interpretation ?? '').trim(),
    }));

  const paleoFormulaGEpochs: PaleoFormulaGEpochRow[] = parseCsvRows<
    Record<string, string>
  >(paleoFormulaGText)
    .filter((r) => (r.epoch_id ?? '').trim().length > 0)
    .map((r) => ({
      cave: (r.cave ?? '').trim(),
      epoch_id: r.epoch_id.trim(),
      category: (r.category ?? '').trim(),
      source_label: (r.source_label ?? '').trim(),
      rule_ids: (r.rule_ids ?? '').trim(),
      epoch_range: (r.epoch_range ?? '').trim(),
      start_ce: Number(r.start_ce),
      end_ce: Number(r.end_ce),
      n_points: Number(r.n_points),
      mean_d18o_permil: (r.mean_d18o_permil ?? '—').trim(),
      mean_moisture_z: Number(r.mean_moisture_z),
      sd_moisture_z: Number(r.sd_moisture_z),
      ols_slope_mz_per_cy: Number(r.ols_slope_mz_per_cy),
      sens_slope_mz_per_cy: Number(r.sens_slope_mz_per_cy),
      mk_z: Number(r.mk_z),
      mk_p: Number(r.mk_p),
      mean_age_err_1s_yr: Number(r.mean_age_err_1s_yr),
      mc_mz_ci95_lo: Number(r.mc_mz_ci95_lo),
      mc_mz_ci95_hi: Number(r.mc_mz_ci95_hi),
      mc_regime_consistency_pct: Number(r.mc_regime_consistency_pct),
      mc_trend_sign_pct: Number(r.mc_trend_sign_pct),
      climate_regime: (r.climate_regime ?? '').trim(),
      grade: (r.grade ?? '').trim(),
    }));

  const paleoPreinstAstroTests: PaleoPreinstAstroRow[] = parseCsvRows<
    Record<string, string>
  >(paleoPreinstText)
    .filter((r) => (r.rule_id ?? '').trim().length > 0)
    .map((r) => ({
      cave: (r.cave ?? '').trim(),
      span: (r.span ?? '').trim(),
      n_years: Number(r.n_years),
      sigma_age_yr: Number(r.sigma_age_yr),
      rule_id: r.rule_id.trim(),
      rule_label: (r.rule_label ?? '').trim(),
      cycle_period: (r.cycle_period ?? '').trim(),
      claimed_direction: (r.claimed_direction ?? '').trim(),
      uth_testability: (r.uth_testability ?? '').trim(),
      r_annual: Number(r.r_annual),
      rho_annual: Number(r.rho_annual),
      r_5yr_smooth: Number(r.r_5yr_smooth),
      n_eff_5yr: Number(r.n_eff_5yr),
      p_neff_5yr: Number(r.p_neff_5yr),
      perm_p_annual: Number(r.perm_p_annual),
      boot_ci95_lo: Number(r.boot_ci95_lo),
      boot_ci95_hi: Number(r.boot_ci95_hi),
      age_jitter_sig_pct: Number(r.age_jitter_sig_pct),
      bh_fdr_q: Number(r.bh_fdr_q),
      direction_match: (r.direction_match ?? '').trim(),
      verdict: (r.verdict ?? '').trim(),
    }));

  const imdKeralaOnset: ImdKeralaOnsetRow[] = parseCsvRows<
    Record<string, string>
  >(imdOnsetText)
    .filter((r) => (r.year ?? '').trim().length > 0)
    .map((r) => ({
      year: Number(r.year),
      provenance: (r.provenance ?? '').trim(),
      actual_date: (r.actual_date ?? '').trim(),
      south_kerala_date: (r.south_kerala_date ?? '—').trim(),
      days_from_june1: Number(r.days_from_june1),
      doy_standard: Number(r.doy_standard),
      doy_calendar: Number(r.doy_calendar),
      onset_category: (r.onset_category ?? '').trim(),
      imd_forecast_date: (r.imd_forecast_date ?? '—').trim(),
      imd_forecast_days_from_june1: optNum(r.imd_forecast_days_from_june1),
      imd_error_days: optNum(r.imd_error_days),
      imd_abs_error_days: optNum(r.imd_abs_error_days),
      imd_within_4d: (r.imd_within_4d ?? '—').trim(),
    }));

  const imdLrfAnnual: ImdLrfAnnualRow[] = parseCsvRows<Record<string, string>>(
    imdLrfAnnualText,
  )
    .filter((r) => (r.year ?? '').trim().length > 0)
    .map((r) => ({
      year: Number(r.year),
      era: (r.era ?? '').trim(),
      imd_model_era: (r.imd_model_era ?? r.era ?? '').trim(),
      forecast_label: (r.forecast_label ?? '').trim(),
      stage1_apr_forecast_pct_lpa: Number(
        r.stage1_apr_forecast_pct_lpa ?? r.forecast_pct_lpa,
      ),
      forecast_pct_lpa: Number(r.forecast_pct_lpa),
      actual_pct_lpa: Number(r.actual_pct_lpa),
      stage1_error_pct_lpa: Number(r.stage1_error_pct_lpa ?? r.error_pct_lpa),
      stage1_abs_error_pct_lpa: Number(
        r.stage1_abs_error_pct_lpa ?? r.abs_error_pct_lpa,
      ),
      error_pct_lpa: Number(r.error_pct_lpa),
      abs_error_pct_lpa: Number(r.abs_error_pct_lpa),
      forecast_class_pm10: (r.forecast_class_pm10 ?? '').trim(),
      actual_class_pm10: (r.actual_class_pm10 ?? '').trim(),
      forecast_class_imd4: (r.forecast_class_imd4 ?? '').trim(),
      actual_class_imd4: (r.actual_class_imd4 ?? '').trim(),
    }));

  const imdRegionalTargets: ImdRegionalTargetRow[] = parseCsvRows<
    Record<string, string>
  >(imdRegionalTargetsText)
    .filter((r) => Number(r.Year) > 0)
    .map((r) => ({
      year: Number(r.Year),
      region: (r.Region ?? '').trim(),
      jun_pct_lpa: Number(r.Jun_PctLPA),
      jul_pct_lpa: Number(r.Jul_PctLPA),
      aug_pct_lpa: Number(r.Aug_PctLPA),
      sep_pct_lpa: Number(r.Sep_PctLPA),
      jjas_pct_lpa: Number(r.JJAS_PctLPA),
      category: (r.Category ?? '').trim(),
    }));

  const imdLrfBenchmark: ImdLrfBenchmarkRow[] = parseCsvRows<
    Record<string, string>
  >(imdLrfBenchText)
    .filter((r) => (r.subset_id ?? '').trim().length > 0)
    .map((r) => ({
      subset_id: r.subset_id.trim(),
      model_label: (r.model_label ?? '').trim(),
      span: (r.span ?? '').trim(),
      class_scheme: (r.class_scheme ?? '').trim(),
      n_years: Number(r.n_years),
      mae_pct_lpa: Number(r.mae_pct_lpa),
      rmse_pct_lpa: Number(r.rmse_pct_lpa),
      bias_pct_lpa: Number(r.bias_pct_lpa),
      msess_vs_lpa100: Number(r.msess_vs_lpa100),
      pearson_r: Number(r.pearson_r),
      spearman_rho: Number(r.spearman_rho),
      within_4pct_rate: Number(r.within_4pct_rate),
      accuracy: Number(r.accuracy),
      balanced_accuracy: Number(r.balanced_accuracy),
      macro_precision: Number(r.macro_precision),
      macro_recall: Number(r.macro_recall),
      macro_f1: Number(r.macro_f1),
      generalised_hss: Number(r.generalised_hss),
      drought_hit_rate: Number(r.drought_hit_rate),
      drought_far: Number(r.drought_far),
      drought_hss: Number(r.drought_hss),
      cm_b_b: Number(r.cm_b_b),
      cm_b_n: Number(r.cm_b_n),
      cm_b_a: Number(r.cm_b_a),
      cm_n_b: Number(r.cm_n_b),
      cm_n_n: Number(r.cm_n_n),
      cm_n_a: Number(r.cm_n_a),
      cm_a_b: Number(r.cm_a_b),
      cm_a_n: Number(r.cm_a_n),
      cm_a_a: Number(r.cm_a_a),
    }));

  const imdOnsetVerification: ImdOnsetVerificationRow[] = parseCsvRows<
    Record<string, string>
  >(imdOnsetVerifText)
    .filter((r) => (r.rule_id ?? '').trim().length > 0)
    .map((r) => ({
      rule_id: r.rule_id.trim(),
      model_name: (r.model_name ?? '').trim(),
      category: (r.category ?? '').trim(),
      source_basis: (r.source_basis ?? '').trim(),
      eval_span: (r.eval_span ?? '').trim(),
      n_years: Number(r.n_years),
      mae_days: Number(r.mae_days),
      rmse_days: Number(r.rmse_days),
      bias_days: Number(r.bias_days),
      within_4d_pct: Number(r.within_4d_pct),
      msess: Number(r.msess),
      pearson_r: Number(r.pearson_r),
      spearman_rho: Number(r.spearman_rho),
      full_1901_2026_r: Number(r.full_1901_2026_r),
      full_1870_2026_r: Number(r.full_1870_2026_r),
      early_hss: Number(r.early_hss),
      early_pss: Number(r.early_pss),
      early_ets: Number(r.early_ets),
      early_acc: Number(r.early_acc),
      boot_hss_ci_lo: Number(r.boot_hss_ci_lo),
      boot_hss_ci_hi: Number(r.boot_hss_ci_hi),
      perm_p: Number(r.perm_p),
      bh_fdr_q: Number(r.bh_fdr_q),
      verdict: (r.verdict ?? '').trim(),
    }));

  const imdResidualCorrection: ImdResidualCorrectionRow[] = parseCsvRows<
    Record<string, string>
  >(imdResidTestText)
    .filter((r) => (r.rule_id ?? '').trim().length > 0)
    .map((r) => ({
      target_id: (r.target_id ?? '').trim(),
      target_label: (r.target_label ?? '').trim(),
      units: (r.units ?? '').trim(),
      span: (r.span ?? '').trim(),
      rule_id: r.rule_id.trim(),
      rule_label: (r.rule_label ?? '').trim(),
      n_total: Number(r.n_total),
      n_oos: Number(r.n_oos),
      resid_pearson_r: Number(r.resid_pearson_r),
      resid_spearman_rho: Number(r.resid_spearman_rho),
      resid_perm_p: Number(r.resid_perm_p),
      imd_raw_mae_oos: Number(r.imd_raw_mae_oos),
      hybrid_mae_oos: Number(r.hybrid_mae_oos),
      imd_raw_rmse_oos: Number(r.imd_raw_rmse_oos),
      hybrid_rmse_oos: Number(r.hybrid_rmse_oos),
      delta_rmse_oos: Number(r.delta_rmse_oos),
      rss_oos: Number(r.rss_oos),
      loo_imd_rmse: Number(r.loo_imd_rmse),
      loo_hybrid_rmse: Number(r.loo_hybrid_rmse),
      loo_rss: Number(r.loo_rss),
      paired_improve_p: Number(r.paired_improve_p),
      bh_fdr_q: Number(r.bh_fdr_q),
      verdict: (r.verdict ?? '').trim(),
    }));

  const imdGriddedAudit: ImdGriddedAudit = JSON.parse(imdGridAuditText);

  const imdGriddedRegionalAnnual: ImdGriddedRegionalAnnualRow[] = parseCsvRows<
    Record<string, string>
  >(imdGridRegText)
    .filter((r) => (r.region ?? '').trim().length > 0 && Number(r.year) > 0)
    .map((r) => ({
      region: r.region.trim(),
      year: Number(r.year),
      n_valid_obs: Number(r.n_valid_obs),
      mean_daily_ann_mm: Number(r.mean_daily_ann_mm),
      ann_mm: Number(r.ann_mm),
      jjas_obs: Number(r.jjas_obs),
      mean_daily_jjas_mm: Number(r.mean_daily_jjas_mm),
      jjas_mm: Number(r.jjas_mm),
      rainy_obs_pct: Number(r.rainy_obs_pct),
      heavy_obs_pct: Number(r.heavy_obs_pct),
      reference_jjas_mm: Number(r.reference_jjas_mm),
      reference_ann_mm: Number(r.reference_ann_mm),
      anomaly_pct: Number(r.anomaly_pct),
      rainfall_class: (r.rainfall_class ?? '').trim(),
    }));

  const imdGriddedCells: ImdGriddedCellRow[] = parseCsvRows<
    Record<string, string>
  >(imdGridCellsText)
    .filter((r) => Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lon)))
    .map((r) => ({
      lat: Number(r.lat),
      lon: Number(r.lon),
      region: (r.region ?? '').trim(),
      n_valid_days: Number(r.n_valid_days),
      mean_daily_ann_mm: Number(r.mean_daily_ann_mm),
      est_ann_mm: Number(r.est_ann_mm),
      jjas_days: Number(r.jjas_days),
      mean_daily_jjas_mm: Number(r.mean_daily_jjas_mm),
      est_jjas_mm: Number(r.est_jjas_mm),
      rainy_day_pct: Number(r.rainy_day_pct),
      heavy_day_pct: Number(r.heavy_day_pct),
      peak_day_mm: Number(r.peak_day_mm),
    }));

  const imdGriddedTrends: ImdGriddedTrendRow[] = parseCsvRows<
    Record<string, string>
  >(imdGridTrendsText)
    .filter((r) => (r.region ?? '').trim().length > 0)
    .map((r) => ({
      region: r.region.trim(),
      n_years: Number(r.n_years),
      mean_jjas_mm: Number(r.mean_jjas_mm),
      mean_ann_mm: Number(r.mean_ann_mm),
      jjas_sen_mm_per_decade: Number(r.jjas_sen_mm_per_decade),
      jjas_mk_z: Number(r.jjas_mk_z),
      jjas_mk_p: Number(r.jjas_mk_p),
      rainy_pct_early: Number(r.rainy_pct_early),
      rainy_pct_late: Number(r.rainy_pct_late),
      rainy_sen_pct_per_decade: Number(r.rainy_sen_pct_per_decade),
      rainy_mk_p: Number(r.rainy_mk_p),
      heavy_pct_early: Number(r.heavy_pct_early),
      heavy_pct_late: Number(r.heavy_pct_late),
      heavy_sen_pct_per_decade: Number(r.heavy_sen_pct_per_decade),
      heavy_mk_z: Number(r.heavy_mk_z),
      heavy_mk_p: Number(r.heavy_mk_p),
      heavy_post1950_sen_per_decade: Number(r.heavy_post1950_sen_per_decade),
      heavy_post1950_mk_p: Number(r.heavy_post1950_mk_p),
    }));

  const imdGriddedSolarNaksatras: ImdGriddedSolarNaksRow[] = parseCsvRows<
    Record<string, string>
  >(imdGridNaksText)
    .filter((r) => Number(r.naks_idx) > 0)
    .map((r) => ({
      naks_idx: Number(r.naks_idx),
      solar_naksatra: (r.solar_naksatra ?? '').trim(),
      n_days_1901_2024: Number(r.n_days_1901_2024),
      mean_daily_mm: Number(r.mean_daily_mm),
      mean_per_season_mm: Number(r.mean_per_season_mm),
      mean_rainy_cells_pct: Number(r.mean_rainy_cells_pct),
      mean_heavy_cells_pct: Number(r.mean_heavy_cells_pct),
      peak_all_india_day_mm: Number(r.peak_all_india_day_mm),
    }));

  const imdGriddedAstroTests: ImdGriddedAstroTestRow[] = parseCsvRows<
    Record<string, string>
  >(imdGridAstroText)
    .filter((r) => (r.test_id ?? '').trim().length > 0)
    .map((r) => ({
      test_id: r.test_id.trim(),
      scale: (r.scale ?? '').trim(),
      target_metric: (r.target_metric ?? '').trim(),
      hypothesis: (r.hypothesis ?? '').trim(),
      source_basis: (r.source_basis ?? '').trim(),
      claimed_direction: (r.claimed_direction ?? '').trim(),
      n_active: Number(r.n_active),
      n_inactive: Number(r.n_inactive),
      mean_active: Number(r.mean_active),
      mean_inactive: Number(r.mean_inactive),
      diff: Number(r.diff),
      boot_ci_lo: Number(r.boot_ci_lo),
      boot_ci_hi: Number(r.boot_ci_hi),
      perm_p: Number(r.perm_p),
      bh_fdr_q: Number(r.bh_fdr_q),
      verdict: (r.verdict ?? '').trim(),
    }));

  const parseOptNum = (v: string | undefined): number | null => {
    const s = (v ?? '').trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };

  const climateDriversAnnual: ClimateDriverAnnualRow[] = parseCsvRows<
    Record<string, string>
  >(climateAnnualText)
    .filter((r) => Number(r.year) > 0)
    .map((r) => ({
      year: Number(r.year),
      nino34_djf: parseOptNum(r.nino34_djf),
      nino34_mam: parseOptNum(r.nino34_mam),
      nino34_may: parseOptNum(r.nino34_may),
      nino34_tendency: parseOptNum(r.nino34_tendency),
      nino34_jjas: parseOptNum(r.nino34_jjas),
      dmi_djf: parseOptNum(r.dmi_djf),
      dmi_mam: parseOptNum(r.dmi_mam),
      dmi_may: parseOptNum(r.dmi_may),
      dmi_tendency: parseOptNum(r.dmi_tendency),
      dmi_jjas: parseOptNum(r.dmi_jjas),
      dmi_son: parseOptNum(r.dmi_son),
      enso_phase_jjas: (r.enso_phase_jjas ?? '').trim(),
      iod_phase_jjas: (r.iod_phase_jjas ?? '').trim(),
      iitm_all_india_anom_pct: parseOptNum(r.iitm_all_india_anom_pct),
      gridded_all_india_anom_pct: parseOptNum(r.gridded_all_india_anom_pct),
      imd_lrf_residual_pct: parseOptNum(r.imd_lrf_residual_pct),
      kerala_onset_days_june1: parseOptNum(r.kerala_onset_days_june1),
    }));

  const climateDriverCorrs: ClimateDriverCorrRow[] = parseCsvRows<
    Record<string, string>
  >(climateCorrText)
    .filter((r) => (r.target ?? '').trim().length > 0)
    .map((r) => ({
      target: r.target.trim(),
      span: (r.span ?? '').trim(),
      driver: (r.driver ?? '').trim(),
      timing: (r.timing ?? '').trim(),
      n_years: Number(r.n_years),
      pearson_r: Number(r.pearson_r),
      spearman_rho: Number(r.spearman_rho),
      r_squared_pct: Number(r.r_squared_pct),
      p_value: Number(r.p_value),
      significant_005: (r.significant_005 ?? '').trim(),
    }));

  const climatePhysicalAblation: ClimatePhysicalAblationRow[] = parseCsvRows<
    Record<string, string>
  >(climateAblationText)
    .filter((r) => (r.region ?? '').trim().length > 0 && (r.model_id ?? '').trim().length > 0)
    .map((r) => ({
      region: r.region.trim(),
      eval_window: (r.eval_window ?? '').trim(),
      model_id: r.model_id.trim(),
      model_label: (r.model_label ?? '').trim(),
      category: (r.category ?? '').trim(),
      n_test_years: Number(r.n_test_years),
      mae_pct_lpa: Number(r.mae_pct_lpa),
      rmse_pct_lpa: Number(r.rmse_pct_lpa),
      pearson_r: Number(r.pearson_r),
      msess_vs_clim: Number(r.msess_vs_clim),
      delta_rmse_vs_phys_pre: Number(r.delta_rmse_vs_phys_pre),
      prob_beats_phys_pre_pct: Number(r.prob_beats_phys_pre_pct),
    }));

  const climatePartialCorrTk: ClimatePartialCorrTkRow[] = parseCsvRows<
    Record<string, string>
  >(climatePartialText)
    .filter((r) => (r.feature_id ?? '').trim().length > 0)
    .map((r) => ({
      feature_id: r.feature_id.trim(),
      feature_label: (r.feature_label ?? '').trim(),
      n_years: Number(r.n_years),
      phys_enso_iod_r2_pct: Number(r.phys_enso_iod_r2_pct),
      raw_pearson_r: Number(r.raw_pearson_r),
      raw_p_value: Number(r.raw_p_value),
      partial_r_after_enso_iod: Number(r.partial_r_after_enso_iod),
      partial_r2_pct: Number(r.partial_r2_pct),
      partial_p_value: Number(r.partial_p_value),
      bh_fdr_q: Number(r.bh_fdr_q),
      verdict: (r.verdict ?? '').trim(),
    }));

  return {
    rainfall,
    wholeIndiaArchive,
    iitmExtended,
    iitmStations,
    indoreStationAudit,
    indoreAnnualSummary,
    indoreDailyComposite,
    indoreDailyAstroTests,
    indoreSolarNaksatras,
    paleoFileAudit,
    paleoSahiyaSeries,
    paleoMawmluhSeries,
    paleoCalibration,
    paleoFormulaGEpochs,
    paleoPreinstAstroTests,
    imdKeralaOnset,
    imdLrfAnnual,
    imdLrfBenchmark,
    imdRegionalTargets,
    imdOnsetVerification,
    imdResidualCorrection,
    imdGriddedAudit,
    imdGriddedRegionalAnnual,
    imdGriddedCells,
    imdGriddedTrends,
    imdGriddedSolarNaksatras,
    imdGriddedAstroTests,
    climateDriversAnnual,
    climateDriverCorrs,
    climatePhysicalAblation,
    climatePartialCorrTk,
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
    modelClassification,
    ruleClassification,
    statisticalAssociations,
    laggedCorrelations,
    jyotisaRuleReport,
    jyotisaSensitivity,
    jyotisaPrecession,
    jyotisaMulticatHss,
    jyotisaExtendedReport,
    jyotisaExtendedSensitivity,
  };
}
