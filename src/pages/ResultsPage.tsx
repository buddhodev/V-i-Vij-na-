import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import {
  AssociationEffectChart,
  LaggedCorrelationChart,
} from '../components/Charts';
import { EnsoIodBaselineSection } from '../components/EnsoIodBaselineSection';
import { EquinooTmaxSection } from '../components/EquinooTmaxSection';
import { Era5PremonsoonSection } from '../components/Era5PremonsoonSection';
import { ImdGriddedSection } from '../components/ImdGriddedSection';
import { JyotisaReportSection } from '../components/JyotisaReportSection';
import { KhanarBhadrabahuResearchSection } from '../components/KhanarBhadrabahuResearchSection';
import { PhysicalIndicesSnowSection } from '../components/PhysicalIndicesSnowSection';
import { PrecessionAblationSection } from '../components/PrecessionAblationSection';
import { PublicationVerificationSection } from '../components/PublicationVerificationSection';
import { TminDtrAstroSection } from '../components/TminDtrAstroSection';
import {
  Footnote,
  KpiCard,
  NoticeBox,
  PageHeader,
  SectionHeading,
} from '../components/UiPrimitives';
import {
  analyzeCustomTkCsv,
  type CustomTkAnalysisOutput,
} from '../data/liveTkAnalyzer';
import type {
  ClimateDriverAnnualRow,
  ClimateDriverCorrRow,
  ClimatePartialCorrTkRow,
  ClimatePhysicalAblationRow,
  ImdGriddedAstroTestRow,
  ImdGriddedAudit,
  ImdGriddedCellRow,
  ImdGriddedRegionalAnnualRow,
  ImdGriddedSolarNaksRow,
  ImdGriddedTrendRow,
  ImdKeralaOnsetRow,
  ImdLrfAnnualRow,
  ImdLrfBenchmarkRow,
  ImdOnsetVerificationRow,
  ImdRegionalTargetRow,
  ImdResidualCorrectionRow,
  IndoreAnnualSummaryRow,
  IndoreDailyAstroTestRow,
  IndoreSolarNaksatraRow,
  IndoreStationAuditRow,
  JyotisaExtendedRuleReportRow,
  JyotisaExtendedSensitivityRow,
  JyotisaMulticatHssRow,
  JyotisaPrecessionRow,
  JyotisaRuleReportRow,
  JyotisaSensitivityRow,
  LaggedCorrelationRow,
  ModelClassificationRow,
  PaleoCalibrationRow,
  PaleoFileAuditRow,
  PaleoFormulaGEpochRow,
  PaleoPreinstAstroRow,
  PaleoSeriesPointRow,
  RainfallRecord,
  RuleClassificationRow,
  StatisticalAssociationRow,
} from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import {
  REGIONS,
  regionName,
  t,
  type Language,
  type RegionName,
} from '../data/translations';

