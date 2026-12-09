import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  CoefficientBars,
  getModelSeriesColors,
  HindcastChart,
  ModelMaeChart,
} from '../components/Charts';
import {
  Footnote,
  KpiCard,
  NoticeBox,
  PageHeader,
  RiskIndicator,
  SectionHeading,
} from '../components/UiPrimitives';
import { EnsoIodBaselineSection } from '../components/EnsoIodBaselineSection';
import { ResidualAnalysisSection } from '../components/ResidualAnalysisSection';
import { ValidationSuiteSection } from '../components/ValidationSuiteSection';
import type {
  AstroFeatureRecord,
  BlockBootstrapRuleRow,
  ClimateDriverAnnualRow,
  ClimateDriverCorrRow,
  ClimatePartialCorrTkRow,
  ClimatePhysicalAblationRow,
  Holdout8020Row,
  HoldoutPrediction,
  ImdLrfAnnualRow,
  ImdLrfBenchmarkRow,
  ImdOnsetVerificationRow,
  ImdResidualCorrectionRow,
  RainfallRecord,
  RegionModelScore,
  ResidualAcfRow,
  RollingCvRow,
} from '../data/loaders';
import {
  computeRidgeCoefficients,
  computeValidationErrorBand,
} from '../data/mlMath';
import { downloadTextFile, toCsvString } from '../data/reports';
import {
  MODELS,
  REGIONS,
  regionName,
  t,
  type Language,
  type ModelName,
  type RegionName,
} from '../data/translations';

