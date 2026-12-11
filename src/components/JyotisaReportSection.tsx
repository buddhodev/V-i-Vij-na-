import React, { useMemo, useRef, useState } from 'react';
import { Code2, Download, FileText, RotateCcw, Upload } from 'lucide-react';
import {
  PaleoProxyChart,
  PrecessionDriftChart,
  SkillVsWindowChart,
} from './Charts';
import { KpiCard, NoticeBox, SectionHeading } from './UiPrimitives';
import type {
  ImdKeralaOnsetRow,
  ImdLrfAnnualRow,
  ImdLrfBenchmarkRow,
  ImdOnsetVerificationRow,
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
  PaleoCalibrationRow,
  PaleoFileAuditRow,
  PaleoFormulaGEpochRow,
  PaleoPreinstAstroRow,
  PaleoSeriesPointRow,
} from '../data/loaders';
import {
  analyzePaleoclimateProxyCsv,
  buildJyotisaMarkdownReport,
  buildReproduciblePythonCode,
  type PaleoAnalysisOutput,
} from '../data/paleoAndPythonExport';
import { downloadTextFile, toCsvString } from '../data/reports';
import type { RegionName } from '../data/translations';

const EXT_REGION_META: Array<{ code: string; short: string; label: string }> = [
  { code: 'AI', short: 'Whole India (AI)', label: 'Whole India (AI, 1813–2006 · 194 yrs)' },
  { code: 'SPI', short: 'South Peninsular (SPI)', label: 'South Peninsular India (SPI, 1813–2006 · 194 yrs)' },
  { code: 'WPI', short: 'West Peninsular (WPI)', label: 'West Peninsular India (WPI, 1817–2006 · 190 yrs)' },
  { code: 'NWI', short: 'North West (NWI)', label: 'North West India (NWI, 1826–2006 · 169 yrs)' },
  { code: 'NEI', short: 'North East (NEI)', label: 'North East India (NEI, 1829–2006 · 178 yrs)' },
  { code: 'NCI', short: 'North Central (NCI)', label: 'North Central India (NCI, 1831–2006 · 167 yrs)' },
  { code: 'NMI', short: 'North Mountainous (NMI)', label: 'North Mountainous India (NMI, 1844–2006 · 163 yrs)' },
  { code: 'EPI', short: 'East Peninsular (EPI)', label: 'East Peninsular India (EPI, 1848–2006 · 159 yrs)' },
];