export function ResultsPage({
  rainfall,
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
  iitmExtendedCount,
  iitmStationCount,
  indoreStationAudit,
  indoreAnnualSummary,
  indoreDailyAstroTests,
  indoreSolarNaksatras,
  paleoFileAudit = [],
  paleoSahiyaSeries = [],
  paleoMawmluhSeries = [],
  paleoCalibration = [],
  paleoFormulaGEpochs = [],
  paleoPreinstAstroTests = [],
  imdKeralaOnset = [],
  imdLrfAnnual = [],
  imdLrfBenchmark = [],
  imdRegionalTargets = [],
  imdOnsetVerification = [],
  imdResidualCorrection = [],
  imdGriddedAudit,
  imdGriddedRegionalAnnual = [],
  imdGriddedCells = [],
  imdGriddedTrends = [],
  imdGriddedSolarNaksatras = [],
  imdGriddedAstroTests = [],
  climateDriversAnnual = [],
  climateDriverCorrs = [],
  climatePhysicalAblation = [],
  climatePartialCorrTk = [],
  totalCatalogRules,
  region,
  lang,
}: {
  rainfall: RainfallRecord[];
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
  iitmExtendedCount: number;
  iitmStationCount: number;
  indoreStationAudit: IndoreStationAuditRow[];
  indoreAnnualSummary: IndoreAnnualSummaryRow[];
  indoreDailyAstroTests: IndoreDailyAstroTestRow[];
  indoreSolarNaksatras: IndoreSolarNaksatraRow[];
  paleoFileAudit?: PaleoFileAuditRow[];
  paleoSahiyaSeries?: PaleoSeriesPointRow[];
  paleoMawmluhSeries?: PaleoSeriesPointRow[];
  paleoCalibration?: PaleoCalibrationRow[];
  paleoFormulaGEpochs?: PaleoFormulaGEpochRow[];
  paleoPreinstAstroTests?: PaleoPreinstAstroRow[];
  imdKeralaOnset?: ImdKeralaOnsetRow[];
  imdLrfAnnual?: ImdLrfAnnualRow[];
  imdLrfBenchmark?: ImdLrfBenchmarkRow[];
  imdRegionalTargets?: ImdRegionalTargetRow[];
  imdOnsetVerification?: ImdOnsetVerificationRow[];
  imdResidualCorrection?: ImdResidualCorrectionRow[];
  imdGriddedAudit?: ImdGriddedAudit;
  imdGriddedRegionalAnnual?: ImdGriddedRegionalAnnualRow[];
  imdGriddedCells?: ImdGriddedCellRow[];
  imdGriddedTrends?: ImdGriddedTrendRow[];
  imdGriddedSolarNaksatras?: ImdGriddedSolarNaksRow[];
  imdGriddedAstroTests?: ImdGriddedAstroTestRow[];
  climateDriversAnnual?: ClimateDriverAnnualRow[];
  climateDriverCorrs?: ClimateDriverCorrRow[];
  climatePhysicalAblation?: ClimatePhysicalAblationRow[];
  climatePartialCorrTk?: ClimatePartialCorrTkRow[];
  totalCatalogRules: number;
  region: RegionName;
  lang: Language;
}) {
  const [activeTab, setActiveTab] = useState<
    | 'publication_report'
    | 'precession_ablation'
    | 'kb_bb_research'
    | 'jyotisa'
    | 'climate'
    | 'physical_snow'
    | 'equinoo_tmax'
    | 'era5_premonsoon'
    | 'tmin_dtr_astro'
    | 'gridded'
    | 'parts_ab'
  >('publication_report');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [customTk, setCustomTk] = useState<CustomTkAnalysisOutput | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadFilename, setUploadFilename] = useState<string>('');
  const [evalWindow, setEvalWindow] = useState<
    'Holdout (1996–2016)' | 'Expanding CV (1966–2016)'
  >('Expanding CV (1966–2016)');
  const [cmModel, setCmModel] = useState<string>('Ridge + Astro Hybrid');
  const [imdScheme, setImdScheme] = useState<'IMD4' | 'PM10'>('IMD4');
  const [selectedImdSubset, setSelectedImdSubset] =
    useState<string>('ALL_1988_2026');
  const [targetVar, setTargetVar] = useState<'JJAS' | 'MAM' | 'ANN'>('JJAS');
  const [selectedLagIndicator, setSelectedLagIndicator] = useState<string>(
    'mesa_weekday_benefic',
  );

  const filteredImdBenchmarks = useMemo(
    () =>
      imdLrfBenchmark.filter((b) =>
        imdScheme === 'IMD4'
          ? b.class_scheme.includes('±4%')
          : b.class_scheme.includes('±10%'),
      ),
    [imdLrfBenchmark, imdScheme],
  );

  const activeImdBench = useMemo(
    () =>
      filteredImdBenchmarks.find((b) => b.subset_id === selectedImdSubset) ??
      filteredImdBenchmarks[0] ??
      null,
    [filteredImdBenchmarks, selectedImdSubset],
  );

  const handleDownloadImdBenchCsv = () => {
    if (imdLrfBenchmark.length === 0) return;
    const headers = Object.keys(imdLrfBenchmark[0]);
    const csv = toCsvString(
      headers,
      imdLrfBenchmark.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'imd_lrf_verification_benchmark_1988_2026.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  // Part A.1: Model classification rows for selected region & window
  const regionModelRows = useMemo(
    () =>
      modelClassification
        .filter((r) => r.region === region && r.eval_window === evalWindow)
        .sort((a, b) => b.balanced_accuracy - a.balanced_accuracy),
    [modelClassification, region, evalWindow],
  );

  useEffect(() => {
    if (
      regionModelRows.length > 0 &&
      !regionModelRows.some((r) => r.model === cmModel)
    ) {
      setCmModel(regionModelRows[0].model);
    }
  }, [regionModelRows, cmModel]);

  const activeCmRow = useMemo(
    () =>
      regionModelRows.find((r) => r.model === cmModel) ?? regionModelRows[0],
    [regionModelRows, cmModel],
  );

  const mergedRuleClassification = useMemo(
    () =>
      customTk
        ? [...customTk.ruleClassifications, ...ruleClassification]
        : ruleClassification,
    [customTk, ruleClassification],
  );

  const mergedAssociations = useMemo(
    () =>
      customTk
        ? [...customTk.associations, ...statisticalAssociations]
        : statisticalAssociations,
    [customTk, statisticalAssociations],
  );

  const mergedLagged = useMemo(
    () =>
      customTk
        ? [...customTk.lagged, ...laggedCorrelations]
        : laggedCorrelations,
    [customTk, laggedCorrelations],
  );

  // Part A.2: Individual traditional rule binary classifiers for selected region
  const regionRuleRows = useMemo(
    () =>
      mergedRuleClassification
        .filter((r) => r.region === region)
        .sort((a, b) => b.balanced_accuracy - a.balanced_accuracy),
    [mergedRuleClassification, region],
  );

  // Part B.1: Statistical associations for selected region & target variable
  const regionAssocRows = useMemo(
    () =>
      mergedAssociations
        .filter((r) => r.region === region && r.target_var === targetVar)
        .sort((a, b) => Math.abs(b.spearman_rho) - Math.abs(a.spearman_rho)),
    [mergedAssociations, region, targetVar],
  );

  // Part B.2: Lagged correlations for selected indicator & region
  const indicatorOptions = useMemo(() => {
    const seen = new Map<string, { key: string; ruleId: string; label: string }>();
    for (const r of mergedLagged) {
      if (r.region === region && !seen.has(r.indicator_key)) {
        seen.set(r.indicator_key, {
          key: r.indicator_key,
          ruleId: r.rule_id,
          label: r.indicator_label,
        });
      }
    }
    return Array.from(seen.values());
  }, [mergedLagged, region]);

  const selectedLagRows = useMemo(
    () =>
      mergedLagged
        .filter(
          (r) =>
            r.region === region && r.indicator_key === selectedLagIndicator,
        )
        .sort((a, b) => a.lag_years - b.lag_years),
    [mergedLagged, region, selectedLagIndicator],
  );

  const handleUploadTkCsv = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = analyzeCustomTkCsv(text, rainfall, REGIONS);
      if (res.error || !res.data) {
        setUploadError(res.error ?? 'Unable to parse uploaded TK CSV.');
        setCustomTk(null);
      } else {
        setCustomTk(res.data);
        setUploadFilename(file.name);
        const firstCustomKey = res.data.associations[0]?.indicator_key;
        if (firstCustomKey) setSelectedLagIndicator(firstCustomKey);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleDownloadTkTemplate = () => {
    const sampleRows = Array.from({ length: 146 }, (_, i) => ({
      year: 1871 + i,
      new_tk_wet_indicator: i % 3 === 0 ? 1 : 0,
      new_tk_dry_score: i % 5 === 0 ? 1 : -1,
    }));
    const csv = toCsvString(
      ['year', 'new_tk_wet_indicator', 'new_tk_dry_score'],
      sampleRows,
    );
    downloadTextFile(
      csv,
      'tk_indicator_update_template_1871_2016.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  // Summary KPIs
  const bestModelBalAcc = regionModelRows[0];
  const strongestAssoc = regionAssocRows[0];
  const fdrSigPearson = regionAssocRows.filter((r) => r.pearson_q < 0.05).length;
  const fdrSigSpearman = regionAssocRows.filter(
    (r) => r.spearman_q < 0.05,
  ).length;
  const fdrSigChi2 = regionAssocRows.filter((r) => r.chi2_q < 0.05).length;

  const slug = region.toLowerCase().replace(/\s+/g, '_');

  const handleDownloadModelClassCsv = () => {
    if (regionModelRows.length === 0) return;
    const headers = Object.keys(regionModelRows[0]);
    const csv = toCsvString(
      headers,
      regionModelRows.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      `partA_model_classification_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadRuleClassCsv = () => {
    if (regionRuleRows.length === 0) return;
    const headers = Object.keys(regionRuleRows[0]);
    const csv = toCsvString(
      headers,
      regionRuleRows.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      `partA_traditional_rule_classification_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadAssocCsv = () => {
    if (regionAssocRows.length === 0) return;
    const headers = Object.keys(regionAssocRows[0]);
    const csv = toCsvString(
      headers,
      regionAssocRows.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      `partB_statistical_associations_${targetVar.toLowerCase()}_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadLaggedCsv = () => {
    const allRegionLags = laggedCorrelations.filter((r) => r.region === region);
    if (allRegionLags.length === 0) return;
    const headers = Object.keys(allRegionLags[0]);
    const csv = toCsvString(
      headers,
      allRegionLags.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      `partB_lagged_correlations_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const cmMatrix = activeCmRow
    ? [
        [activeCmRow.cm_b_b, activeCmRow.cm_b_n, activeCmRow.cm_b_a],
        [activeCmRow.cm_n_b, activeCmRow.cm_n_n, activeCmRow.cm_n_a],
        [activeCmRow.cm_a_b, activeCmRow.cm_a_n, activeCmRow.cm_a_a],
      ]
    : null;

  const classLabels = ['Below normal', 'Near normal', 'Above normal'] as const;

  return (
    <div>
      <PageHeader
        title={t(lang, 'results_title')}
        description={t(lang, 'results_desc')}
        metaItems={[
          regionName(lang, region),
          'Jyotiṣa Falsification Report (Steps 1–6 · Formulas A–H)',
          `${totalCatalogRules.toLocaleString()} Rules · 14 Corpora`,
        ]}
      />

      {/* Primary Results View Switcher */}
      <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-[var(--border-card)] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('publication_report')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'publication_report'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          5-Stage Verification &amp; Ablation Report (1951–2026)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('jyotisa')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'jyotisa'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          Jyotiṣa Falsification Report (Steps 1–6 · Formulas A–H)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('precession_ablation')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'precession_ablation'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          Precession Correction (Tropical vs. Sidereal · 1951–2026)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('kb_bb_research')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'kb_bb_research'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          Khanār Bacan &amp; Bhadrabāhu Research (1901–2026)
        </button>
        {climateDriversAnnual.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('climate')}
            className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
              activeTab === 'climate'
                ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
                : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
            }`}
          >
            ENSO (Niño 3.4) &amp; IOD Physical Control (1870–2026)
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('equinoo_tmax')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'equinoo_tmax'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          ERA5 EQUINOO &amp; IMD 1° Tmax (1951–2026 · 9.49M Obs)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('era5_premonsoon')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'era5_premonsoon'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          ERA5 Pre-Monsoon Vāyu &amp; Onset (1951–2026 · 780K Obs)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('physical_snow')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'physical_snow'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          SOI, Multi-Driver &amp; Rutgers Eurasian Snow (1871–2026)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('tmin_dtr_astro')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'tmin_dtr_astro'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          IMD 1° Tmin/DTR &amp; 1901–2026 Ephemeris (9.50M Obs)
        </button>
        {imdGriddedAudit && (
          <button
            type="button"
            onClick={() => setActiveTab('gridded')}
            className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
              activeTab === 'gridded'
                ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
                : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
            }`}
          >
            IMD 0.25° Gridded (23.85 GB · 1901–2024 · 4,964 Cells)
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('parts_ab')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
            activeTab === 'parts_ab'
              ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
          }`}
        >
          Part A &amp; B: Classification, Associations &amp; Live TK Uploader
        </button>
      </div>

      {activeTab === 'publication_report' ? (
        <PublicationVerificationSection imdRegionalTargets={imdRegionalTargets} />
      ) : activeTab === 'precession_ablation' ? (
        <PrecessionAblationSection />
      ) : activeTab === 'kb_bb_research' ? (
        <KhanarBhadrabahuResearchSection />
      ) : activeTab === 'climate' && climateDriversAnnual.length > 0 ? (
        <EnsoIodBaselineSection
          driversAnnual={climateDriversAnnual}
          correlations={climateDriverCorrs}
          ablation={climatePhysicalAblation}
          partialCorrTk={climatePartialCorrTk}
          lang={lang}
        />
      ) : activeTab === 'equinoo_tmax' ? (
        <EquinooTmaxSection />
      ) : activeTab === 'era5_premonsoon' ? (
        <Era5PremonsoonSection />
      ) : activeTab === 'physical_snow' ? (
        <PhysicalIndicesSnowSection />
      ) : activeTab === 'tmin_dtr_astro' ? (
        <TminDtrAstroSection />
      ) : activeTab === 'gridded' && imdGriddedAudit ? (
        <ImdGriddedSection
          audit={imdGriddedAudit}
          regionalAnnual={imdGriddedRegionalAnnual}
          cells={imdGriddedCells}
          trends={imdGriddedTrends}
          solarNaksatras={imdGriddedSolarNaksatras}
          astroTests={imdGriddedAstroTests}
          mode="full"
          lang={lang}
        />
      ) : activeTab === 'jyotisa' ? (
        <JyotisaReportSection
          ruleReport={jyotisaRuleReport}
          sensitivity={jyotisaSensitivity}
          precession={jyotisaPrecession}
          multicatHss={jyotisaMulticatHss}
          extendedReport={jyotisaExtendedReport}
          extendedSensitivity={jyotisaExtendedSensitivity}
          iitmExtendedCount={iitmExtendedCount}
          iitmStationCount={iitmStationCount}
          indoreStationAudit={indoreStationAudit}
          indoreAnnualSummary={indoreAnnualSummary}
          indoreDailyAstroTests={indoreDailyAstroTests}
          indoreSolarNaksatras={indoreSolarNaksatras}
          paleoFileAudit={paleoFileAudit}
          paleoSahiyaSeries={paleoSahiyaSeries}
          paleoMawmluhSeries={paleoMawmluhSeries}
          paleoCalibration={paleoCalibration}
          paleoFormulaGEpochs={paleoFormulaGEpochs}
          paleoPreinstAstroTests={paleoPreinstAstroTests}
          imdKeralaOnset={imdKeralaOnset}
          imdLrfAnnual={imdLrfAnnual}
          imdLrfBenchmark={imdLrfBenchmark}
          imdOnsetVerification={imdOnsetVerification}
          imdResidualCorrection={imdResidualCorrection}
          totalCatalogRules={totalCatalogRules}
          region={region}
        />
      ) : (
        <>
          {/* Automated Future TK Update Re-Analyzer */}
          <div className="mb-6 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[var(--ink-primary)]">
              Reproducible TK Update Pipeline (Live Re-Analysis)
            </div>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 leading-relaxed">
              Upload any new or updated Traditional Knowledge indicator CSV (
              <code className="font-mono">year</code> + numeric/binary columns)
              to automatically run Part A classification &amp; Part B Pearson,
              Spearman, Chi-Square/Cramér’s V, and Lagged (−2..+2 yr) analyses
              and update all tables below. For repository-level updates, run{' '}
              <code className="font-mono text-[var(--accent-teal)]">
                npm run analyze:tk
              </code>
              .
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleUploadTkCsv}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload TK Update CSV</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTkTemplate}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
              <span>CSV Template</span>
            </button>
            {customTk && (
              <button
                type="button"
                onClick={() => {
                  setCustomTk(null);
                  setUploadFilename('');
                  setSelectedLagIndicator('mesa_weekday_benefic');
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
        {uploadError && (
          <p className="mt-2 text-xs text-[var(--accent-red)] font-mono">
            {uploadError}
          </p>
        )}
        {customTk && (
          <div className="mt-2.5 pt-2.5 border-t border-[var(--border-subtle)] text-xs font-mono text-[var(--accent-teal)]">
            Analyzed {customTk.indicatorNames.length} updated TK indicator(s)
            from {uploadFilename} across {customTk.matchedYears} matched years —
            merged live into Part A &amp; Part B tables and charts below.
          </div>
        )}
      </div>

      {/* Top 4 Executive Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 mb-6">
        <KpiCard
          label="Top Balanced Accuracy"
          value={
            bestModelBalAcc
              ? `${(bestModelBalAcc.balanced_accuracy * 100).toFixed(1)}%`
              : '—'
          }
          footnote={`${bestModelBalAcc?.model ?? '—'} · ${evalWindow}`}
          tone="teal"
        />
        <KpiCard
          label="Top Macro F1-Score"
          value={bestModelBalAcc ? bestModelBalAcc.macro_f1.toFixed(3) : '—'}
          footnote={
            bestModelBalAcc
              ? `Overall Acc: ${(bestModelBalAcc.accuracy * 100).toFixed(1)}% (imbalanced)`
              : '—'
          }
          tone="blue"
        />
        <KpiCard
          label={`Strongest |Spearman ρ| (${targetVar})`}
          value={
            strongestAssoc
              ? `${strongestAssoc.spearman_rho >= 0 ? '+' : ''}${strongestAssoc.spearman_rho.toFixed(3)}`
              : '—'
          }
          footnote={
            strongestAssoc
              ? `${strongestAssoc.rule_id} · p=${strongestAssoc.spearman_p.toFixed(4)} (q=${strongestAssoc.spearman_q.toFixed(3)})`
              : '—'
          }
          tone={
            strongestAssoc && strongestAssoc.spearman_q < 0.05
              ? 'teal'
              : 'amber'
          }
        />
        <KpiCard
          label={`BH-FDR Sig. (${targetVar}, q<0.05)`}
          value={`${fdrSigPearson} / ${fdrSigSpearman} / ${fdrSigChi2}`}
          footnote="Pearson / Spearman / Chi-Square (of 16)"
          tone="amber"
        />
      </div>

      {/* ===================================================================== */}
      {/* PART A — PREDICTION PERFORMANCE & CONFUSION MATRICES                  */}
      {/* ===================================================================== */}
      <section className="mb-9 space-y-5">
        <SectionHeading
          title={t(lang, 'part_a_title')}
          subtitle={`3-class monsoon classification (Below normal < −10%, Near normal ±10%, Above normal > +10%) · ${regionName(lang, region)}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
                {(
                  [
                    'Expanding CV (1966–2016)',
                    'Holdout (1996–2016)',
                  ] as const
                ).map((win) => (
                  <button
                    key={win}
                    type="button"
                    onClick={() => setEvalWindow(win)}
                    className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                      evalWindow === win
                        ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {win}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleDownloadModelClassCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>Part A CSV</span>
              </button>
            </div>
          }
        />

        {filteredImdBenchmarks.length > 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <div className="text-sm font-semibold text-[var(--ink-primary)]">
                  Official IMD Operational All-India JJAS LRF Benchmark (1988–2026 · n = 39)
                </div>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  Direct verification across IMD’s three quantitative eras plus the exact 1996–2016 Holdout Overlap — click any era row to inspect its 3×3 confusion matrix.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setImdScheme('IMD4')}
                    className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                      imdScheme === 'IMD4'
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    IMD Official (±4%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setImdScheme('PM10')}
                    className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                      imdScheme === 'PM10'
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    App Standard (±10%)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadImdBenchCsv}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                  <span>IMD LRF CSV</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    <th className="py-2 px-3 font-medium">IMD Era / Window</th>
                    <th className="py-2 px-3 font-medium text-right">n</th>
                    <th className="py-2 px-3 font-medium text-right">MAE (% LPA)</th>
                    <th className="py-2 px-3 font-medium text-right">RMSE</th>
                    <th className="py-2 px-3 font-medium text-right">MSESS</th>
                    <th className="py-2 px-3 font-medium text-right">Pearson r</th>
                    <th className="py-2 px-3 font-medium text-right">Within ±4%</th>
                    <th className="py-2 px-3 font-medium text-right">Acc / Bal.Acc</th>
                    <th className="py-2 px-3 font-medium text-right">Gen. HSS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                  {filteredImdBenchmarks.map((row) => {
                    const isSel = activeImdBench?.subset_id === row.subset_id;
                    const isMme = row.subset_id === 'ERA_2021_2026';
                    return (
                      <tr
                        key={row.subset_id}
                        onClick={() => setSelectedImdSubset(row.subset_id)}
                        className={`cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-[var(--bg-surface-active)]'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <td className="py-2 px-3 font-sans whitespace-nowrap">
                          <div className="font-semibold text-[var(--ink-primary)]">
                            {row.model_label}
                          </div>
                          <div className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                            {row.span}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                          {row.n_years}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            isMme
                              ? 'text-[var(--accent-teal)]'
                              : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          {row.mae_pct_lpa.toFixed(2)}%
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                          {row.rmse_pct_lpa.toFixed(2)}%
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            row.msess_vs_lpa100 > 0
                              ? 'text-[var(--accent-teal)]'
                              : 'text-[var(--accent-amber)]'
                          }`}
                        >
                          {row.msess_vs_lpa100 >= 0 ? '+' : ''}
                          {row.msess_vs_lpa100.toFixed(3)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                          {row.pearson_r >= 0 ? '+' : ''}
                          {row.pearson_r.toFixed(3)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            row.within_4pct_rate >= 80
                              ? 'text-[var(--accent-teal)]'
                              : 'text-[var(--ink-secondary)]'
                          }`}
                        >
                          {row.within_4pct_rate.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-body)]">
                          {(row.accuracy * 100).toFixed(1)}% /{' '}
                          <span className="font-semibold text-[var(--accent-teal)]">
                            {(row.balanced_accuracy * 100).toFixed(1)}%
                          </span>
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            row.generalised_hss > 0.2
                              ? 'text-[var(--accent-teal)]'
                              : 'text-[var(--ink-secondary)]'
                          }`}
                        >
                          {row.generalised_hss >= 0 ? '+' : ''}
                          {row.generalised_hss.toFixed(3)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {activeImdBench && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                <div className="lg:col-span-6 overflow-x-auto">
                  <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)] mb-1.5">
                    3×3 Confusion Matrix · {activeImdBench.model_label} ({activeImdBench.span})
                  </div>
                  <table className="w-full text-center border-collapse text-xs font-mono tabular-nums border border-[var(--border-subtle)]">
                    <thead>
                      <tr className="bg-[var(--bg-surface-alt)] text-[10.5px] text-[var(--ink-muted)]">
                        <th className="py-1.5 px-2 text-left border-b border-r border-[var(--border-subtle)]">
                          Actual \ Pred
                        </th>
                        <th className="py-1.5 px-2 border-b border-[var(--border-subtle)]">
                          Below
                        </th>
                        <th className="py-1.5 px-2 border-b border-[var(--border-subtle)]">
                          Normal
                        </th>
                        <th className="py-1.5 px-2 border-b border-[var(--border-subtle)]">
                          Above
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="py-1.5 px-2 text-left font-medium bg-[var(--bg-surface-alt)] border-r border-b border-[var(--border-subtle)]">
                          Below
                        </td>
                        <td className="py-1.5 px-2 font-semibold bg-[#DBEAFE]/60 text-[#005A96] border-b border-[var(--border-subtle)]">
                          {activeImdBench.cm_b_b}
                        </td>
                        <td className="py-1.5 px-2 text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
                          {activeImdBench.cm_b_n}
                        </td>
                        <td className="py-1.5 px-2 text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
                          {activeImdBench.cm_b_a}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2 text-left font-medium bg-[var(--bg-surface-alt)] border-r border-b border-[var(--border-subtle)]">
                          Normal
                        </td>
                        <td className="py-1.5 px-2 text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
                          {activeImdBench.cm_n_b}
                        </td>
                        <td className="py-1.5 px-2 font-semibold bg-[#DBEAFE]/60 text-[#005A96] border-b border-[var(--border-subtle)]">
                          {activeImdBench.cm_n_n}
                        </td>
                        <td className="py-1.5 px-2 text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
                          {activeImdBench.cm_n_a}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2 text-left font-medium bg-[var(--bg-surface-alt)] border-r border-[var(--border-subtle)]">
                          Above
                        </td>
                        <td className="py-1.5 px-2 text-[var(--ink-secondary)]">
                          {activeImdBench.cm_a_b}
                        </td>
                        <td className="py-1.5 px-2 text-[var(--ink-secondary)]">
                          {activeImdBench.cm_a_n}
                        </td>
                        <td className="py-1.5 px-2 font-semibold bg-[#DBEAFE]/60 text-[#005A96]">
                          {activeImdBench.cm_a_a}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="lg:col-span-6 text-xs text-[var(--ink-body)] leading-relaxed space-y-1.5 bg-[var(--bg-inset)] border border-[var(--border-subtle)] rounded-md p-3">
                  <div className="font-semibold text-[var(--ink-primary)]">
                    Modern Dynamical Leap (1988–2002 → 2003–2020 → 2021–2026 MME)
                  </div>
                  {(() => {
                    const b88 = imdLrfBenchmark.find(
                      (b) => b.subset_id === 'ERA_1988_2002' && b.class_scheme.includes('±4%'),
                    );
                    const b03 = imdLrfBenchmark.find(
                      (b) => b.subset_id === 'ERA_2003_2020' && b.class_scheme.includes('±4%'),
                    );
                    const b21 = imdLrfBenchmark.find(
                      (b) => b.subset_id === 'ERA_2021_2026' && b.class_scheme.includes('±4%'),
                    );
                    const b21s1 = imdLrfBenchmark.find(
                      (b) => b.subset_id === 'ERA_2021_2026_STAGE1' && b.class_scheme.includes('±4%'),
                    );
                    const b96 = imdLrfBenchmark.find(
                      (b) => b.subset_id === 'HOLDOUT_1996_2016' && b.class_scheme.includes('±10%'),
                    );
                    return (
                      <p>
                        Early statistical IMD regressions (1988–2002 MAE{' '}
                        <span className="font-mono font-semibold">
                          {b88 ? `${b88.mae_pct_lpa.toFixed(2)}%` : '7.20%'}
                        </span>
                        ; 2003–2020 SEFS MAE{' '}
                        <span className="font-mono font-semibold">
                          {b03 ? `${b03.mae_pct_lpa.toFixed(2)}%` : '6.61%'}
                        </span>
                        ) struggled with extreme unforecasted droughts (2002 +20%, 2009 +15%).
                        Following the 2021 shift to the coupled dynamical{' '}
                        <strong>Multi-Model Ensemble (MME)</strong>, Stage 2 May/June error dropped
                        to{' '}
                        <span className="font-mono font-semibold text-[var(--accent-teal)]">
                          {b21 ? `${b21.mae_pct_lpa.toFixed(2)}% LPA MAE` : '2.90% LPA MAE'}
                        </span>{' '}
                        (
                        <span className="font-mono">
                          r = +{b21 ? b21.pearson_r.toFixed(3) : '0.973'}
                        </span>
                        ,{' '}
                        <span className="font-mono">
                          MSESS = +{b21 ? b21.msess_vs_lpa100.toFixed(3) : '0.799'}
                        </span>
                        ,{' '}
                        <span className="font-mono">
                          {b21 ? `${(b21.within_4pct_rate * 100).toFixed(1)}%` : '83.3%'}
                        </span>{' '}
                        within ±4%; Stage 1 Apr MAE{' '}
                        <span className="font-mono">
                          {b21s1 ? `${b21s1.mae_pct_lpa.toFixed(2)}%` : '4.00%'}
                        </span>
                        ). Even in the hardest 1996–2016 overlap window, IMD’s ±10% Generalised HSS
                        (
                        <span className="font-mono">
                          +{b96 ? b96.generalised_hss.toFixed(3) : '0.276'}
                        </span>
                        ) and Balanced Accuracy (
                        <span className="font-mono">
                          {b96 ? `${(b96.balanced_accuracy * 100).toFixed(1)}%` : '60.0%'}
                        </span>
                        ) substantially outpace all classical astronomical models below.
                      </p>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {/* A.1 Full Model Classification Table */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Model</th>
                  <th className="py-2.5 px-3 font-medium text-right">n</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Accuracy
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Balanced Acc
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Macro Prec
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Macro Rec
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Macro F1
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    F1 (Below / Near / Above)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {regionModelRows.map((row) => {
                  const isSelected = activeCmRow?.model === row.model;
                  return (
                    <tr
                      key={row.model}
                      onClick={() => setCmModel(row.model)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--bg-surface-active)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                        {row.model}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                        {row.n_samples}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {(row.accuracy * 100).toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--accent-teal)]">
                        {(row.balanced_accuracy * 100).toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {row.macro_precision.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {row.macro_recall.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[var(--ink-primary)]">
                        {row.macro_f1.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                        {row.f1_below.toFixed(2)} / {row.f1_near.toFixed(2)} /{' '}
                        {row.f1_above.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* A.2 Interactive 3×3 Confusion Matrix + Per-Class Breakdown */}
        {activeCmRow && cmMatrix && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <div className="text-sm font-semibold text-[var(--ink-primary)]">
                    3×3 Confusion Matrix · {activeCmRow.model}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--ink-muted)]">
                    Rows = Actual Observed Category · Columns = Predicted
                    Category ({evalWindow}, n = {activeCmRow.n_samples})
                  </div>
                </div>
                <select
                  aria-label="Select model confusion matrix"
                  value={activeCmRow.model}
                  onChange={(e) => setCmModel(e.target.value)}
                  className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
                >
                  {regionModelRows.map((r) => (
                    <option key={r.model} value={r.model}>
                      {r.model}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-center border-collapse text-xs font-mono">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] text-[10.5px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                      <th className="py-2 px-2.5 text-left font-medium">
                        Actual \ Pred
                      </th>
                      {classLabels.map((lbl) => (
                        <th key={lbl} className="py-2 px-2.5 font-medium">
                          {lbl}
                        </th>
                      ))}
                      <th className="py-2 px-2.5 font-medium text-right">
                        Support
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {cmMatrix.map((rowVals, rIdx) => {
                      const support = rowVals[0] + rowVals[1] + rowVals[2];
                      return (
                        <tr key={classLabels[rIdx]}>
                          <td className="py-2.5 px-2.5 text-left font-sans font-medium text-[var(--ink-primary)] whitespace-nowrap">
                            {classLabels[rIdx]}
                          </td>
                          {rowVals.map((val, cIdx) => {
                            const isDiag = rIdx === cIdx;
                            return (
                              <td
                                key={cIdx}
                                className={`py-2.5 px-2.5 tabular-nums border border-[var(--border-subtle)] ${
                                  isDiag
                                    ? 'bg-[#DBEAFE] text-[#005A96] font-bold'
                                    : val > 0
                                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                      : 'bg-[var(--bg-inset)] text-[var(--ink-subtle)]'
                                }`}
                              >
                                {val}
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-2.5 text-right tabular-nums text-[var(--ink-secondary)]">
                            {support}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="xl:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-[var(--ink-primary)] mb-2">
                  Per-Class Precision, Recall & F1 · {activeCmRow.model}
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                      <th className="py-2 px-2 font-medium">Category</th>
                      <th className="py-2 px-2 font-medium text-right">Prec</th>
                      <th className="py-2 px-2 font-medium text-right">Rec</th>
                      <th className="py-2 px-2 font-medium text-right">F1</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                    <tr>
                      <td className="py-2 px-2 font-sans text-[var(--accent-red)] font-medium">
                        Below normal (&lt; −10%)
                      </td>
                      <td className="py-2 px-2 text-right">
                        {activeCmRow.prec_below.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {activeCmRow.rec_below.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {activeCmRow.f1_below.toFixed(3)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-sans text-[var(--accent-teal)] font-medium">
                        Near normal (±10%)
                      </td>
                      <td className="py-2 px-2 text-right">
                        {activeCmRow.prec_near.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {activeCmRow.rec_near.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {activeCmRow.f1_near.toFixed(3)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-sans text-[var(--accent-blue)] font-medium">
                        Above normal (&gt; +10%)
                      </td>
                      <td className="py-2 px-2 text-right">
                        {activeCmRow.prec_above.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {activeCmRow.rec_above.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {activeCmRow.f1_above.toFixed(3)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className="text-xs text-[var(--ink-muted)] leading-relaxed border-t border-[var(--border-subtle)] pt-2.5">
                Because <strong>Near normal</strong> is the majority class (~60%
                of All-India seasons), predicting near-normal yields ~61%
                overall accuracy yet only <strong>33.3% Balanced Accuracy</strong>{' '}
                (zero recall on drought & excess extremes).
              </p>
            </div>
          </div>
        )}

        {/* A.3 Individual Traditional Rule Directional Classifiers (16 Pre-31-May Rules) */}
        <div className="pt-2">
          <SectionHeading
            title="Individual Classical Astronomical Rules as Binary Classifiers (1871–2016)"
            subtitle={`Each rule's claimed Wet (+) or Dry (−) trigger tested as a binary classifier against observed positive/negative JJAS rainfall anomaly · ${regionName(lang, region)} (n = 146 yrs)`}
            action={
              <button
                type="button"
                onClick={handleDownloadRuleClassCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>Rule Classifiers CSV</span>
              </button>
            }
          />

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    <th className="py-2.5 px-3 font-medium">Rule / Indicator</th>
                    <th className="py-2.5 px-3 font-medium">Claim</th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      TP / FP / FN / TN
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Accuracy
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Precision
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Recall
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      F1-Score
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Balanced Acc
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {regionRuleRows.map((row) => (
                    <tr
                      key={row.rule_id}
                      className="hover:bg-[var(--bg-surface-hover)]"
                    >
                      <td className="py-2 px-3">
                        <div className="font-mono font-semibold text-[var(--ink-primary)]">
                          {row.rule_id}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)]">
                          {row.indicator} ({row.source})
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        <span
                          className={
                            row.claimed_direction.includes('Wet')
                              ? 'text-[var(--accent-blue)]'
                              : 'text-[var(--accent-red)]'
                          }
                        >
                          {row.claimed_direction}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                        {row.tp} / {row.fp} / {row.fn} / {row.tn}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {(row.accuracy * 100).toFixed(1)}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {row.precision.toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {row.recall.toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {row.f1_score.toFixed(3)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                          row.balanced_accuracy >= 0.55
                            ? 'text-[var(--accent-teal)]'
                            : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {(row.balanced_accuracy * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* PART B — STATISTICAL ASSOCIATION ANALYSIS                             */}
      {/* ===================================================================== */}
      <section className="pt-6 border-t border-[var(--border-subtle)] space-y-6">
        <SectionHeading
          title={t(lang, 'part_b_title')}
          subtitle={`16 pre-31-May classical astronomical indicators vs. observed ${targetVar} rainfall across 146 years (1871–2016) · ${regionName(lang, region)}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs font-mono">
                {(
                  [
                    ['JJAS', 'Monsoon (JJAS)'],
                    ['MAM', 'Pre-Monsoon (MAM)'],
                    ['ANN', 'Annual (ANN)'],
                  ] as const
                ).map(([code, lbl]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setTargetVar(code)}
                    className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                      targetVar === code
                        ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleDownloadAssocCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>Part B CSV</span>
              </button>
            </div>
          }
        />

        {/* B.1 Full Pearson / Spearman / Chi-Square / Cramér's V Table */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">
                    Traditional Indicator
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Pearson r (p / q)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Spearman ρ (p / q)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Chi-Square χ² (df, p)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Cramér’s V
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {regionAssocRows.map((row) => (
                  <tr
                    key={row.indicator_key}
                    onClick={() => setSelectedLagIndicator(row.indicator_key)}
                    className={`cursor-pointer transition-colors ${
                      selectedLagIndicator === row.indicator_key
                        ? 'bg-[var(--bg-surface-active)]'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <td className="py-2 px-3">
                      <div className="font-mono font-semibold text-[var(--ink-primary)]">
                        {row.rule_id}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)]">
                        {row.indicator_label} · {row.source}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={
                          row.pearson_p < 0.05
                            ? 'text-[var(--accent-teal)] font-semibold'
                            : 'text-[var(--ink-primary)]'
                        }
                      >
                        {row.pearson_r >= 0 ? '+' : ''}
                        {row.pearson_r.toFixed(3)}
                      </span>{' '}
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        ({row.pearson_p.toFixed(3)} / {row.pearson_q.toFixed(2)})
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={
                          row.spearman_q < 0.05
                            ? 'text-[var(--accent-teal)] font-bold'
                            : row.spearman_p < 0.05
                              ? 'text-[var(--accent-blue)] font-semibold'
                              : 'text-[var(--ink-primary)]'
                        }
                      >
                        {row.spearman_rho >= 0 ? '+' : ''}
                        {row.spearman_rho.toFixed(3)}
                      </span>{' '}
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        ({row.spearman_p.toFixed(3)} /{' '}
                        {row.spearman_q.toFixed(2)})
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-body)]">
                      {row.chi2_stat.toFixed(2)}{' '}
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        (df={row.chi2_df}, p={row.chi2_p.toFixed(3)})
                      </span>
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums font-medium ${
                        row.cramers_v >= 0.18
                          ? 'text-[var(--accent-blue)] font-semibold'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {row.cramers_v.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* B.2 Visual Comparison Chart + Lagged Cross-Correlation Explorer */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-6">
            <SectionHeading
              title={`Linear (Pearson r) vs. Monotonic (Spearman ρ) · ${targetVar}`}
              subtitle="Sorted by |Spearman ρ| across all 16 pre-31-May indicators"
            />
            <AssociationEffectChart rows={regionAssocRows} />
          </div>

          <div className="xl:col-span-6 space-y-4">
            <SectionHeading
              title="Lagged Cross-Correlation (Lags −2 to +2 Years vs. JJAS)"
              subtitle="Tests whether an indicator at year t correlates with delayed or preceding monsoon rainfall (t + k)"
              action={
                <button
                  type="button"
                  onClick={handleDownloadLaggedCsv}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                  <span>Lags CSV</span>
                </button>
              }
            />

            <div>
              <select
                aria-label="Select indicator for lagged correlation"
                value={selectedLagIndicator}
                onChange={(e) => setSelectedLagIndicator(e.target.value)}
                className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
              >
                {indicatorOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.ruleId} — {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <LaggedCorrelationChart points={selectedLagRows} />

            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-xs font-mono">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    <th className="py-2 px-3 font-medium">Lag (k)</th>
                    <th className="py-2 px-3 font-medium text-right">n</th>
                    <th className="py-2 px-3 font-medium text-right">
                      Pearson r (p)
                    </th>
                    <th className="py-2 px-3 font-medium text-right">
                      Spearman ρ (p)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                  {selectedLagRows.map((row) => (
                    <tr
                      key={row.lag_years}
                      className={
                        row.lag_years === 0
                          ? 'bg-[var(--bg-surface-active)]'
                          : ''
                      }
                    >
                      <td className="py-1.5 px-3 text-[var(--ink-primary)] font-semibold">
                        {row.lag_years === 0
                          ? '0 (Same yr)'
                          : row.lag_years > 0
                            ? `+${row.lag_years} yr`
                            : `${row.lag_years} yr`}
                      </td>
                      <td className="py-1.5 px-3 text-right text-[var(--ink-muted)]">
                        {row.n_pairs}
                      </td>
                      <td className="py-1.5 px-3 text-right text-[var(--ink-body)]">
                        {row.pearson_r >= 0 ? '+' : ''}
                        {row.pearson_r.toFixed(3)}{' '}
                        <span className="text-[var(--ink-muted)]">
                          ({row.pearson_p.toFixed(3)})
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-right text-[var(--ink-body)]">
                        {row.spearman_rho >= 0 ? '+' : ''}
                        {row.spearman_rho.toFixed(3)}{' '}
                        <span className="text-[var(--ink-muted)]">
                          ({row.spearman_p.toFixed(3)})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <NoticeBox variant="info">
          <span className="font-semibold text-[var(--ink-primary)]">
            Statistical synthesis (Parts A & B):
          </span>{' '}
          Across 146 All-India monsoon seasons (1871–2016), 15 of 16 pre-31-May
          astronomical indicators show near-zero linear, monotonic, and
          categorical associations (|r| ≤ 0.11, Cramér’s V ≤ 0.16). Only Meṣa
          Saṅkrānti weekday score reaches BH-FDR significance on Spearman rank
          correlation (ρ = +0.264, p = 0.0013, q = 0.021; Pearson q = 0.070,
          Chi-square p = 0.082), yet out-of-sample classification (Part A) shows
          that including all 16 indicators does not lift Balanced Accuracy or
          Macro F1 above historical Climatology.
        </NoticeBox>
      </section>
        </>
      )}

      <Footnote lang={lang} extra={t(lang, 'classification_notice')} />
    </div>
  );
}