export function AiModelLabPage({
  rainfall,
  scores,
  predictions,
  astroFeatures,
  rollingCv,
  holdout8020,
  residualsAcf,
  blockBootstrapRules,
  imdLrfAnnual,
  imdLrfBenchmark,
  imdOnsetVerification,
  imdResidualCorrection,
  climateDriversAnnual,
  climateDriverCorrs,
  climatePhysicalAblation,
  climatePartialCorrTk,
  region,
  lang,
}: {
  rainfall: RainfallRecord[];
  scores: RegionModelScore[];
  predictions: HoldoutPrediction[];
  astroFeatures: AstroFeatureRecord[];
  rollingCv: RollingCvRow[];
  holdout8020: Holdout8020Row[];
  residualsAcf: ResidualAcfRow[];
  blockBootstrapRules: BlockBootstrapRuleRow[];
  imdLrfAnnual: ImdLrfAnnualRow[];
  imdLrfBenchmark: ImdLrfBenchmarkRow[];
  imdOnsetVerification: ImdOnsetVerificationRow[];
  imdResidualCorrection: ImdResidualCorrectionRow[];
  climateDriversAnnual: ClimateDriverAnnualRow[];
  climateDriverCorrs: ClimateDriverCorrRow[];
  climatePhysicalAblation: ClimatePhysicalAblationRow[];
  climatePartialCorrTk: ClimatePartialCorrTkRow[];
  region: RegionName;
  lang: Language;
}) {
  const [activeTab, setActiveTab] = useState<
    'climate' | 'residual' | 'validation' | 'holdout'
  >('climate');
  const [selectedModels, setSelectedModels] = useState<ModelName[]>([
    'Climatology',
    'Ridge ML',
    'Ridge + Astro Hybrid',
    'Ridge + Random Control',
  ]);
  const [inspectYear, setInspectYear] = useState<number>(2002);
  const [inspectMethod, setInspectMethod] = useState<ModelName>(
    'Ridge + Astro Hybrid',
  );

  const modelColors = getModelSeriesColors();

  const regionScores = useMemo(
    () =>
      scores
        .filter((s) => s.region === region)
        .sort((a, b) => a.mae_mm - b.mae_mm),
    [scores, region],
  );

  const regionPreds = useMemo(
    () => predictions.filter((p) => p.region === region),
    [predictions, region],
  );

  const bestScore = regionScores[0];
  const baselineRidgeScore = regionScores.find((s) => s.model === 'Ridge ML');
  const ridgeAstroScore = regionScores.find(
    (s) => s.model === 'Ridge + Astro Hybrid',
  );
  const randCtrlScore = regionScores.find(
    (s) => s.model === 'Ridge + Random Control',
  );

  const allRegionsMatrix = useMemo(() => {
    const pick = (reg: RegionName, m: ModelName) =>
      scores.find((s) => s.region === reg && s.model === m)?.mae_mm ?? null;

    const rows = REGIONS.map((reg) => ({
      region: reg,
      clim: pick(reg, 'Climatology'),
      ridge: pick(reg, 'Ridge ML'),
      astroOnly: pick(reg, 'Astro-Only Ridge'),
      ridgeAstro: pick(reg, 'Ridge + Astro Hybrid'),
      rf: pick(reg, 'Random Forest ML'),
      rfAstro: pick(reg, 'RF + Astro Hybrid'),
      randCtrl: pick(reg, 'Ridge + Random Control'),
    }));

    const meanOf = (vals: (number | null)[]) => {
      const valid = vals.filter((v): v is number => v !== null);
      return valid.length > 0
        ? valid.reduce((a, b) => a + b, 0) / valid.length
        : null;
    };

    const pooled = {
      clim: meanOf(rows.map((r) => r.clim)),
      ridge: meanOf(rows.map((r) => r.ridge)),
      astroOnly: meanOf(rows.map((r) => r.astroOnly)),
      ridgeAstro: meanOf(rows.map((r) => r.ridgeAstro)),
      rf: meanOf(rows.map((r) => r.rf)),
      rfAstro: meanOf(rows.map((r) => r.rfAstro)),
      randCtrl: meanOf(rows.map((r) => r.randCtrl)),
    };

    return { rows, pooled };
  }, [scores]);

  const inspectedRow = useMemo(
    () =>
      regionPreds.find(
        (p) => p.year === inspectYear && p.model === inspectMethod,
      ),
    [regionPreds, inspectYear, inspectMethod],
  );

  const inspectedAstro = useMemo(
    () => astroFeatures.find((a) => a.year === inspectYear),
    [astroFeatures, inspectYear],
  );

  const ridgeCoefficients = useMemo(
    () => computeRidgeCoefficients(rainfall, region),
    [rainfall, region],
  );

  const errorBandMm = useMemo(
    () => computeValidationErrorBand(rainfall, region, inspectMethod),
    [rainfall, region, inspectMethod],
  );

  const toggleModel = (model: ModelName) => {
    setSelectedModels((prev) =>
      prev.includes(model)
        ? prev.filter((m) => m !== model)
        : [...prev, model],
    );
  };

  const handleDownloadCsv = () => {
    const headers = [
      'region',
      'year',
      'model',
      'observed_mm',
      'predicted_mm',
      'observed_anomaly_pct',
      'predicted_anomaly_pct',
      'actual_class',
      'predicted_class',
      'reference_mm',
    ];
    const csv = toCsvString(
      headers,
      regionPreds.map((p) => ({ ...p })),
    );
    const slug = region.toLowerCase().replace(/\s+/g, '_');
    downloadTextFile(
      csv,
      `model_holdout_ablation_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadScoresCsv = () => {
    const headers = [
      'region',
      'model',
      'n_test_years',
      'mae_mm',
      'rmse_mm',
      'balanced_accuracy',
      'macro_f1',
    ];
    const csv = toCsvString(
      headers,
      scores.map((s) => ({ ...s })),
    );
    downloadTextFile(
      csv,
      'astronomical_ablation_scores_all_regions.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadAstroFeaturesCsv = () => {
    if (astroFeatures.length === 0) return;
    const headers = Object.keys(astroFeatures[0]);
    const csv = toCsvString(
      headers,
      astroFeatures.map((a) => ({ ...a })),
    );
    downloadTextFile(
      csv,
      'pre_31_may_astronomical_features_1871_2016.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const deltaVsRidge =
    ridgeAstroScore && baselineRidgeScore
      ? ridgeAstroScore.mae_mm - baselineRidgeScore.mae_mm
      : null;

  return (
    <div>
      <PageHeader
        title={t(lang, 'models')}
        description={t(lang, 'model_desc')}
        metaItems={[
          regionName(lang, region),
          t(lang, 'holdout'),
          'Rolling-Origin CV · 80/20 Split · Block Bootstrap · Ljung-Box',
        ]}
      />

      {/* View Switcher: ENSO/IOD Physical Baseline vs Residual Analysis vs 5-Method Validation Suite vs Fixed Holdout Benchmark */}
      <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('climate')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'climate'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {lang === 'hi'
            ? 'ENSO (Niño 3.4) व IOD भौतिक आधार रेखा (1870–2026)'
            : lang === 'sa'
              ? 'ENSO (Niño 3.4) · IOD भौतिक-आधाररेखा (1870–2026)'
              : 'ENSO & IOD Physical Baseline (1870–2026)'}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('residual')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'residual'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {lang === 'hi'
            ? 'अवशेष विश्लेषण और परंपरा बनाम पूर्वानुमान (IMD 1988–2026)'
            : lang === 'sa'
              ? 'अवशेष-विश्लेषणम् · परम्परा बनाम पूर्वानुमानम् (1988–2026)'
              : 'Residual Analysis & Tradition vs. Forecast (IMD 1988–2026)'}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('validation')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'validation'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {t(lang, 'tab_validation_suite')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('holdout')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'holdout'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {t(lang, 'tab_holdout_benchmark')}
        </button>
      </div>

      {activeTab === 'climate' ? (
        <EnsoIodBaselineSection
          driversAnnual={climateDriversAnnual}
          correlations={climateDriverCorrs}
          ablation={climatePhysicalAblation}
          partialCorrTk={climatePartialCorrTk}
          lang={lang}
        />
      ) : activeTab === 'residual' ? (
        <ResidualAnalysisSection
          imdLrfAnnual={imdLrfAnnual}
          imdLrfBenchmark={imdLrfBenchmark}
          imdOnsetVerification={imdOnsetVerification}
          imdResidualCorrection={imdResidualCorrection}
          astroFeatures={astroFeatures}
          predictions={predictions}
          scores={scores}
          lang={lang}
        />
      ) : activeTab === 'validation' ? (
        <ValidationSuiteSection
          rainfall={rainfall}
          astroFeatures={astroFeatures}
          rollingCv={rollingCv}
          holdout8020={holdout8020}
          residualsAcf={residualsAcf}
          blockBootstrapRules={blockBootstrapRules}
          region={region}
          lang={lang}
        />
      ) : (
        <>
      {/* Top 4 KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 mb-6">
        <KpiCard
          label={t(lang, 'best_model')}
          value={bestScore ? bestScore.mae_mm.toFixed(2) : '—'}
          unit="mm"
          footnote={bestScore?.model ?? '—'}
          tone="teal"
        />
        <KpiCard
          label="Ridge + Astro Hybrid MAE"
          value={ridgeAstroScore ? ridgeAstroScore.mae_mm.toFixed(2) : '—'}
          unit="mm"
          footnote={
            deltaVsRidge !== null
              ? `${deltaVsRidge >= 0 ? '+' : ''}${deltaVsRidge.toFixed(2)} mm vs Ridge ML`
              : '—'
          }
          tone={deltaVsRidge !== null && deltaVsRidge < 0 ? 'teal' : 'amber'}
        />
        <KpiCard
          label="Matched Random Control"
          value={randCtrlScore ? randCtrlScore.mae_mm.toFixed(2) : '—'}
          unit="mm"
          footnote="30-seed mean (+16 noise features)"
          tone="red"
        />
        <KpiCard
          label={t(lang, 'forecast_cutoff')}
          value={t(lang, 'cutoff_value')}
          footnote={`21 holdout yrs · 1996–2016`}
        />
      </div>

      {/* MAE Chart + Full Metrics Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <section className="xl:col-span-5">
          <SectionHeading title={t(lang, 'model_comparison')} />
          <ModelMaeChart scores={regionScores} />
        </section>

        <section className="xl:col-span-7 flex flex-col justify-between gap-4">
          <div>
            <SectionHeading
              title={`${t(lang, 'model_comparison')} · MAE / RMSE / F1`}
              subtitle={regionName(lang, region)}
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">Model</th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        MAE (mm)
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Δ vs Ridge
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        RMSE (mm)
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Bal. Acc
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Macro-F1
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {regionScores.map((s, idx) => {
                      const delta = baselineRidgeScore
                        ? s.mae_mm - baselineRidgeScore.mae_mm
                        : 0;
                      return (
                        <tr
                          key={s.model}
                          className={
                            idx === 0
                              ? 'bg-[var(--bg-surface-active)]'
                              : 'hover:bg-[var(--bg-surface-hover)]'
                          }
                        >
                          <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                            {s.model}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              idx === 0
                                ? 'text-[var(--accent-teal)] font-semibold'
                                : 'text-[var(--ink-body)]'
                            }`}
                          >
                            {s.mae_mm.toFixed(3)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              s.model === 'Ridge ML'
                                ? 'text-[var(--ink-muted)]'
                                : delta < 0
                                  ? 'text-[var(--accent-teal)]'
                                  : 'text-[var(--accent-red)]'
                            }`}
                          >
                            {s.model === 'Ridge ML'
                              ? '0.00'
                              : `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {s.rmse_mm.toFixed(3)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {s.balanced_accuracy.toFixed(4)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {s.macro_f1.toFixed(4)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <NoticeBox variant="info">{t(lang, 'baseline_note')}</NoticeBox>
        </section>
      </div>

      {/* All-Regions Astronomical Hybrid Ablation Matrix */}
      <section className="mb-6">
        <SectionHeading
          title={t(lang, 'ablation_summary_title')}
          subtitle={t(lang, 'ablation_summary_desc')}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadScoresCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>Ablation Scores (CSV)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadAstroFeaturesCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                <span>1871–2016 Ephemeris (CSV)</span>
              </button>
            </div>
          }
        />

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden mb-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">
                    Region (1996–2016 MAE, mm)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Climatology
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Ridge ML
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Astro-Only
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Ridge + Astro
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">RF ML</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    RF + Astro
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Random Ctrl
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {allRegionsMatrix.rows.map((row) => {
                  const vals = [
                    row.clim,
                    row.ridge,
                    row.astroOnly,
                    row.ridgeAstro,
                    row.rf,
                    row.rfAstro,
                    row.randCtrl,
                  ].filter((v): v is number => v !== null);
                  const rowBest = Math.min(...vals);
                  const cellCls = (v: number | null) =>
                    v !== null && v === rowBest
                      ? 'text-[var(--accent-teal)] font-semibold'
                      : 'text-[var(--ink-body)]';

                  return (
                    <tr
                      key={row.region}
                      className={
                        row.region === region
                          ? 'bg-[var(--bg-surface-active)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }
                    >
                      <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                        {regionName(lang, row.region)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${cellCls(row.clim)}`}
                      >
                        {row.clim?.toFixed(2) ?? '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${cellCls(row.ridge)}`}
                      >
                        {row.ridge?.toFixed(2) ?? '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${cellCls(row.astroOnly)}`}
                      >
                        {row.astroOnly?.toFixed(2) ?? '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${cellCls(row.ridgeAstro)}`}
                      >
                        {row.ridgeAstro?.toFixed(2) ?? '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${cellCls(row.rf)}`}
                      >
                        {row.rf?.toFixed(2) ?? '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${cellCls(row.rfAstro)}`}
                      >
                        {row.rfAstro?.toFixed(2) ?? '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${cellCls(row.randCtrl)}`}
                      >
                        {row.randCtrl?.toFixed(2) ?? '—'}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-[var(--bg-surface-alt)] border-t-2 border-[var(--border-card)] font-semibold">
                  <td className="py-2.5 px-3 text-[var(--ink-primary)]">
                    6-Region Mean MAE (mm)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--accent-teal)]">
                    {allRegionsMatrix.pooled.clim?.toFixed(2) ?? '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-primary)]">
                    {allRegionsMatrix.pooled.ridge?.toFixed(2) ?? '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-primary)]">
                    {allRegionsMatrix.pooled.astroOnly?.toFixed(2) ?? '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--accent-red)]">
                    {allRegionsMatrix.pooled.ridgeAstro?.toFixed(2) ?? '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-primary)]">
                    {allRegionsMatrix.pooled.rf?.toFixed(2) ?? '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-primary)]">
                    {allRegionsMatrix.pooled.rfAstro?.toFixed(2) ?? '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                    {allRegionsMatrix.pooled.randCtrl?.toFixed(2) ?? '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <NoticeBox variant="info">
          <span className="font-semibold text-[var(--ink-primary)]">
            Scientific ablation finding:
          </span>{' '}
          Across the 6 regions on untouched 1996–2016 holdout years, historical{' '}
          <span className="font-semibold">Climatology</span> achieves the lowest
          mean MAE ({allRegionsMatrix.pooled.clim?.toFixed(2)} mm). Adding the
          16 pre-31-May astronomical features to Ridge ML increases 6-region
          mean MAE from {allRegionsMatrix.pooled.ridge?.toFixed(2)} mm to{' '}
          {allRegionsMatrix.pooled.ridgeAstro?.toFixed(2)} mm — slightly worse
          than adding 16 pure-noise random features (30-seed control:{' '}
          {allRegionsMatrix.pooled.randCtrl?.toFixed(2)} mm).{' '}
          <span className="font-semibold">RF + Astro Hybrid</span> (
          {allRegionsMatrix.pooled.rfAstro?.toFixed(2)} mm) essentially matches
          rainfall-only RF ({allRegionsMatrix.pooled.rf?.toFixed(2)} mm), with a
          localized improvement in West Central India (89.50 vs 92.91 mm
          Climatology) that does not generalize across regions or survive
          multiple-testing correction.
        </NoticeBox>
      </section>

      {/* Observed vs Historical Hindcast Plot */}
      <section className="mb-6">
        <SectionHeading
          title={t(lang, 'hindcast_plot')}
          subtitle="1996–2016"
          action={
            <div className="flex flex-wrap items-center gap-1.5">
              {MODELS.map((m) => {
                const active = selectedModels.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleModel(m)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: active
                          ? modelColors[m]
                          : 'var(--ink-subtle)',
                      }}
                    />
                    <span>{m}</span>
                  </button>
                );
              })}
            </div>
          }
        />
        <HindcastChart
          predictions={regionPreds}
          selectedModels={selectedModels}
          lang={lang}
        />
      </section>

      {/* Individual Hindcast Inspector + Ridge Coefficients */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <section className="xl:col-span-5 space-y-4">
          <SectionHeading title={t(lang, 'inspect')} />

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="inspect-year-slider"
                  className="text-xs font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)]"
                >
                  {t(lang, 'year')}
                </label>
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--accent-teal)]">
                  {inspectYear}
                </span>
              </div>
              <input
                id="inspect-year-slider"
                type="range"
                min={1996}
                max={2016}
                step={1}
                value={inspectYear}
                onChange={(e) => setInspectYear(Number(e.target.value))}
                className="w-full telemetry-slider"
              />
              <div className="flex justify-between mt-1 text-[10px] font-mono text-[var(--ink-subtle)]">
                <span>1996</span>
                <span>2006</span>
                <span>2016</span>
              </div>
            </div>

            <div>
              <label
                htmlFor="inspect-method-select"
                className="block text-xs font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-1.5"
              >
                {t(lang, 'chosen_model')}
              </label>
              <select
                id="inspect-method-select"
                value={inspectMethod}
                onChange={(e) => setInspectMethod(e.target.value as ModelName)}
                className="w-full rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
              >
                {MODELS.map((m) => (
                  <option
                    key={m}
                    value={m}
                    className="bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                  >
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {inspectedRow && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3.5">
              <KpiCard
                label={t(lang, 'predicted')}
                value={inspectedRow.predicted_mm.toFixed(1)}
                unit="mm"
                footnote={`${t(lang, 'actual')}: ${inspectedRow.observed_mm.toFixed(1)} mm`}
              />
              <KpiCard
                label={t(lang, 'model_class')}
                value={
                  inspectedRow.predicted_anomaly_pct >= 0
                    ? `+${inspectedRow.predicted_anomaly_pct.toFixed(1)}%`
                    : `${inspectedRow.predicted_anomaly_pct.toFixed(1)}%`
                }
                footnote={
                  <div className="flex items-center justify-between gap-2">
                    <RiskIndicator
                      rainfallClass={inspectedRow.predicted_class}
                      lang={lang}
                    />
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      {t(lang, 'historic_only')}
                    </span>
                  </div>
                }
              />
            </div>
          )}

          {inspectedAstro && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-3.5 text-xs font-mono space-y-1 text-[var(--ink-secondary)]">
              <div className="uppercase tracking-[0.08em] text-[10.5px] text-[var(--ink-muted)] mb-1">
                Pre-31-May Astronomical Snapshot ({inspectYear})
              </div>
              <div className="flex justify-between">
                <span>Meṣa Saṅkrānti (IST):</span>
                <span className="text-[var(--ink-primary)]">
                  {inspectedAstro.mesa_date_ist}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Caitra Śukla Pratipadā:</span>
                <span className="text-[var(--ink-primary)]">
                  {inspectedAstro.caitra_date_ist} (score{' '}
                  {inspectedAstro.caitra_benefic_score >= 0 ? '+' : ''}
                  {inspectedAstro.caitra_benefic_score})
                </span>
              </div>
              <div className="flex justify-between">
                <span>Saptanāḍī Balance (31 May):</span>
                <span className="text-[var(--ink-primary)]">
                  {inspectedAstro.saptanadi_water_balance.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Mars Ahead of Sun (KP 75–78):</span>
                <span className="text-[var(--ink-primary)]">
                  {inspectedAstro.mars_ahead_of_sun ? 'Yes (dry flag)' : 'No'}
                </span>
              </div>
            </div>
          )}

          {errorBandMm !== null && (
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed font-mono">
              {lang === 'hi'
                ? `1981–1995 परीक्षण में पूर्ण त्रुटि का 80वाँ प्रतिशतक ±${errorBandMm.toFixed(1)} मिमी; इसे विश्वसनीय पूर्वानुमान-अंतराल न मानें।`
                : lang === 'sa'
                  ? `1981–1995 पूर्वपरीक्षणे निरपेक्षत्रुट्याः ८०-तमः प्रतिशतकः ±${errorBandMm.toFixed(1)} मिमी; एतत् प्रमाणित-पूर्वानुमान-अन्तरालं न मन्यताम्।`
                  : `Pre-holdout 1981–1995 absolute-error 80th percentile: ±${errorBandMm.toFixed(1)} mm; not a calibrated prediction interval.`}
            </p>
          )}
        </section>

        <section className="xl:col-span-7">
          <SectionHeading
            title={t(lang, 'ridge_coeff')}
            subtitle={`1874–1995 Rainfall Baseline · ${t(lang, 'coef_unit')}`}
          />
          <CoefficientBars coefficients={ridgeCoefficients} lang={lang} />
          <p className="mt-2.5 text-xs text-[var(--ink-muted)] leading-relaxed">
            {t(lang, 'ridge_note')}
          </p>
        </section>
      </div>

      {/* Climate Drivers Still Missing Warning */}
      <div className="mb-5">
        <NoticeBox variant="warning">{t(lang, 'missing_climate')}</NoticeBox>
      </div>

      {/* Download Holdout CSV */}
      <div>
        <button
          type="button"
          onClick={handleDownloadCsv}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>{t(lang, 'download_data')}</span>
        </button>
      </div>
        </>
      )}

      <Footnote lang={lang} extra={t(lang, 'classification_notice')} />
    </div>
  );
}