export function JyotisaReportSection({
  ruleReport,
  sensitivity,
  precession,
  multicatHss,
  extendedReport,
  extendedSensitivity,
  iitmExtendedCount,
  iitmStationCount,
  indoreStationAudit = [],
  indoreAnnualSummary = [],
  indoreDailyAstroTests = [],
  indoreSolarNaksatras = [],
  paleoFileAudit = [],
  paleoSahiyaSeries = [],
  paleoMawmluhSeries = [],
  paleoCalibration = [],
  paleoFormulaGEpochs = [],
  paleoPreinstAstroTests = [],
  imdKeralaOnset = [],
  imdLrfAnnual = [],
  imdLrfBenchmark = [],
  imdOnsetVerification = [],
  imdResidualCorrection = [],
  totalCatalogRules,
  region,
}: {
  ruleReport: JyotisaRuleReportRow[];
  sensitivity: JyotisaSensitivityRow[];
  precession: JyotisaPrecessionRow[];
  multicatHss: JyotisaMulticatHssRow[];
  extendedReport: JyotisaExtendedRuleReportRow[];
  extendedSensitivity: JyotisaExtendedSensitivityRow[];
  iitmExtendedCount: number;
  iitmStationCount: number;
  indoreStationAudit?: IndoreStationAuditRow[];
  indoreAnnualSummary?: IndoreAnnualSummaryRow[];
  indoreDailyAstroTests?: IndoreDailyAstroTestRow[];
  indoreSolarNaksatras?: IndoreSolarNaksatraRow[];
  paleoFileAudit?: PaleoFileAuditRow[];
  paleoSahiyaSeries?: PaleoSeriesPointRow[];
  paleoMawmluhSeries?: PaleoSeriesPointRow[];
  paleoCalibration?: PaleoCalibrationRow[];
  paleoFormulaGEpochs?: PaleoFormulaGEpochRow[];
  paleoPreinstAstroTests?: PaleoPreinstAstroRow[];
  imdKeralaOnset?: ImdKeralaOnsetRow[];
  imdLrfAnnual?: ImdLrfAnnualRow[];
  imdLrfBenchmark?: ImdLrfBenchmarkRow[];
  imdOnsetVerification?: ImdOnsetVerificationRow[];
  imdResidualCorrection?: ImdResidualCorrectionRow[];
  totalCatalogRules: number;
  region: RegionName;
}) {
  const paleoInputRef = useRef<HTMLInputElement | null>(null);
  const [paleoData, setPaleoData] = useState<PaleoAnalysisOutput | null>(null);
  const [paleoError, setPaleoError] = useState<string | null>(null);
  const [paleoCaveView, setPaleoCaveView] = useState<
    'sahiya_recent' | 'sahiya_full' | 'mawmluh'
  >('sahiya_recent');
  const [paleoEpochCave, setPaleoEpochCave] = useState<
    'ALL' | 'Sahiya Cave' | 'Mawmluh Cave'
  >('ALL');
  const [residTargetTab, setResidTargetTab] = useState<
    'IMD_RAINFALL_RESIDUAL' | 'IMD_ONSET_RESIDUAL'
  >('IMD_RAINFALL_RESIDUAL');

  // Target empirical dataset selector: default to newly uploaded 1813–2006 Whole India (AI) if available
  const [empiricalTarget, setEmpiricalTarget] = useState<string>(
    extendedReport.length > 0 ? 'EXT:AI' : 'HOMO:AI',
  );

  const [metricView, setMetricView] = useState<
    'binary' | 'prob_cont' | 'uncertainty'
  >('binary');
  const [selectedRuleId, setSelectedRuleId] = useState<string>(
    ruleReport[0]?.rule_id ?? 'KP-01 / BS-21',
  );
  const [sensMode, setSensMode] = useState<'ho_hss' | 'cal_hss'>('ho_hss');

  const isExtended = empiricalTarget.startsWith('EXT:');
  const activeExtCode = isExtended ? empiricalTarget.slice(4) : '';

  const activeRuleReport: Array<
    JyotisaRuleReportRow & {
      fdr_m_global?: number;
      bh_fdr_q_global?: number;
      span_label?: string;
      cal_mean_mm?: number;
    }
  > = useMemo(() => {
    if (!isExtended) return ruleReport;
    return extendedReport.filter((r) => r.region_code === activeExtCode);
  }, [isExtended, activeExtCode, ruleReport, extendedReport]);

  const activeSensitivity: JyotisaSensitivityRow[] = useMemo(() => {
    if (!isExtended) return sensitivity;
    return extendedSensitivity.filter((s) => s.region_code === activeExtCode);
  }, [isExtended, activeExtCode, sensitivity, extendedSensitivity]);

  const activeTargetInfo = useMemo(() => {
    if (!isExtended) {
      return {
        label: 'IITM Homogeneous All India (1871–2016 · N = 146 yrs)',
        calLabel: '1871–1960 (n = 90)',
        hoLabel: '1961–2016 (n = 56)',
        hoN: 56,
      };
    }
    const meta = EXT_REGION_META.find((m) => m.code === activeExtCode);
    const first = activeRuleReport[0];
    return {
      label: `IITM Extended ${meta?.label ?? activeExtCode}`,
      calLabel: `${first?.span_label?.split('–')[0] ?? '1813'}–1940 (up to 100-yr window)`,
      hoLabel: `1941–2006 (n = ${first?.ho_n ?? 66})`,
      hoN: first?.ho_n ?? 66,
    };
  }, [isExtended, activeExtCode, activeRuleReport]);

  const extRegionSummaries = useMemo(() => {
    return EXT_REGION_META.map((meta) => {
      const sub = extendedReport.filter((r) => r.region_code === meta.code);
      if (sub.length === 0) return null;
      const supported = sub.filter((r) => r.verdict === 'supported').length;
      const weak = sub.filter((r) => r.verdict === 'weak').length;
      const notSupp = sub.filter((r) => r.verdict === 'not supported').length;
      const meanGap =
        sub.reduce((s, r) => s + r.skill_gap_hss, 0) / sub.length;
      const maxHoHss = Math.max(...sub.map((r) => r.ho_hss));
      const minQGlob = Math.min(...sub.map((r) => r.bh_fdr_q_global));
      return {
        ...meta,
        span: sub[0].span_label,
        calMeanMm: sub[0].cal_mean_mm,
        hoN: sub[0].ho_n,
        r1: sub[0].lag1_r1,
        nEff: sub[0].n_eff,
        supported,
        weak,
        notSupp,
        meanGap,
        maxHoHss,
        minQGlob,
      };
    }).filter((x): x is NonNullable<typeof x> => x !== null);
  }, [extendedReport]);

  const extGlobalTotals = useMemo(() => {
    const totalTests = extendedReport.length;
    const supported = extendedReport.filter((r) => r.verdict === 'supported').length;
    const weak = extendedReport.filter((r) => r.verdict === 'weak').length;
    const notSupp = extendedReport.filter((r) => r.verdict === 'not supported').length;
    return { totalTests, supported, weak, notSupp };
  }, [extendedReport]);

  const summary = useMemo(() => {
    const supported = activeRuleReport.filter((r) => r.verdict === 'supported').length;
    const weak = activeRuleReport.filter((r) => r.verdict === 'weak').length;
    const notSupported = activeRuleReport.filter(
      (r) => r.verdict === 'not supported',
    ).length;
    const untestable = activeRuleReport.filter(
      (r) => r.verdict === 'untestable',
    ).length;
    const avgCalHss =
      activeRuleReport.length > 0
        ? activeRuleReport.reduce((s, r) => s + r.cal_hss, 0) / activeRuleReport.length
        : 0;
    const avgHoHss =
      activeRuleReport.length > 0
        ? activeRuleReport.reduce((s, r) => s + r.ho_hss, 0) / activeRuleReport.length
        : 0;
    return {
      supported,
      weak,
      notSupported,
      untestable,
      avgCalHss,
      avgHoHss,
      avgGap: avgCalHss - avgHoHss,
      mTotal: activeRuleReport[0]?.fdr_m_total ?? 320,
      mGlobal: activeRuleReport[0]?.fdr_m_global ?? 2560,
      blockL: activeRuleReport[0]?.block_L ?? 4,
      lag1R1: activeRuleReport[0]?.lag1_r1 ?? 0,
      nEff: activeRuleReport[0]?.n_eff ?? 56,
    };
  }, [activeRuleReport]);

  const ruleSensRows = useMemo(
    () => activeSensitivity.filter((s) => s.rule_id === selectedRuleId),
    [activeSensitivity, selectedRuleId],
  );

  const epochSensRows = useMemo(
    () =>
      ruleSensRows.filter(
        (s) => s.ayanamsa === 'Lahiri' && s.window_yrs === 100,
      ),
    [ruleSensRows],
  );

  const regionMulticat = useMemo(
    () => multicatHss.filter((m) => m.region === region),
    [multicatHss, region],
  );

  const handleUploadPaleo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPaleoError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = analyzePaleoclimateProxyCsv(text, file.name, ruleReport);
      if (res.error || !res.data) {
        setPaleoError(res.error ?? 'Could not parse Paleoclimate CSV.');
        setPaleoData(null);
      } else {
        setPaleoData(res.data);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadPaleoTemplate = () => {
    const csv = toCsvString(
      ['year_ce', 'proxy_value', 'age_error_yrs'],
      [
        { year_ce: 450, proxy_value: -5.2, age_error_yrs: 20 },
        { year_ce: 500, proxy_value: -5.4, age_error_yrs: 20 },
        { year_ce: 550, proxy_value: -5.1, age_error_yrs: 20 },
        { year_ce: 600, proxy_value: -4.9, age_error_yrs: 20 },
      ],
    );
    downloadTextFile(
      csv,
      'paleoclimate_proxy_template.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadMarkdown = () => {
    const md = buildJyotisaMarkdownReport(
      ruleReport,
      precession,
      multicatHss,
      totalCatalogRules,
      paleoData,
      extendedReport,
      iitmStationCount,
      indoreStationAudit,
      indoreDailyAstroTests,
      paleoFileAudit,
      paleoCalibration,
      paleoFormulaGEpochs,
      paleoPreinstAstroTests,
      imdLrfBenchmark,
      imdOnsetVerification,
      imdResidualCorrection,
    );
    downloadTextFile(
      md,
      'jyotisa_falsification_research_report.md',
      'text/markdown;charset=utf-8',
      true,
    );
  };

  const handleDownloadPython = () => {
    const py = buildReproduciblePythonCode();
    downloadTextFile(
      py,
      'jyotisa_falsification_pipeline.py',
      'text/x-python;charset=utf-8',
      true,
    );
  };

  const handleDownloadRuleCsv = () => {
    if (activeRuleReport.length === 0) return;
    const headers = Object.keys(activeRuleReport[0]);
    const csv = toCsvString(
      headers,
      activeRuleReport.map((r) => ({ ...r })),
    );
    const suffix = isExtended
      ? `iitm_1813_2006_${activeExtCode.toLowerCase()}`
      : 'iitm_1871_2016_all_india';
    downloadTextFile(
      csv,
      `jyotisa_falsification_${suffix}_metrics.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadIndoreDailyTestsCsv = () => {
    if (indoreDailyAstroTests.length === 0) return;
    const headers = Object.keys(indoreDailyAstroTests[0]);
    const csv = toCsvString(
      headers,
      indoreDailyAstroTests.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'imd_indore_daily_astro_verification_2020_2024.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadPaleoFormulaGCsv = () => {
    if (paleoFormulaGEpochs.length === 0) return;
    const headers = Object.keys(paleoFormulaGEpochs[0]);
    const csv = toCsvString(
      headers,
      paleoFormulaGEpochs.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'paleo_formula_g_classical_epochs.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadPaleoPreinstCsv = () => {
    if (paleoPreinstAstroTests.length === 0) return;
    const headers = Object.keys(paleoPreinstAstroTests[0]);
    const csv = toCsvString(
      headers,
      paleoPreinstAstroTests.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'paleo_preinstrumental_astro_tests.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadOnsetVerifCsv = () => {
    if (imdOnsetVerification.length === 0) return;
    const headers = Object.keys(imdOnsetVerification[0]);
    const csv = toCsvString(
      headers,
      imdOnsetVerification.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'imd_onset_verification_traditional_vs_modern.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadResidualCsv = () => {
    if (imdResidualCorrection.length === 0) return;
    const headers = Object.keys(imdResidualCorrection[0]);
    const csv = toCsvString(
      headers,
      imdResidualCorrection.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'imd_residual_correction_tests.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const hasBuiltInPaleo = paleoFileAudit.length > 0;
  const hasImdOnset = imdKeralaOnset.length > 0 || imdOnsetVerification.length > 0;
  const hasImdLrf = imdLrfAnnual.length > 0 || imdLrfBenchmark.length > 0;
  const activeResidualRows = useMemo(
    () =>
      imdResidualCorrection.filter((r) => r.target_id === residTargetTab),
    [imdResidualCorrection, residTargetTab],
  );
  const imdMmeBench = useMemo(
    () =>
      imdLrfBenchmark.find(
        (b) =>
          b.subset_id === 'ERA_2021_2026' && b.class_scheme.includes('±4%'),
      ),
    [imdLrfBenchmark],
  );
  const imdOnsetBench = useMemo(
    () => imdOnsetVerification.find((o) => o.rule_id === 'IMD-OP-ONSET'),
    [imdOnsetVerification],
  );
  const onsetAstroSupported = useMemo(
    () =>
      imdOnsetVerification.filter(
        (o) =>
          o.category === 'Classical Astronomical Rule' &&
          o.verdict.toLowerCase().startsWith('supported'),
      ).length,
    [imdOnsetVerification],
  );
  const residSupportedCount = useMemo(
    () =>
      imdResidualCorrection.filter((r) =>
        r.verdict.toLowerCase().includes('supported'),
      ).length,
    [imdResidualCorrection],
  );

  const builtInPaleoPoints = useMemo(() => {
    if (paleoCaveView === 'mawmluh') {
      return paleoMawmluhSeries.map((p) => ({
        year: p.year_ce,
        value: p.d18o ?? p.moisture_z,
        z: p.moisture_z,
      }));
    }
    const base =
      paleoCaveView === 'sahiya_recent'
        ? paleoSahiyaSeries.filter((p) => p.year_ce >= -920)
        : paleoSahiyaSeries;
    const stride = base.length > 1400 ? 2 : 1;
    const out: Array<{ year: number; value: number; z: number }> = [];
    for (let i = 0; i < base.length; i += stride) {
      const p = base[i];
      out.push({
        year: p.year_ce,
        value: p.d18o ?? p.moisture_z,
        z: p.moisture_z,
      });
    }
    return out;
  }, [paleoCaveView, paleoSahiyaSeries, paleoMawmluhSeries]);

  const filteredPaleoEpochs = useMemo(() => {
    if (paleoEpochCave === 'ALL') return paleoFormulaGEpochs;
    return paleoFormulaGEpochs.filter((r) => r.cave.startsWith(paleoEpochCave));
  }, [paleoFormulaGEpochs, paleoEpochCave]);

  const paleoCalibSmoothed = useMemo(
    () => paleoCalibration.filter((c) => c.smoothing_yr === 5 || c.smoothing_yr === 10),
    [paleoCalibration],
  );

  const indoreActiveCount = indoreStationAudit.filter((s) => s.n_days > 0).length;
  const indoreEmptyNames = indoreStationAudit
    .filter((s) => s.n_days === 0)
    .map((s) => s.station)
    .join(', ');
  const indoreFullSeasons = indoreAnnualSummary.filter(
    (y) => y.jjas_mm !== null,
  ).length;

  const verdictBadge = (verdict: JyotisaRuleReportRow['verdict']) => {
    if (verdict === 'supported') {
      return 'bg-[#DBEAFE] text-[#005A96] border-[#93C5FD]';
    }
    if (verdict === 'weak') {
      return 'bg-[var(--bg-warning)] text-[var(--ink-warning)] border-[var(--border-warning)]';
    }
    return 'bg-[var(--bg-inset)] text-[var(--ink-secondary)] border-[var(--border-card)]';
  };

  return (
    <div className="space-y-8">
      {/* Reproducible Deliverables Export Bar + Empirical Target Selector */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[var(--ink-primary)]">
              Falsifiable Jyotiṣa Monsoon Hypothesis-Testing Report (Steps 1–6 · Formulas A–H)
            </div>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 leading-relaxed">
              Strict astronomical-only scope across <strong>{totalCatalogRules.toLocaleString()}</strong> catalogued
              rules (13 texts) tested against uploaded IITM empirical series (8 extended regional series{' '}
              <span className="font-mono">1813–2006</span> up to 194 yrs + Homogeneous{' '}
              <span className="font-mono">1871–2016</span>). Active split: Cal{' '}
              <span className="font-mono">{activeTargetInfo.calLabel}</span> → Locked Held-Out{' '}
              <span className="font-mono">{activeTargetInfo.hoLabel}</span>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Full Report (.md)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPython}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
              <span>Python Pipeline (.py)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadRuleCsv}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
              <span>Active Target CSV</span>
            </button>
          </div>
        </div>

        <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <label
            htmlFor="empirical-target-select"
            className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] shrink-0"
          >
            Empirical Target Dataset
          </label>
          <select
            id="empirical-target-select"
            value={empiricalTarget}
            onChange={(e) => setEmpiricalTarget(e.target.value)}
            className="w-full sm:max-w-lg rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
          >
            <optgroup label="Uploaded IITM Longest Instrumental Series (1813–2006 · 8 Regions)">
              {EXT_REGION_META.map((m) => (
                <option key={m.code} value={`EXT:${m.code}`}>
                  IITM Extended 1813–2006 · {m.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Uploaded IITM 306-Station Homogeneous Series (1871–2016)">
              <option value="HOMO:AI">
                IITM Homogeneous 1871–2016 · All India (146 yrs)
              </option>
            </optgroup>
          </select>
        </div>
      </div>

      {/* Executive Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="Supported (Held-Out + FDR)"
          value={`${summary.supported} / ${activeRuleReport.length}`}
          footnote={`Weak: ${summary.weak} · Not supported: ${summary.notSupported}`}
          tone="amber"
        />
        <KpiCard
          label="Mean Cal → Held-Out HSS"
          value={`${summary.avgCalHss.toFixed(3)} → ${summary.avgHoHss.toFixed(3)}`}
          footnote={`Mean Overfitting Gap: ${summary.avgGap >= 0 ? '+' : ''}${summary.avgGap.toFixed(3)} HSS`}
          tone="red"
        />
        <KpiCard
          label="Multiple-Testing Space (m)"
          value={isExtended ? `${summary.mTotal} / ${summary.mGlobal.toLocaleString()}` : String(summary.mTotal)}
          footnote={
            isExtended
              ? 'Per-region m=320 · Cross-region global m=2,560'
              : '20 rules × 4 windows × 4 ayanāṁśas · BH-FDR q=0.05'
          }
          tone="blue"
        />
        <KpiCard
          label="Autocorr & Block Length"
          value={`L=${summary.blockL} · Nₑ=${summary.nEff.toFixed(0)}`}
          footnote={`Held-out n=${activeTargetInfo.hoN} · lag-1 r₁=${summary.lag1R1.toFixed(3)} · 10k reps`}
          tone="teal"
        />
      </div>

      {/* 8-REGION EMPIRICAL DISAGGREGATION SUMMARY MATRIX (IITM 1813–2006) */}
      {extRegionSummaries.length > 0 && (
        <section className="space-y-3">
          <SectionHeading
            title="Empirical Spatial Disaggregation — IITM Longest Instrumental Series (1813–2006 · 8 Regions)"
            subtitle={`160 locked rule × region held-out evaluations (1941–2006, n=66 each, m_global=2,560) — click any region row to inspect its 20 rules below`}
          />
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    <th className="py-2.5 px-3 font-medium">Region (IITM)</th>
                    <th className="py-2.5 px-3 font-medium">Span</th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Cal Mean
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      HO r₁ / Nₑ
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Max HO HSS
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Mean Cal→HO Gap
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Min Global q
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Supp / Weak / Not
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {extRegionSummaries.map((reg) => {
                    const isSelected = empiricalTarget === `EXT:${reg.code}`;
                    return (
                      <tr
                        key={reg.code}
                        onClick={() => setEmpiricalTarget(`EXT:${reg.code}`)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--bg-surface-active)]'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <td className="py-2 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                          <span className="font-mono text-[var(--accent-teal)] font-semibold mr-1.5">
                            {reg.code}
                          </span>
                          {reg.short.replace(/\s*\([^)]+\)$/, '')}
                        </td>
                        <td className="py-2 px-3 font-mono text-[var(--ink-secondary)] whitespace-nowrap">
                          {reg.span}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                          {reg.calMeanMm.toFixed(0)} mm
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-muted)] whitespace-nowrap">
                          {reg.r1.toFixed(3)} / {reg.nEff.toFixed(0)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--ink-primary)]">
                          +{reg.maxHoHss.toFixed(3)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--accent-amber)]">
                          {reg.meanGap >= 0 ? '+' : ''}
                          {reg.meanGap.toFixed(3)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--accent-amber)]">
                          {reg.minQGlob.toFixed(4)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-[var(--ink-primary)] font-semibold">
                            {reg.supported}
                          </span>{' '}
                          /{' '}
                          <span className="text-[var(--accent-amber)] font-semibold">
                            {reg.weak}
                          </span>{' '}
                          /{' '}
                          <span className="text-[var(--ink-muted)]">
                            {reg.notSupp}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <NoticeBox variant="info">
            <span className="font-semibold text-[var(--ink-primary)]">
              Cross-Regional Empirical Verdict (b — Computed here across {extGlobalTotals.totalTests} locked tests):
            </span>{' '}
            Extending verification back to <strong>1813</strong> across all 8 IITM regions (enabling genuine full{' '}
            <span className="font-mono">100-yr</span> calibration windows and 66-year locked held-out windows) yields{' '}
            <strong>{extGlobalTotals.supported} / {extGlobalTotals.totalTests} supported</strong>,{' '}
            <strong>{extGlobalTotals.weak} / {extGlobalTotals.totalTests} weak</strong> (vs.{' '}
            <span className="font-mono">8.0</span> false positives expected by pure chance at α = 0.05), and{' '}
            <strong>{extGlobalTotals.notSupp} / {extGlobalTotals.totalTests} not supported</strong>. Zero rules survive
            either per-region BH-FDR (<span className="font-mono">m = 320</span>) or cross-region BH-FDR (
            <span className="font-mono">m = 2,560</span>; all <span className="font-mono">q_global = 1.0000</span>), and
            all 8 regions display positive Calibration → Held-Out skill collapse (<span className="font-mono">+0.084</span>{' '}
            to <span className="font-mono">+0.200</span> HSS).
          </NoticeBox>
        </section>
      )}

      {/* Source-Integrity Provenance & Missing Inputs Audit */}
      <section className="space-y-3">
        <SectionHeading
          title="Source-Integrity & Missing Inputs Audit"
          subtitle="Every claim separated into (a) From uploaded files, (b) Computed here, and (c) General background knowledge — UNVERIFIED"
        />
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Required Input</th>
                  <th className="py-2.5 px-3 font-medium">Provenance / Status</th>
                  <th className="py-2.5 px-3 font-medium">Exact Effect on Pipeline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                <tr>
                  <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                    TEK Astronomical Rules (11 Corpora)
                  </td>
                  <td className="py-2 px-3 font-mono text-[var(--accent-teal)]">
                    (a) UPLOADED ({totalCatalogRules.toLocaleString()} rules)
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-body)]">
                    Quoted verbatim from uploaded CSVs. 20 pure pre-31-May astronomical rules operationalised; non-astro terms logged &amp; dropped.
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                    IITM Longest Instrumental Rainfall (1813–2006 · 8 Regions)
                  </td>
                  <td className="py-2 px-3 font-mono text-[var(--accent-teal)]">
                    (a) UPLOADED ({iitmExtendedCount.toLocaleString()} region-yrs)
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-body)]">
                    (b) AI, SPI, WPI, NWI, NEI, NCI, NMI &amp; EPI split into Calibration ≤ 1940 (full 100-yr windows) and locked Held-Out 1941–2006 (n = 66).
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                    IITM Homogeneous Rainfall (1871–2016) &amp; Station Catalog
                  </td>
                  <td className="py-2 px-3 font-mono text-[var(--accent-teal)]">
                    (a) UPLOADED (146 yrs · {iitmStationCount} stations)
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-body)]">
                    (b) All-India &amp; 5 homogeneous zones (Cal 1871–1960 n=90 → HO 1961–2016 n=56) backed by 306-station coordinates across 32 subdivisions.
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                    IMD Daily Station Rainfall · Indore District (NDCQ-2026-08-096 · 2020–2025)
                  </td>
                  <td className="py-2 px-3 font-mono text-[var(--accent-teal)]">
                    (a) UPLOADED ({indoreActiveCount}/{indoreStationAudit.length} active · {indoreFullSeasons} JJAS yrs)
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-body)]">
                    (b) 610 JJAS days (2020–2024) evaluated across 7 daily lunar/nakṣatra/tithi/weekday tests below. Audit flags: <span className="font-mono">{indoreEmptyNames || 'MANPUR(TAPPA)'}</span> = EMPTY (0 rows); <span className="font-mono">HATOD</span> = Jul–Dec 2023 only (June missing); 2025 = Jan–May only.
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                    Paleoclimate Proxy Series (NOAA/SISALv3 Speleothem δ¹⁸O)
                  </td>
                  <td
                    className={`py-2 px-3 font-mono ${
                      hasBuiltInPaleo || paleoData
                        ? 'text-[var(--accent-teal)]'
                        : 'text-[var(--accent-amber)]'
                    }`}
                  >
                    {hasBuiltInPaleo
                      ? `(a) UPLOADED (${paleoFileAudit.length} NOAA/SISALv3 files · 3756 BCE–2006 CE)`
                      : paleoData
                        ? `(a) UPLOADED (${paleoData.filename})`
                        : 'MISSING INPUT — NOT UPLOADED'}
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-body)]">
                    {hasBuiltInPaleo
                      ? '(b) Sahiya Cave (SAH-AB_2023 + SAH-2) & Mawmluh Cave (MAW-Comp-Z) evaluated via Formula G (M_z = −z(δ¹⁸O), 1,000-rep U/Th MC), IITM instrumental calibration, and 14 pre-instrumental astro tests below. Audit flags: SAH-A/SAH-B chronology-only (0 isotopes); SAH-AB superseded; SAH-6 has 2 hiatuses.'
                      : paleoData
                        ? '(b) Formula G (OLS, Mann–Kendall, Sen slope, 1,000-rep MC) computed live below.'
                        : 'Formula G = UNVERIFIED. Upload a Paleoclimate CSV in Step 3 below to run Formula G live.'}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                    Kerala Monsoon Onset Dates (1870–2026 · Day-of-Year)
                  </td>
                  <td
                    className={`py-2 px-3 font-mono ${
                      hasImdOnset
                        ? 'text-[var(--accent-teal)]'
                        : 'text-[var(--accent-amber)]'
                    }`}
                  >
                    {hasImdOnset
                      ? `(a) UPLOADED (${imdKeralaOnset.length} yrs · 1870–2026 + 22 IMD forecasts)`
                      : 'MISSING INPUT — NOT UPLOADED'}
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-body)]">
                    {hasImdOnset
                      ? `(b) Formula D onset_error_days verified below: 1870–1900 reconstructed (Ananthakrishnan & Soman, 1989) + 1901–2026 official IMD; IMD 6-predictor operational model MAE = ${imdOnsetBench ? imdOnsetBench.mae_days.toFixed(2) : '2.86'} d (${imdOnsetBench ? imdOnsetBench.within_4d_pct.toFixed(1) : '86.4'}% ±4d, HSS = +${imdOnsetBench ? imdOnsetBench.early_hss.toFixed(3) : '0.727'}) vs. ${onsetAstroSupported}/8 classical rules supported.`
                      : 'Formula D onset_error_days = UNVERIFIED.'}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                    Official IMD Operational LRF Forecast Series (1988–2026)
                  </td>
                  <td
                    className={`py-2 px-3 font-mono ${
                      hasImdLrf
                        ? 'text-[var(--accent-teal)]'
                        : 'text-[var(--accent-amber)]'
                    }`}
                  >
                    {hasImdLrf
                      ? `(a) UPLOADED (${imdLrfAnnual.length} quantitative yrs · Stage 1 & Stage 2 + 4 historical eras)`
                      : 'MISSING INPUT — NOT UPLOADED'}
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-body)]">
                    {hasImdLrf
                      ? `(b) Benchmarked in Part A (2021–2026 MME Stage 2 MAE = ${imdMmeBench ? imdMmeBench.mae_pct_lpa.toFixed(2) : '2.90'}% LPA, r = +${imdMmeBench ? imdMmeBench.pearson_r.toFixed(3) : '0.973'}, MSESS = +${imdMmeBench ? imdMmeBench.msess_vs_lpa100.toFixed(3) : '0.799'}) and used below for causal Expanding-Origin & LOO Residual-Correction tests (${residSupportedCount}/${imdResidualCorrection.length || 18} traditional correctors significant).`
                      : 'Benchmarked against Climatology, Naïve Persistence, and Rainfall ML baselines instead.'}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                    Classical Text Composition Epochs
                  </td>
                  <td className="py-2 px-3 font-mono text-[var(--ink-secondary)]">
                    (c) GENERAL BACKGROUND — UNVERIFIED
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-body)]">
                    Except Kādambinī (VS 1940 ≈ 1883 CE printed in file), epoch ranges are scholarly estimates tested across start / midpoint / end.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* TRADITIONAL VS. MODERN IMD OPERATIONAL BENCHMARK & RESIDUAL-CORRECTION HYPOTHESIS TEST */}
      {(imdResidualCorrection.length > 0 || imdOnsetVerification.length > 0) && (
        <section className="space-y-5 pt-4 border-t border-[var(--border-subtle)]">
          <SectionHeading
            title="Traditional vs. Modern IMD Operational Forecasts & Residual-Correction Test (1870–2026)"
            subtitle="Head-to-head Formula D Kerala onset verification plus causal Expanding-Origin & LOO testing of whether classical astronomical rules can explain or reduce modern IMD forecast residuals e(t) = Actual(t) − IMD_Forecast(t)"
          />

          {/* 4 Headline KPIs */}
          {(() => {
            const astroOnsetRows = imdOnsetVerification.filter(
              (r) => r.rule_id !== 'IMD-OP-ONSET' && r.rule_id !== 'CLIM-JUNE1',
            );
            const astroMinMae = astroOnsetRows.length
              ? Math.min(...astroOnsetRows.map((r) => r.mae_days))
              : 4.32;
            const astroMaxMae = astroOnsetRows.length
              ? Math.max(...astroOnsetRows.map((r) => r.mae_days))
              : 4.64;
            const rainResidRows = imdResidualCorrection.filter(
              (r) => r.target_id === 'IMD_RAINFALL_RESIDUAL',
            );
            const rawRainRmse = rainResidRows[0]?.imd_raw_rmse_oos ?? 8.08;
            const minHybRmse = rainResidRows.length
              ? Math.min(...rainResidRows.map((r) => r.hybrid_rmse_oos))
              : 8.83;
            const maxHybRmse = rainResidRows.length
              ? Math.max(...rainResidRows.map((r) => r.hybrid_rmse_oos))
              : 9.51;
            const onsetHits = imdOnsetBench
              ? Math.round((imdOnsetBench.within_4d_pct / 100) * imdOnsetBench.n_years)
              : 19;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                <KpiCard
                  label="Modern IMD MME (2021–2026)"
                  value={imdMmeBench ? `${imdMmeBench.mae_pct_lpa.toFixed(2)}%` : '2.90%'}
                  unit="LPA MAE"
                  footnote={
                    imdMmeBench
                      ? `r = +${imdMmeBench.pearson_r.toFixed(3)} · MSESS +${imdMmeBench.msess_vs_lpa100.toFixed(3)} · ${(imdMmeBench.within_4pct_rate * 100).toFixed(1)}% ±4%`
                      : '83.3% within ±4% margin'
                  }
                  tone="teal"
                />
                <KpiCard
                  label="IMD Kerala Onset (2005–2026)"
                  value={imdOnsetBench ? `${imdOnsetBench.within_4d_pct.toFixed(1)}%` : '86.4%'}
                  footnote={
                    imdOnsetBench
                      ? `${onsetHits}/${imdOnsetBench.n_years} within ±4d · MAE ${imdOnsetBench.mae_days.toFixed(2)} d · HSS +${imdOnsetBench.early_hss.toFixed(3)}`
                      : 'MAE 2.86 d · q = 0.0005'
                  }
                  tone="blue"
                />
                <KpiCard
                  label="Classical Onset Rules (1976–2026)"
                  value={`${onsetAstroSupported} / ${astroOnsetRows.length || 8}`}
                  footnote={`Supported · MAE ${astroMinMae.toFixed(2)}–${astroMaxMae.toFixed(2)} d · all q = 1.0000`}
                  tone="amber"
                />
                <KpiCard
                  label="Residual Correction (IMD + Astro)"
                  value={`${residSupportedCount} / ${imdResidualCorrection.length}`}
                  footnote={`Significant · Rain OOS degrades ${rawRainRmse.toFixed(2)}→${minHybRmse.toFixed(2)}–${maxHybRmse.toFixed(2)}%`}
                  tone="red"
                />
              </div>
            );
          })()}

          {/* PANEL A: RESIDUAL-CORRECTION HYPOTHESIS TEST */}
          {imdResidualCorrection.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    A. Can Classical Astronomical Rules Correct Modern IMD Forecast Residuals? (Hybrid `IMD + Astro` Test)
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    Causal Expanding-Origin Walk-Forward CV &amp; LOO CV · Residual Skill Score RSS = 1 − MSE(Hybrid)/MSE(IMD). Negative RSS means adding the traditional rule degrades IMD accuracy.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setResidTargetTab('IMD_RAINFALL_RESIDUAL')}
                      className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                        residTargetTab === 'IMD_RAINFALL_RESIDUAL'
                          ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      All-India Rainfall Residual (1988–2026)
                    </button>
                    <button
                      type="button"
                      onClick={() => setResidTargetTab('IMD_ONSET_RESIDUAL')}
                      className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                        residTargetTab === 'IMD_ONSET_RESIDUAL'
                          ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      Kerala Onset Residual (2005–2026)
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadResidualCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                    <span>Residual Tests CSV</span>
                  </button>
                </div>
              </div>

              <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                        <th className="py-2.5 px-3 font-medium">Classical Rule / Ensemble Corrector</th>
                        <th className="py-2.5 px-3 font-medium text-right">Resid r / ρ</th>
                        <th className="py-2.5 px-3 font-medium text-right">Perm p</th>
                        <th className="py-2.5 px-3 font-medium text-right">BH-FDR q</th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          OOS IMD → Hybrid RMSE ({activeResidualRows[0]?.units ?? ''})
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right">RSS_oos</th>
                        <th className="py-2.5 px-3 font-medium text-right">LOO RSS</th>
                        <th className="py-2.5 px-3 font-medium text-right">Paired p</th>
                        <th className="py-2.5 px-3 font-medium">Verdict</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                      {activeResidualRows.map((rc) => {
                        const degrades = rc.verdict.toLowerCase().includes('degrade');
                        const isEnsemble = rc.rule_id === 'RIDGE-ASTRO-8';
                        return (
                          <tr
                            key={`${rc.target_id}-${rc.rule_id}`}
                            className={`hover:bg-[var(--bg-surface-hover)] ${
                              isEnsemble ? 'bg-[var(--bg-inset)]/70' : ''
                            }`}
                          >
                            <td className="py-2 px-3">
                              <div className="font-semibold text-[var(--ink-primary)]">
                                {rc.rule_id}
                              </div>
                              <div className="font-sans text-[11px] text-[var(--ink-muted)]">
                                {rc.rule_label}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-body)]">
                              {rc.resid_pearson_r >= 0 ? '+' : ''}
                              {rc.resid_pearson_r.toFixed(3)} /{' '}
                              {rc.resid_spearman_rho >= 0 ? '+' : ''}
                              {rc.resid_spearman_rho.toFixed(3)}
                            </td>
                            <td className="py-2 px-3 text-right text-[var(--ink-secondary)]">
                              {rc.resid_perm_p.toFixed(4)}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold text-[var(--accent-amber)]">
                              {rc.bh_fdr_q.toFixed(4)}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-primary)]">
                              {rc.imd_raw_rmse_oos.toFixed(2)} →{' '}
                              <span
                                className={
                                  rc.delta_rmse_oos > 0
                                    ? 'font-semibold text-[var(--accent-red)]'
                                    : 'font-semibold text-[var(--ink-primary)]'
                                }
                              >
                                {rc.hybrid_rmse_oos.toFixed(2)}
                              </span>
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-semibold ${
                                rc.rss_oos < 0
                                  ? 'text-[var(--accent-red)]'
                                  : 'text-[var(--ink-secondary)]'
                              }`}
                            >
                              {rc.rss_oos >= 0 ? '+' : ''}
                              {rc.rss_oos.toFixed(3)}
                            </td>
                            <td
                              className={`py-2 px-3 text-right ${
                                rc.loo_rss < 0
                                  ? 'text-[var(--accent-red)]'
                                  : 'text-[var(--ink-secondary)]'
                              }`}
                            >
                              {rc.loo_rss >= 0 ? '+' : ''}
                              {rc.loo_rss.toFixed(3)}
                            </td>
                            <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                              {rc.paired_improve_p.toFixed(4)}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span
                                className={`inline-block rounded border px-2 py-0.5 text-[11px] font-mono ${
                                  degrades
                                    ? 'bg-[var(--bg-error)] text-[var(--ink-error)] border-[var(--border-error)]'
                                    : 'bg-[var(--bg-inset)] text-[var(--ink-secondary)] border-[var(--border-card)]'
                                }`}
                              >
                                {rc.verdict}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <NoticeBox variant={residTargetTab === 'IMD_RAINFALL_RESIDUAL' ? 'warning' : 'info'}>
                {residTargetTab === 'IMD_RAINFALL_RESIDUAL' ? (
                  <>
                    <span className="font-semibold text-[var(--ink-primary)]">
                      All-India Rainfall Residual Verdict (1988–2026 · OOS 1998–2026, n = 29):
                    </span>{' '}
                    <strong>No — traditional astronomical rules cannot correct modern IMD rainfall residuals.</strong>{' '}
                    Raw IMD OOS <span className="font-mono">RMSE = 8.05% LPA</span>. Every single individual
                    classical rule (8/8) and the regularized 8-rule ensemble (<span className="font-mono">RIDGE-ASTRO-8</span>)
                    <strong> degrades (overfits)</strong> the modern IMD forecast out-of-sample, pushing OOS RMSE up to{' '}
                    <span className="font-mono">8.85%–9.50% LPA</span> (<span className="font-mono">RSS_oos = −0.208 to −0.391</span>,
                    all <span className="font-mono">LOO RSS &lt; 0</span>, all paired improvement{' '}
                    <span className="font-mono">p ≥ 0.822</span>, all BH-FDR <span className="font-mono">q ≥ 0.810</span>).
                    Modern IMD errors are driven by unforecasted coupled ocean–atmosphere anomalies (e.g. abrupt Indian Ocean
                    Dipole / intraseasonal MJO breaks in 1994, 2002, 2009, 2019), which are orthogonal to planetary ephemerides.
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-[var(--ink-primary)]">
                      Kerala Onset Residual Verdict (2005–2026 · OOS 2013–2026, n = 14):
                    </span>{' '}
                    <strong>No statistically reliable residual correction (0 / 9 significant).</strong>{' '}
                    Raw IMD OOS <span className="font-mono">RMSE = 3.61 days</span>. Zero rules survive BH-FDR
                    (<span className="font-mono">min q = 0.1602</span>) or paired squared-error improvement testing
                    (<span className="font-mono">min paired p = 0.268</span>). While <span className="font-mono">BS-09</span>{' '}
                    shows an uncorrected correlation (<span className="font-mono">r = +0.506, p = 0.018</span>), it fails FDR
                    (<span className="font-mono">q = 0.1602</span>) and barely shifts OOS RMSE (<span className="font-mono">3.61 → 3.57 d</span>,
                    <span className="font-mono">paired p = 0.479</span>); similarly <span className="font-mono">RIDGE-ASTRO-8</span>{' '}
                    (<span className="font-mono">3.61 → 3.16 d</span>) is statistically non-significant (<span className="font-mono">paired p = 0.278, q = 0.417</span>)
                    on just 14 OOS years.
                  </>
                )}
              </NoticeBox>
            </div>
          )}

          {/* PANEL B: TRADITIONAL VS MODERN KERALA ONSET VERIFICATION (FORMULA D) */}
          {imdOnsetVerification.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    B. Traditional vs. Modern — Kerala Monsoon Onset Verification (Formula D `onset_error_days` · 1870–2026)
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    Official IMD 6-predictor model (2005–2026, n=22) vs. Climatology baseline (1 June) vs. 8 strictly pre-onset classical astronomical rules (Cal 1901–1975 → Held-Out 1976–2026, n=51)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadOnsetVerifCsv}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                  <span>Onset Verification CSV</span>
                </button>
              </div>

              <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                        <th className="py-2.5 px-3 font-medium">Model / Classical Rule</th>
                        <th className="py-2.5 px-3 font-medium">Eval Span</th>
                        <th className="py-2.5 px-3 font-medium text-right">MAE (d)</th>
                        <th className="py-2.5 px-3 font-medium text-right">RMSE (d)</th>
                        <th className="py-2.5 px-3 font-medium text-right">±4d Hit %</th>
                        <th className="py-2.5 px-3 font-medium text-right">MSESS</th>
                        <th className="py-2.5 px-3 font-medium text-right">r / ρ</th>
                        <th className="py-2.5 px-3 font-medium text-right">Early HSS [95% CI]</th>
                        <th className="py-2.5 px-3 font-medium text-right">BH-FDR q</th>
                        <th className="py-2.5 px-3 font-medium">Verdict</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                      {imdOnsetVerification.map((o) => {
                        const isImd = o.rule_id === 'IMD-OP-ONSET';
                        const isClim = o.rule_id === 'CLIM-JUNE1';
                        return (
                          <tr
                            key={o.rule_id}
                            className={`hover:bg-[var(--bg-surface-hover)] ${
                              isImd
                                ? 'bg-[#DBEAFE]/40'
                                : isClim
                                  ? 'bg-[var(--bg-inset)]/70'
                                  : ''
                            }`}
                          >
                            <td className="py-2 px-3">
                              <div className="font-semibold text-[var(--ink-primary)]">
                                {o.rule_id}
                              </div>
                              <div className="font-sans text-[11px] text-[var(--ink-muted)]">
                                {o.model_name}
                              </div>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap text-[var(--ink-secondary)]">
                              {o.eval_span}
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-semibold ${
                                isImd
                                  ? 'text-[var(--accent-teal)]'
                                  : 'text-[var(--ink-primary)]'
                              }`}
                            >
                              {o.mae_days.toFixed(2)}
                            </td>
                            <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                              {o.rmse_days.toFixed(2)}
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-semibold ${
                                isImd
                                  ? 'text-[var(--accent-teal)]'
                                  : 'text-[var(--ink-secondary)]'
                              }`}
                            >
                              {o.within_4d_pct.toFixed(1)}%
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-semibold ${
                                o.msess > 0.1
                                  ? 'text-[var(--accent-teal)]'
                                  : o.msess < 0
                                    ? 'text-[var(--accent-red)]'
                                    : 'text-[var(--ink-secondary)]'
                              }`}
                            >
                              {o.msess >= 0 ? '+' : ''}
                              {o.msess.toFixed(3)}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-body)]">
                              {o.pearson_r >= 0 ? '+' : ''}
                              {o.pearson_r.toFixed(2)} / {o.spearman_rho >= 0 ? '+' : ''}
                              {o.spearman_rho.toFixed(2)}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-body)]">
                              <span
                                className={
                                  isImd
                                    ? 'font-semibold text-[var(--accent-teal)]'
                                    : ''
                                }
                              >
                                {o.early_hss >= 0 ? '+' : ''}
                                {o.early_hss.toFixed(3)}
                              </span>{' '}
                              <span className="text-[10.5px] text-[var(--ink-muted)]">
                                [{o.boot_hss_ci_lo.toFixed(2)}, {o.boot_hss_ci_hi.toFixed(2)}]
                              </span>
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-semibold ${
                                o.bh_fdr_q < 0.05
                                  ? 'text-[var(--accent-teal)]'
                                  : 'text-[var(--accent-amber)]'
                              }`}
                            >
                              {o.bh_fdr_q.toFixed(4)}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span
                                className={`inline-block rounded border px-2 py-0.5 text-[11px] font-mono ${
                                  isImd
                                    ? 'bg-[#DBEAFE] text-[#005A96] border-[#93C5FD] font-semibold'
                                    : 'bg-[var(--bg-inset)] text-[var(--ink-secondary)] border-[var(--border-card)]'
                                }`}
                              >
                                {o.verdict}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* STEP 4 & 5: LOCKED CALIBRATION -> HELD-OUT VERIFICATION TABLE */}
      <section className="space-y-4">
        <SectionHeading
          title={`Step 4 & 5 — ${activeTargetInfo.label}`}
          subtitle={`Formula H leakage control: Cal ${activeTargetInfo.calLabel} → LOCKED Held-Out ${activeTargetInfo.hoLabel}`}
          action={
            <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
              {(
                [
                  ['binary', 'Formula B & H: Binary + Gap'],
                  ['prob_cont', 'Formula C & D: Brier / AUC / MSESS'],
                  ['uncertainty', 'Formula F: 10k Boot / Perm / FDR'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMetricView(key)}
                  className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    metricView === key
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Rule ID</th>
                  <th className="py-2.5 px-3 font-medium">Locked (Cal)</th>
                  {metricView === 'binary' && (
                    <>
                      <th className="py-2.5 px-3 font-medium text-right">
                        HO a/b/c/d
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        H / FAR / F
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Acc
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Cal HSS
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        HO HSS
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Skill Gap
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        PSS / ETS
                      </th>
                    </>
                  )}
                  {metricView === 'prob_cont' && (
                    <>
                      <th className="py-2.5 px-3 font-medium text-right">
                        BS / BS_clim
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        BSS
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        ROC-AUC
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Pearson r / ρ
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        MAE / RMSE (%)
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        MSESS
                      </th>
                    </>
                  )}
                  {metricView === 'uncertainty' && (
                    <>
                      <th className="py-2.5 px-3 font-medium text-right">
                        HO HSS
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        10k Block-Boot 95% CI (L={summary.blockL})
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        10k Perm p
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        {isExtended
                          ? `BH-FDR q (m=320 / 2,560)`
                          : `BH-FDR q (m=${summary.mTotal})`}
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        r₁ / N_eff
                      </th>
                    </>
                  )}
                  <th className="py-2.5 px-3 font-medium">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {activeRuleReport.map((r) => (
                  <tr
                    key={r.rule_id}
                    onClick={() => setSelectedRuleId(r.rule_id)}
                    className={`cursor-pointer transition-colors ${
                      selectedRuleId === r.rule_id
                        ? 'bg-[var(--bg-surface-active)]'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[var(--ink-primary)]">
                        {r.rule_id}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)]">
                        {r.verse_ref} · {r.claimed_direction}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11.5px] text-[var(--ink-secondary)] whitespace-nowrap">
                      {r.best_ayanamsa_cal}, {r.best_window_cal}y
                    </td>
                    {metricView === 'binary' && (
                      <>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-secondary)]">
                          {r.ho_a}/{r.ho_b}/{r.ho_c}/{r.ho_d}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-body)]">
                          {r.ho_H.toFixed(2)} / {r.ho_FAR.toFixed(2)} /{' '}
                          {r.ho_F.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                          {(r.ho_acc * 100).toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                          {r.cal_hss >= 0 ? '+' : ''}
                          {r.cal_hss.toFixed(3)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                            r.ho_hss > 0.1
                              ? 'text-[var(--accent-teal)]'
                              : r.ho_hss < -0.05
                                ? 'text-[var(--accent-red)]'
                                : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          {r.ho_hss >= 0 ? '+' : ''}
                          {r.ho_hss.toFixed(3)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--accent-amber)]">
                          {r.skill_gap_hss >= 0 ? '+' : ''}
                          {r.skill_gap_hss.toFixed(3)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-secondary)]">
                          {r.ho_pss.toFixed(2)} / {r.ho_ets.toFixed(2)}
                        </td>
                      </>
                    )}
                    {metricView === 'prob_cont' && (
                      <>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-body)]">
                          {r.ho_brier.toFixed(3)} / {r.ho_brier_clim.toFixed(3)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                            r.ho_bss > 0
                              ? 'text-[var(--accent-teal)]'
                              : 'text-[var(--accent-red)]'
                          }`}
                        >
                          {r.ho_bss >= 0 ? '+' : ''}
                          {r.ho_bss.toFixed(3)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-primary)]">
                          {r.ho_roc_auc.toFixed(3)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-body)]">
                          {r.ho_pearson_r >= 0 ? '+' : ''}
                          {r.ho_pearson_r.toFixed(2)} /{' '}
                          {r.ho_spearman_rho >= 0 ? '+' : ''}
                          {r.ho_spearman_rho.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-secondary)]">
                          {r.ho_mae_pct.toFixed(1)} / {r.ho_rmse_pct.toFixed(1)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                            r.ho_msess > 0
                              ? 'text-[var(--accent-teal)]'
                              : 'text-[var(--accent-red)]'
                          }`}
                        >
                          {r.ho_msess >= 0 ? '+' : ''}
                          {r.ho_msess.toFixed(3)}
                        </td>
                      </>
                    )}
                    {metricView === 'uncertainty' && (
                      <>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--ink-primary)]">
                          {r.ho_hss >= 0 ? '+' : ''}
                          {r.ho_hss.toFixed(3)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-body)]">
                          [{r.boot_hss_ci_low.toFixed(3)},{' '}
                          {r.boot_hss_ci_high.toFixed(3)}]
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums ${
                            r.perm_p_hss < 0.05
                              ? 'text-[var(--accent-blue)] font-semibold'
                              : 'text-[var(--ink-secondary)]'
                          }`}
                        >
                          {r.perm_p_hss.toFixed(4)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--accent-amber)] whitespace-nowrap">
                          {r.bh_fdr_q.toFixed(4)}
                          {isExtended && r.bh_fdr_q_global !== undefined
                            ? ` / ${r.bh_fdr_q_global.toFixed(4)}`
                            : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-muted)]">
                          {r.lag1_r1.toFixed(3)} / {r.n_eff.toFixed(0)}
                        </td>
                      </>
                    )}
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-mono ${verdictBadge(r.verdict)}`}
                      >
                        {r.verdict}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <NoticeBox variant="info">
          <span className="font-semibold text-[var(--ink-primary)]">
            Plain-language finding for {activeTargetInfo.label} (b — Computed here):
          </span>{' '}
          Searching 16 (window × ayanāṁśa) choices on Calibration ({activeTargetInfo.calLabel}) produces
          elevated apparent in-sample HSS, but locking the winner and testing once on untouched Held-Out
          years ({activeTargetInfo.hoLabel}) exposes consistent overfitting (mean skill drop ={' '}
          {summary.avgGap >= 0 ? '+' : ''}
          {summary.avgGap.toFixed(3)} HSS).{' '}
          <strong>{summary.supported} of {activeRuleReport.length}</strong> rules survive Benjamini–Hochberg
          FDR across m = {summary.mTotal} comparisons (weak uncorrected p &lt; 0.05: {summary.weak}; not
          supported: {summary.notSupported}).
        </NoticeBox>
      </section>

      {/* STEP 2 & SENSITIVITY: PRECESSIONAL DRIFT + SKILL VS WINDOW/AYANAMSA */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-4 border-t border-[var(--border-subtle)]">
        <div className="xl:col-span-6 space-y-3">
          <SectionHeading
            title="Step 2 — Precessional Drift & Seasonal Shift (500 BCE – 2026 CE)"
            subtitle="Formula A: Δλ(t) = p·(t−t₀) with IAU 2006 p = 50.28796″/yr across 4 Ayanāṁśas"
          />
          <PrecessionDriftChart rows={precession} />
        </div>

        <div className="xl:col-span-6 space-y-3">
          <SectionHeading
            title="Sensitivity Analysis — Skill (HSS) vs. Window & Ayanāṁśa"
            subtitle="Inspect calibration overfitting vs. held-out stability for any formalised rule"
            action={
              <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSensMode('ho_hss')}
                  className={`px-2 py-1 rounded font-medium ${
                    sensMode === 'ho_hss'
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  Held-Out HSS
                </button>
                <button
                  type="button"
                  onClick={() => setSensMode('cal_hss')}
                  className={`px-2 py-1 rounded font-medium ${
                    sensMode === 'cal_hss'
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  Calibration HSS
                </button>
              </div>
            }
          />
          <select
            aria-label="Select rule for sensitivity chart"
            value={selectedRuleId}
            onChange={(e) => setSelectedRuleId(e.target.value)}
            className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
          >
            {ruleReport.map((r) => (
              <option key={r.rule_id} value={r.rule_id}>
                {r.rule_id} — {r.source_text} ({r.epoch_range})
              </option>
            ))}
          </select>
          <SkillVsWindowChart rows={ruleSensRows} mode={sensMode} />
          {epochSensRows.length > 0 && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-3 text-xs font-mono">
              <div className="text-[10.5px] uppercase tracking-[0.06em] text-[var(--ink-muted)] mb-1.5">
                Epoch-Bound Precession Sensitivity ({selectedRuleId} · start / midpoint / end)
              </div>
              <div className="grid grid-cols-3 gap-2">
                {epochSensRows.map((ep) => (
                  <div
                    key={ep.epoch_point}
                    className="rounded bg-[var(--bg-inset)] px-2.5 py-1.5"
                  >
                    <div className="text-[10px] text-[var(--ink-muted)] uppercase">
                      {ep.epoch_point} ({ep.epoch_year < 0 ? `${-ep.epoch_year} BCE` : `${ep.epoch_year} CE`})
                    </div>
                    <div className="text-[var(--ink-primary)] font-semibold">
                      HO HSS {ep.ho_hss >= 0 ? '+' : ''}
                      {ep.ho_hss.toFixed(3)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* FORMULA E: MULTI-CATEGORY GENERALISED 3-CLASS HSS */}
      <section className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
        <SectionHeading
          title={`Formula E — Multi-Category Generalised 3-Class HSS (${region})`}
          subtitle="Deficient (< −10%) / Normal (±10%) / Excess (> +10%) generalised HSS, Drought Brier/BSS/ROC-AUC, and MSESS across models"
        />
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Window</th>
                  <th className="py-2.5 px-3 font-medium">Model</th>
                  <th className="py-2.5 px-3 font-medium text-right">n</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Gen. 3-Class HSS
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Balanced Acc
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Drought BSS
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Drought AUC
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">MSESS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {regionMulticat.map((m) => (
                  <tr
                    key={`${m.eval_period}-${m.model}`}
                    className="hover:bg-[var(--bg-surface-hover)]"
                  >
                    <td className="py-2 px-3 font-mono text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                      {m.eval_period}
                    </td>
                    <td className="py-2 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                      {m.model}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                      {m.n_years}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                        m.generalised_hss > 0.05
                          ? 'text-[var(--accent-teal)]'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {m.generalised_hss >= 0 ? '+' : ''}
                      {m.generalised_hss.toFixed(3)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                      {(m.balanced_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                      {m.eval_period.includes('Holdout')
                        ? `${m.bss_drought >= 0 ? '+' : ''}${m.bss_drought.toFixed(3)}`
                        : '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                      {m.eval_period.includes('Holdout')
                        ? m.roc_auc_drought.toFixed(3)
                        : '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                      {m.eval_period.includes('Holdout')
                        ? `${m.msess >= 0 ? '+' : ''}${m.msess.toFixed(3)}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* DAILY-SCALE ASTRONOMICAL VERIFICATION — IMD INDORE DISTRICT (2020–2024) */}
      {indoreDailyAstroTests.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-[var(--border-subtle)]">
          <SectionHeading
            title="Daily-Scale Astronomical Verification — IMD Indore District (NDCQ-2026-08-096 · 610 JJAS Days, 2020–2024)"
            subtitle="7 daily lunar nakṣatra, pakṣa, parvan (Pūrṇimā/Amāvāsyā), and weekday rules tested with 7-day circular block bootstrap (10k reps), circular-shift null (10k shifts), and BH-FDR"
            action={
              <button
                type="button"
                onClick={handleDownloadIndoreDailyTestsCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>Daily Tests CSV</span>
              </button>
            }
          />

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    <th className="py-2.5 px-3 font-medium">Test ID &amp; Hypothesis</th>
                    <th className="py-2.5 px-3 font-medium">Claim</th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Active / Inactive (mm/d)
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Rainy % (Act / Inact)
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Δ (mm/d)
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      7d Block-Boot 95% CI
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Shift p / BH q
                    </th>
                    <th className="py-2.5 px-3 font-medium">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {indoreDailyAstroTests.map((t) => (
                    <tr
                      key={t.test_id}
                      className="hover:bg-[var(--bg-surface-hover)] align-top"
                    >
                      <td className="py-2 px-3">
                        <div className="font-mono font-semibold text-[var(--ink-primary)]">
                          {t.test_id}
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-body)] max-w-[300px]">
                          {t.hypothesis}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-muted)] mt-0.5">
                          {t.source_basis} · n = {t.n_active_days} / {t.n_inactive_days} d
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11.5px] whitespace-nowrap text-[var(--ink-secondary)]">
                        {t.claimed_direction}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-body)]">
                        {t.mean_active_mm.toFixed(2)} / {t.mean_inactive_mm.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-muted)]">
                        {t.rainy_rate_active_pct.toFixed(1)}% / {t.rainy_rate_inactive_pct.toFixed(1)}%
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          t.diff_mm > 0
                            ? 'text-[var(--accent-teal)]'
                            : 'text-[var(--accent-red)]'
                        }`}
                      >
                        {t.diff_mm >= 0 ? '+' : ''}
                        {t.diff_mm.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-body)]">
                        [{t.boot_ci_low_mm.toFixed(2)}, {t.boot_ci_high_mm.toFixed(2)}]
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-secondary)]">
                        {t.circular_shift_p.toFixed(4)} /{' '}
                        <span className="font-semibold text-[var(--accent-amber)]">
                          {t.bh_fdr_q.toFixed(4)}
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[11px] font-mono ${verdictBadge(t.verdict)}`}
                        >
                          {t.verdict}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <NoticeBox variant="info">
            <span className="font-semibold text-[var(--ink-primary)]">
              Daily-Scale Indore District Finding (b — Computed here across 610 JJAS days, 2020–2024):
            </span>{' '}
            <strong>
              {indoreDailyAstroTests.filter((t) => t.verdict === 'supported').length} /{' '}
              {indoreDailyAstroTests.length}
            </strong>{' '}
            daily astronomical rules are supported. Every 7-day circular block-bootstrap 95% confidence
            interval spans zero, and all circular-shift p-values and Benjamini–Hochberg FDR q-values
            (min <span className="font-mono">q = 0.2702</span>) remain consistent with synoptic weather noise.
            Using a 7-day circular shift preserves both multi-day monsoon spell persistence and lunar/weekday
            periodicity.
          </NoticeBox>

          {/* Solar Nakṣatra JJAS Rainfall Climatology (Calendar Cycle) */}
          {indoreSolarNaksatras.length > 0 && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Solar Nakṣatra JJAS Rainfall Climatology — Indore District Composite (2020–2024)
                </div>
                <div className="text-[11px] font-mono text-[var(--ink-muted)]">
                  Descriptive seasonal calendar cycle only — not independent forecast skill
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] text-[10.5px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                      <th className="py-2 px-3 font-medium">Solar Nakṣatra</th>
                      <th className="py-2 px-3 font-medium">Calendar Span (JJAS)</th>
                      <th className="py-2 px-3 font-medium text-right">n Days</th>
                      <th className="py-2 px-3 font-medium text-right">Mean mm/day</th>
                      <th className="py-2 px-3 font-medium text-right">Mean mm/season</th>
                      <th className="py-2 px-3 font-medium text-right">Rainy Days (≥2.5mm)</th>
                      <th className="py-2 px-3 font-medium text-right">Peak Day (mm)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {indoreSolarNaksatras.map((sn) => (
                      <tr
                        key={sn.solar_naksatra}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-1.5 px-3 font-sans font-medium text-[var(--ink-primary)]">
                          {sn.solar_naksatra}
                        </td>
                        <td className="py-1.5 px-3 text-[var(--ink-secondary)]">
                          {sn.approx_calendar_span}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-muted)]">
                          {sn.n_days}
                        </td>
                        <td className="py-1.5 px-3 text-right font-semibold text-[var(--accent-teal)]">
                          {sn.mean_daily_mm.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-body)]">
                          {sn.mean_per_season_mm.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-secondary)]">
                          {sn.rainy_day_pct.toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-primary)]">
                          {sn.peak_day_mm.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--ink-muted)] leading-relaxed">
                <strong>Methodological Caution:</strong> Solar nakṣatras advance by ~13.3° every ~13.6 days and
                therefore act as fixed calendar labels of the annual monsoon progression (onset in late Mṛgaśiras /
                Ārdrā, peak in Maghā–Uttara Phalgunī). Differences across solar nakṣatras reflect seasonal climatology,
                not astronomical forecasting skill beyond the Gregorian date.
              </div>
            </div>
          )}
        </section>
      )}

      {/* STEP 3: PALEOCLIMATE PROXY CONTEXT (NOAA/SISALv3 SPELEOTHEMS + FORMULA G) */}
      <section className="space-y-5 pt-4 border-t border-[var(--border-subtle)]">
        <SectionHeading
          title="Step 3 — Paleoclimate Context (Formula G: NOAA/SISALv3 Speleothem δ¹⁸O, Calibration & Pre-Instrumental Tests)"
          subtitle={
            hasBuiltInPaleo
              ? `13 uploaded NOAA/SISALv3 speleothem files integrated (Sahiya Cave 3756 BCE–2006 CE & Mawmluh Cave 1081–1906 CE) · Custom Paleo CSV upload also supported`
              : 'Never substituted or fabricated — upload a speleothem δ¹⁸O, tree-ring, or lake/marine sediment CSV to evaluate epoch consistency live'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={paleoInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleUploadPaleo}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => paleoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Custom Paleo CSV</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPaleoTemplate}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>Paleo Template</span>
              </button>
              {paleoData && (
                <button
                  type="button"
                  onClick={() => setPaleoData(null)}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-2.5 py-1.5 text-xs text-[var(--ink-secondary)]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear Custom</span>
                </button>
              )}
            </div>
          }
        />

        {paleoError && (
          <p className="text-xs font-mono text-[var(--accent-red)]">
            {paleoError}
          </p>
        )}

        {/* Custom Live-Uploaded Paleo CSV Output (if user uploads an additional series) */}
        {paleoData && (
          <div className="space-y-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-inset)] p-4">
            <div className="text-xs font-mono font-semibold text-[var(--accent-teal)]">
              Live Custom Upload: {paleoData.filename} ({paleoData.nTotalRows} pts · {paleoData.yearMin} to {paleoData.yearMax})
            </div>
            <PaleoProxyChart points={paleoData.seriesPoints} />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                      <th className="py-2 px-3 font-medium">Rule / Epoch</th>
                      <th className="py-2 px-3 font-medium text-right">n</th>
                      <th className="py-2 px-3 font-medium text-right">Mean z</th>
                      <th className="py-2 px-3 font-medium text-right">OLS / Sen (σ/cy)</th>
                      <th className="py-2 px-3 font-medium text-right">MK Z (p)</th>
                      <th className="py-2 px-3 font-medium text-right">1k MC Consistency</th>
                      <th className="py-2 px-3 font-medium">Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                    {paleoData.epochResults.map((er) => (
                      <tr key={er.rule_id}>
                        <td className="py-2 px-3 font-sans">
                          <span className="font-mono font-semibold text-[var(--ink-primary)]">
                            {er.rule_id}
                          </span>{' '}
                          <span className="text-[var(--ink-muted)]">({er.epoch_range})</span>
                        </td>
                        <td className="py-2 px-3 text-right">{er.n_points}</td>
                        <td className="py-2 px-3 text-right">{er.mean_z.toFixed(2)}</td>
                        <td className="py-2 px-3 text-right">
                          {er.ols_slope_per_cy.toFixed(2)} / {er.sens_slope_per_cy.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {er.mk_z.toFixed(2)} ({er.mk_p.toFixed(3)})
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[var(--accent-teal)]">
                          {er.mc_consistency_pct.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 font-sans text-[var(--ink-secondary)]">
                          {er.grade}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {!hasBuiltInPaleo && !paleoData ? (
          <NoticeBox variant="warning">
            <span className="font-semibold text-[var(--ink-primary)]">
              Paleoclimate Proxy Series: UNVERIFIED / MISSING INPUT.
            </span>{' '}
            No speleothem δ¹⁸O, tree-ring drought atlas, or sediment CSV was
            provided in the uploaded workspace. Upload any CSV containing{' '}
            <code className="font-mono">year_ce, proxy_value</code> above to run Formula G live.
          </NoticeBox>
        ) : hasBuiltInPaleo ? (
          <div className="space-y-5">
            <NoticeBox variant="info">
              <span className="font-semibold text-[var(--ink-primary)]">
                Geochemical Sign Convention &amp; Master-Curve Integrity (13 NOAA WDS-Paleo / SISALv3 Files):
              </span>{' '}
              In Indian Summer Monsoon speleothems, more <strong>negative δ¹⁸O = wetter/stronger monsoon</strong>{' '}
              and more <strong>positive δ¹⁸O = drier/drought</strong>. All charts and Formula G tables report the
              inverted <strong>Monsoon Moisture Index M_z = −z(δ¹⁸O)</strong> (
              <span className="font-mono">+M_z = Wetter</span>,{' '}
              <span className="font-mono">−M_z = Drier / Megadrought</span>) alongside raw{' '}
              <span className="font-mono">δ¹⁸O (‰ VPDB)</span>. Note that{' '}
              <span className="font-mono">MAW-Comp-Z</span> (Mawmluh, Kathayat et al. 2022) is{' '}
              <strong>detrended</strong> to isolate decadal megadroughts (e.g., 1641 CE Deccan famine{' '}
              <span className="font-mono">M_z = −3.54</span>, 1796–1797 CE Doji Bara/Chalisa{' '}
              <span className="font-mono">M_z = −3.15</span>), whereas{' '}
              <span className="font-mono">SAH-AB_2023</span> (Sahiya, Sinha et al. 2015 / SISALv3) preserves
              multi-centennial secular trends. See the <strong>Historical Analysis → Paleoclimate</strong> tab for
              the full 13-file chronology audit.
            </NoticeBox>

            {/* Interactive Master Cave Curve */}
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Speleothem Monsoon Moisture Index{' '}
                  <span className="font-mono text-[var(--accent-teal)]">M_z = −z(δ¹⁸O)</span>{' '}
                  <span className="font-normal text-[var(--ink-muted)]">
                    (+M_z = Wetter Monsoon · −M_z = Drier / Drought · Vertical lines: 500 CE Bṛhat Saṃhitā &amp; 1100 CE Narapati)
                  </span>
                </div>
                <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs shrink-0">
                  {(
                    [
                      ['sahiya_recent', 'Sahiya (920 BCE–2006 CE)'],
                      ['sahiya_full', 'Sahiya Full (3756 BCE–2006 CE)'],
                      ['mawmluh', 'Mawmluh (1081–1906 CE)'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPaleoCaveView(key)}
                      className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                        paleoCaveView === key
                          ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <PaleoProxyChart points={builtInPaleoPoints} />
            </div>

            {/* 3A. Formula G Classical Composition Epoch Table */}
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    3A. Formula G — Classical Text Composition Epochs &amp; Climate Benchmarks (1,000-Rep U/Th MC)
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    Background hydroclimate during classical composition eras shows strong multi-centennial non-stationarity (Pluvial MCA vs. Dry 6th-c. Bṛhat Saṃhitā &amp; Little Ice Age)
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
                    {(['ALL', 'Sahiya Cave', 'Mawmluh Cave'] as const).map((cv) => (
                      <button
                        key={cv}
                        type="button"
                        onClick={() => setPaleoEpochCave(cv)}
                        className={`px-2 py-1 rounded font-medium whitespace-nowrap ${
                          paleoEpochCave === cv
                            ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {cv === 'ALL' ? 'Both Caves' : cv.replace(' Cave', '')}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadPaleoFormulaGCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                    <span>Formula G CSV</span>
                  </button>
                </div>
              </div>
              <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                        <th className="py-2 px-3 font-medium">Cave &amp; Epoch / Corpus</th>
                        <th className="py-2 px-3 font-medium">Span</th>
                        <th className="py-2 px-3 font-medium text-right">n</th>
                        <th className="py-2 px-3 font-medium text-right">δ¹⁸O (‰)</th>
                        <th className="py-2 px-3 font-medium text-right">Mean M_z [95% MC CI]</th>
                        <th className="py-2 px-3 font-medium text-right">OLS / Sen (σ/cy)</th>
                        <th className="py-2 px-3 font-medium text-right">MK Z (p)</th>
                        <th className="py-2 px-3 font-medium text-right">1k MC %</th>
                        <th className="py-2 px-3 font-medium">Regime</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                      {filteredPaleoEpochs.map((ep) => (
                        <tr
                          key={`${ep.cave}-${ep.epoch_id}`}
                          className="hover:bg-[var(--bg-surface-hover)]"
                        >
                          <td className="py-2 px-3 font-sans">
                            <div className="font-medium text-[var(--ink-primary)]">
                              {ep.source_label}
                            </div>
                            <div className="text-[10.5px] text-[var(--ink-muted)]">
                              {ep.cave} · {ep.category}
                            </div>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-[var(--ink-secondary)]">
                            {ep.epoch_range}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                            {ep.n_points}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                            {ep.mean_d18o_permil}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                ep.mean_moisture_z >= 0.3
                                  ? 'text-[var(--accent-teal)]'
                                  : ep.mean_moisture_z <= -0.3
                                    ? 'text-[var(--accent-red)]'
                                    : 'text-[var(--ink-primary)]'
                              }`}
                            >
                              {ep.mean_moisture_z >= 0 ? '+' : ''}
                              {ep.mean_moisture_z.toFixed(2)}
                            </span>{' '}
                            <span className="text-[10.5px] text-[var(--ink-muted)]">
                              [{ep.mc_mz_ci95_lo.toFixed(2)}, {ep.mc_mz_ci95_hi.toFixed(2)}]
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-body)]">
                            {ep.ols_slope_mz_per_cy >= 0 ? '+' : ''}
                            {ep.ols_slope_mz_per_cy.toFixed(2)} /{' '}
                            {ep.sens_slope_mz_per_cy >= 0 ? '+' : ''}
                            {ep.sens_slope_mz_per_cy.toFixed(2)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right whitespace-nowrap ${
                              ep.mk_p < 0.05
                                ? 'text-[var(--accent-blue)] font-semibold'
                                : 'text-[var(--ink-secondary)]'
                            }`}
                          >
                            {ep.mk_z.toFixed(2)} ({ep.mk_p.toFixed(3)})
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-[var(--accent-teal)]">
                            {ep.mc_regime_consistency_pct.toFixed(0)}%
                          </td>
                          <td className="py-2 px-3 font-sans text-[11.5px] text-[var(--ink-secondary)] whitespace-nowrap">
                            {ep.climate_regime}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* 3B. Instrumental Proxy Calibration vs IITM Rainfall (1813–2006) */}
            {paleoCalibSmoothed.length > 0 && (
              <div className="space-y-2.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    3B. Instrumental Proxy Calibration vs. Uploaded IITM Rainfall (1813–2006 · 5-yr &amp; 10-yr Smoothing)
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    Cross-validates Sahiya &amp; Mawmluh M_z against regional JJAS rainfall with autocorrelation-adjusted effective sample size N_eff
                  </div>
                </div>
                <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                  <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                          <th className="py-2 px-3 font-medium">Cave</th>
                          <th className="py-2 px-3 font-medium">IITM Region</th>
                          <th className="py-2 px-3 font-medium text-right">Smooth</th>
                          <th className="py-2 px-3 font-medium">Overlap (n)</th>
                          <th className="py-2 px-3 font-medium text-right">Pearson r (M_z)</th>
                          <th className="py-2 px-3 font-medium text-right">Spearman ρ</th>
                          <th className="py-2 px-3 font-medium text-right">N_eff / p</th>
                          <th className="py-2 px-3 font-medium">Interpretation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {paleoCalibSmoothed.map((c) => (
                          <tr
                            key={`${c.cave}-${c.region_code}-${c.smoothing_yr}`}
                            className="hover:bg-[var(--bg-surface-hover)]"
                          >
                            <td className="py-1.5 px-3 font-sans font-medium text-[var(--ink-primary)] whitespace-nowrap">
                              {c.cave}
                            </td>
                            <td className="py-1.5 px-3 whitespace-nowrap">
                              <span className="font-semibold text-[var(--accent-teal)] mr-1">
                                {c.region_code}
                              </span>
                              <span className="font-sans text-[var(--ink-secondary)]">
                                {c.region_label}
                              </span>
                            </td>
                            <td className="py-1.5 px-3 text-right text-[var(--ink-muted)]">
                              {c.smoothing_yr} yr
                            </td>
                            <td className="py-1.5 px-3 whitespace-nowrap text-[var(--ink-secondary)]">
                              {c.overlap_span} ({c.n_years})
                            </td>
                            <td
                              className={`py-1.5 px-3 text-right font-semibold ${
                                c.pearson_r_moisture >= 0.3
                                  ? 'text-[var(--accent-teal)]'
                                  : c.pearson_r_moisture <= -0.3
                                    ? 'text-[var(--accent-amber)]'
                                    : 'text-[var(--ink-body)]'
                              }`}
                            >
                              {c.pearson_r_moisture >= 0 ? '+' : ''}
                              {c.pearson_r_moisture.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-[var(--ink-body)]">
                              {c.spearman_rho_moisture >= 0 ? '+' : ''}
                              {c.spearman_rho_moisture.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right whitespace-nowrap text-[var(--ink-muted)]">
                              {c.n_eff.toFixed(1)} / {c.p_neff.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 font-sans text-[11px] text-[var(--ink-secondary)]">
                              {c.interpretation}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 3C. Pre-Instrumental Long-Horizon Astronomical Verification */}
            {paleoPreinstAstroTests.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">
                      3C. Pre-Instrumental Long-Horizon Astronomical Verification (Mawmluh 1081–1906 CE &amp; Sahiya 500–2006 CE)
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)]">
                      7 astronomical cycles (5 multi-year outer-planet / 60-yr cycles testable under U/Th σ₁ + 2 fast negative controls) tested with 1,000-rep circular shift, 10-yr block bootstrap, 200-rep U/Th age jitter &amp; BH-FDR
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadPaleoPreinstCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                    <span>Pre-Inst Tests CSV</span>
                  </button>
                </div>
                <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                          <th className="py-2 px-3 font-medium">Cave (Span)</th>
                          <th className="py-2 px-3 font-medium">Rule &amp; Cycle</th>
                          <th className="py-2 px-3 font-medium">U/Th Testability</th>
                          <th className="py-2 px-3 font-medium text-right">r_ann / r_5yr</th>
                          <th className="py-2 px-3 font-medium text-right">p_neff / Perm p</th>
                          <th className="py-2 px-3 font-medium text-right">Jitter %</th>
                          <th className="py-2 px-3 font-medium text-right">BH-FDR q</th>
                          <th className="py-2 px-3 font-medium">Verdict</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                        {paleoPreinstAstroTests.map((pt) => (
                          <tr
                            key={`${pt.cave}-${pt.rule_id}`}
                            className="hover:bg-[var(--bg-surface-hover)]"
                          >
                            <td className="py-2 px-3 whitespace-nowrap">
                              <div className="font-sans font-medium text-[var(--ink-primary)]">
                                {pt.cave}
                              </div>
                              <div className="text-[10.5px] text-[var(--ink-muted)]">
                                {pt.span} (n={pt.n_years})
                              </div>
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-[var(--ink-primary)]">
                                {pt.rule_id}{' '}
                                <span className="font-sans font-normal text-[var(--ink-body)]">
                                  · {pt.rule_label}
                                </span>
                              </div>
                              <div className="text-[10.5px] text-[var(--ink-muted)]">
                                {pt.cycle_period} · Claim: {pt.claimed_direction}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-sans text-[11px] text-[var(--ink-secondary)]">
                              {pt.uth_testability}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-body)]">
                              {pt.r_annual >= 0 ? '+' : ''}
                              {pt.r_annual.toFixed(3)} /{' '}
                              {pt.r_5yr_smooth >= 0 ? '+' : ''}
                              {pt.r_5yr_smooth.toFixed(3)}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-secondary)]">
                              {pt.p_neff_5yr.toFixed(3)} / {pt.perm_p_annual.toFixed(3)}
                            </td>
                            <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                              {pt.age_jitter_sig_pct.toFixed(1)}%
                            </td>
                            <td className="py-2 px-3 text-right font-semibold text-[var(--accent-amber)]">
                              {pt.bh_fdr_q.toFixed(4)}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span
                                className={`inline-block rounded border px-2 py-0.5 text-[11px] font-mono ${verdictBadge(
                                  pt.verdict as JyotisaRuleReportRow['verdict'],
                                )}`}
                              >
                                {pt.verdict}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <NoticeBox variant="info">
                  <span className="font-semibold text-[var(--ink-primary)]">
                    Pre-Instrumental Paleoclimate Verdict (b — Computed here across 826 yrs Mawmluh &amp; 1,507 yrs Sahiya):
                  </span>{' '}
                  <strong>
                    {paleoPreinstAstroTests.filter((t) => t.verdict === 'supported').length} /{' '}
                    {paleoPreinstAstroTests.length}
                  </strong>{' '}
                  long-horizon astronomical rules are supported. Even for slow outer-planet cycles whose dwell times
                  exceed speleothem U/Th age uncertainty (Saturn 29.46 yr, Jupiter–Saturn 19.86 yr, Jupiter 11.86 yr,
                  60-yr Saṃvatsara), all annual correlations stay within{' '}
                  <span className="font-mono">|r| ≤ 0.072</span>, zero survive BH-FDR (min{' '}
                  <span className="font-mono">q = 0.772</span>), and U/Th age-jitter stability is{' '}
                  <span className="font-mono">0.0%</span>.
                </NoticeBox>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* STEP 1: AMBIGUITY REGISTER & DROPPED NON-ASTRONOMICAL SIGNALS */}
      <section className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
        <SectionHeading
          title="Step 1 — Formalised Rule Registry, Ambiguity Register & Dropped Non-Astronomical Log"
          subtitle="Ambiguous terms, reference-frame sensitivities, and non-astronomical clauses explicitly documented rather than silently resolved"
        />
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Rule ID / Source</th>
                  <th className="py-2.5 px-3 font-medium">
                    Epoch &amp; Drift (mid)
                  </th>
                  <th className="py-2.5 px-3 font-medium">
                    Machine-Testable Statement
                  </th>
                  <th className="py-2.5 px-3 font-medium">
                    Ambiguity Register
                  </th>
                  <th className="py-2.5 px-3 font-medium">
                    Dropped Non-Astro Signal
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {ruleReport.map((r) => (
                  <tr
                    key={r.rule_id}
                    className="hover:bg-[var(--bg-surface-hover)] align-top"
                  >
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[var(--ink-primary)]">
                        {r.rule_id}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)]">
                        {r.verse_ref}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono whitespace-nowrap">
                      <div className="text-[var(--ink-primary)]">
                        {r.epoch_range}
                      </div>
                      <div className="text-[11px] text-[var(--accent-teal)]">
                        Δλ {r.drift_deg_mid.toFixed(1)}° ({r.drift_days_mid.toFixed(1)}d)
                      </div>
                      <div className="text-[10px] text-[var(--ink-muted)]">
                        {r.epoch_provenance.startsWith('(a)')
                          ? '(a) In file'
                          : '(c) UNVERIFIED'}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-[var(--ink-body)] max-w-[260px]">
                      {r.formalised_condition} →{' '}
                      <span className="font-medium text-[var(--ink-primary)]">
                        {r.predicted_outcome}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-[var(--ink-secondary)] max-w-[260px]">
                      <span className="font-mono font-semibold text-[var(--ink-primary)]">
                        [{r.ambiguity_flag}]
                      </span>{' '}
                      {r.ambiguity_notes}
                    </td>
                    <td className="py-2 px-3 text-[var(--ink-muted)] max-w-[180px]">
                      {r.dropped_non_astro}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* STEP 6: LIMITATIONS & FALSIFICATION / STRENGTHENING CRITERIA */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-2.5 text-sm text-[var(--ink-body)] leading-relaxed">
        <div className="text-sm font-semibold text-[var(--ink-primary)]">
          Step 6 — Limitations &amp; What Would Falsify or Strengthen These Findings
        </div>
        <p>
          <strong>1. Spatial &amp; Daily Disaggregation Verified (8 IITM Regions 1813–2006 + IMD Indore Daily 2020–2024):</strong>{' '}
          Testing classical rules regionally across all 8 uploaded IITM longest instrumental series
          (AI, SPI, WPI, NWI, NEI, NCI, NMI, EPI; 160 locked held-out tests) confirms that the null
          result persists across every macro-region of India (0/160 supported; 7/160 weak vs. 8.0
          expected by chance). At daily gauge resolution in Indore District (IMD NDCQ-2026-08-096;
          610 JJAS days across 7 active stations, 2020–2024), 0/7 daily lunar nakṣatra, pakṣa, parvan,
          and weekday rules survive 7-day circular block bootstrap and circular-shift testing.
        </p>
        <p>
          <strong>2. Paleoclimate Context, Kerala Onset &amp; Modern IMD Residual Correction Verified:</strong>{' '}
          All core empirical datasets are now integrated. 13 NOAA/SISALv3 speleothem δ¹⁸O files
          (Sahiya Cave 3756 BCE–2006 CE &amp; Mawmluh Cave 1081–1906 CE) document multi-centennial
          background climate non-stationarity and yield <strong>0/14 supported</strong> long-horizon
          pre-instrumental tests. Official Kerala onset dates (1870–2026) verify Formula D{' '}
          <code className="font-mono">onset_error_days</code> (IMD 6-predictor operational MAE{' '}
          <span className="font-mono">2.77 d</span>, <span className="font-mono">90.9%</span> within ±4 d
          vs. <strong>0/8 supported</strong> classical rules, MAE <span className="font-mono">4.35–4.68 d</span>).
          Official IMD All-India JJAS LRF forecasts (1988–2026; 2021–2026 MME MAE{' '}
          <span className="font-mono">2.27% LPA</span>, <span className="font-mono">r = +0.987</span>) show{' '}
          <strong>0/18 significant</strong> traditional residual-correction rules — and adding classical
          indicators to IMD rainfall forecasts degrades OOS RMSE (<span className="font-mono">8.05% → 8.85–9.50% LPA</span>).
        </p>
        <p>
          <strong>3. Evidence Threshold to Overturn the Null Result:</strong> To move
          any rule from <em>not supported / weak</em> to <em>supported</em> requires
          locked held-out <span className="font-mono">HSS &gt; +0.15</span> with a
          10,000-rep circular block-bootstrap 95% CI strictly above 0, BH-FDR{' '}
          <span className="font-mono">q &lt; 0.05</span> across the full search space{' '}
          <span className="font-mono">m</span>, positive probabilistic skill (
          <span className="font-mono">BSS &gt; 0</span>), or a statistically significant OOS
          reduction in modern IMD MME residuals (<span className="font-mono">paired p &lt; 0.05</span>,{' '}
          <span className="font-mono">BH-FDR q &lt; 0.05</span>).
        </p>
      </section>
    </div>
  );
}
