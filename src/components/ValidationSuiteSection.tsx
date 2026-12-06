import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { ResidualAcfChart, ResidualTimelineChart } from './Charts';
import { KpiCard, NoticeBox, SectionHeading } from './UiPrimitives';
import type {
  AstroFeatureRecord,
  BlockBootstrapRuleRow,
  Holdout8020Row,
  RainfallRecord,
  ResidualAcfRow,
  RollingCvRow,
} from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import { regionName, t, type Language, type RegionName } from '../data/translations';
import {
  OPERATIONALIZED_RULES,
  runInteractiveBlockBootstrapRule,
  runInteractiveHoldout,
  runInteractiveRollingCV,
} from '../data/validationMath';

const DIAGNOSTIC_MODELS = [
  'Climatology',
  'Naïve Persistence',
  'Ridge ML',
  'Astro-Only Ridge',
  'Ridge + Astro Hybrid',
  'RF + Astro Hybrid',
  'Ridge + Random Control',
] as const;

export function ValidationSuiteSection({
  rainfall,
  astroFeatures,
  rollingCv,
  holdout8020,
  residualsAcf,
  blockBootstrapRules,
  region,
  lang,
}: {
  rainfall: RainfallRecord[];
  astroFeatures: AstroFeatureRecord[];
  rollingCv: RollingCvRow[];
  holdout8020: Holdout8020Row[];
  residualsAcf: ResidualAcfRow[];
  blockBootstrapRules: BlockBootstrapRuleRow[];
  region: RegionName;
  lang: Language;
}) {
  // 01. Rolling-Origin CV state
  const [cvMode, setCvMode] = useState<'expanding' | 'sliding'>('expanding');
  const [slidingWidth, setSlidingWidth] = useState<30 | 40 | 50 | 60>(50);

  // 02. Chronological Holdout split ratio state
  const [trainSplitPct, setTrainSplitPct] = useState<70 | 75 | 80 | 85>(80);

  // 03. Interactive Regional Rule Block-Bootstrap state
  const [bootRuleId, setBootRuleId] = useState<string>(
    OPERATIONALIZED_RULES[0].ruleId,
  );
  const [bootBlockLen, setBootBlockLen] = useState<3 | 5 | 7>(5);

  // 05. Residual Diagnostics model selector
  const [diagModel, setDiagModel] = useState<string>('Ridge + Astro Hybrid');

  // --- Derived 01: Rolling-Origin CV ---
  const precomputedRollingRows = useMemo(() => {
    const schemeName =
      cvMode === 'expanding' ? 'Expanding Window' : 'Sliding Window (50 yr)';
    return rollingCv.filter(
      (r) => r.region === region && r.scheme === schemeName,
    );
  }, [rollingCv, region, cvMode]);

  const useLiveSliding = cvMode === 'sliding' && slidingWidth !== 50;

  const liveRolling = useMemo(() => {
    return runInteractiveRollingCV(
      rainfall,
      astroFeatures,
      region,
      cvMode,
      slidingWidth,
    );
  }, [rainfall, astroFeatures, region, cvMode, slidingWidth]);

  // --- Derived 02: Holdout Split ---
  const precomputed8020Rows = useMemo(
    () => holdout8020.filter((r) => r.region === region),
    [holdout8020, region],
  );

  const liveHoldout = useMemo(() => {
    if (trainSplitPct === 80) return null;
    return runInteractiveHoldout(rainfall, astroFeatures, region, trainSplitPct);
  }, [rainfall, astroFeatures, region, trainSplitPct]);

  // --- Derived 03: Block Bootstrap ---
  const expandingBootstrapRows = useMemo(
    () =>
      rollingCv.filter(
        (r) => r.region === region && r.scheme === 'Expanding Window',
      ),
    [rollingCv, region],
  );

  const liveRuleBootstrap = useMemo(
    () =>
      runInteractiveBlockBootstrapRule(
        rainfall,
        astroFeatures,
        region,
        bootRuleId,
        bootBlockLen,
        2500,
      ),
    [rainfall, astroFeatures, region, bootRuleId, bootBlockLen],
  );

  // --- Derived 04: Benchmark Backtest rows (use Expanding Window 51-yr CV as primary benchmark) ---
  const benchmarkRows = expandingBootstrapRows;

  // --- Derived 05: Residual Diagnostics ---
  const selectedDiagSummary = useMemo(
    () =>
      expandingBootstrapRows.find((r) => r.model === diagModel) ??
      expandingBootstrapRows[0],
    [expandingBootstrapRows, diagModel],
  );

  const selectedAcfPoints = useMemo(
    () =>
      residualsAcf
        .filter((r) => r.region === region && r.model === diagModel)
        .sort((a, b) => a.lag - b.lag),
    [residualsAcf, region, diagModel],
  );

  const liveResidualTimeline = useMemo(() => {
    const match = liveRolling.results.find((r) => r.model === diagModel);
    if (match) return match.residualsByYear;
    // Fallback to Ridge + Astro Hybrid timeline if RF/Random Control selected
    return (
      liveRolling.results.find((r) => r.model === 'Ridge + Astro Hybrid')
        ?.residualsByYear ?? []
    );
  }, [liveRolling, diagModel]);

  // Top summary KPIs for the selected region
  const bestExpanding = useMemo(() => {
    if (expandingBootstrapRows.length === 0) return null;
    return [...expandingBootstrapRows].sort((a, b) => a.rmse_mm - b.rmse_mm)[0];
  }, [expandingBootstrapRows]);

  const hybridExpanding = useMemo(
    () =>
      expandingBootstrapRows.find((r) => r.model === 'Ridge + Astro Hybrid'),
    [expandingBootstrapRows],
  );

  const naiveExpanding = useMemo(
    () => expandingBootstrapRows.find((r) => r.model === 'Naïve Persistence'),
    [expandingBootstrapRows],
  );

  const rulesBootSigCount = useMemo(
    () => blockBootstrapRules.filter((r) => r.block_boot_fdr_q < 0.05).length,
    [blockBootstrapRules],
  );

  // CSV downloads
  const slug = region.toLowerCase().replace(/\s+/g, '_');

  const handleDownloadRollingCsv = () => {
    if (useLiveSliding) {
      const headers = [
        'region',
        'scheme',
        'model',
        'test_window',
        'n_test_years',
        'mae_mm',
        'rmse_mm',
        'mape_pct',
        'skill_vs_naive_pct',
        'skill_vs_clim_pct',
        'beats_naive',
        'beats_clim',
        'lb_q5',
        'lb_p5',
        'lb_q10',
        'lb_p10',
        'white_noise_verdict',
      ];
      const csv = toCsvString(
        headers,
        liveRolling.results.map((r) => ({
          region,
          scheme: `Sliding Window (${slidingWidth} yr)`,
          model: r.model,
          test_window: liveRolling.testWindow,
          n_test_years: liveRolling.nTest,
          mae_mm: r.mae_mm,
          rmse_mm: r.rmse_mm,
          mape_pct: r.mape_pct,
          skill_vs_naive_pct: r.skill_vs_naive_pct,
          skill_vs_clim_pct: r.skill_vs_clim_pct,
          beats_naive: r.beats_naive ? 'Yes' : 'No',
          beats_clim: r.beats_clim ? 'Yes' : 'No',
          lb_q5: r.diagnostics.lb_q5,
          lb_p5: r.diagnostics.lb_p5,
          lb_q10: r.diagnostics.lb_q10,
          lb_p10: r.diagnostics.lb_p10,
          white_noise_verdict: r.diagnostics.white_noise_verdict,
        })),
      );
      downloadTextFile(
        csv,
        `rolling_cv_sliding_${slidingWidth}yr_${slug}.csv`,
        'text/csv;charset=utf-8',
        true,
      );
      return;
    }
    const headers = Object.keys(precomputedRollingRows[0] ?? {});
    const csv = toCsvString(
      headers,
      precomputedRollingRows.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      `rolling_origin_cv_${cvMode}_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadHoldoutCsv = () => {
    if (trainSplitPct === 80 && precomputed8020Rows.length > 0) {
      const headers = Object.keys(precomputed8020Rows[0]);
      const csv = toCsvString(
        headers,
        precomputed8020Rows.map((r) => ({ ...r })),
      );
      downloadTextFile(
        csv,
        `holdout_80_20_${slug}.csv`,
        'text/csv;charset=utf-8',
        true,
      );
      return;
    }
    if (!liveHoldout) return;
    const headers = [
      'region',
      'model',
      'train_window',
      'test_window',
      'n_train',
      'n_test',
      'mae_mm',
      'rmse_mm',
      'mape_pct',
      'skill_vs_naive_pct',
      'skill_vs_clim_pct',
      'beats_naive',
      'beats_clim',
      'lb_q5',
      'lb_p5',
      'white_noise_verdict',
    ];
    const csv = toCsvString(
      headers,
      liveHoldout.results.map((r) => ({
        region,
        model: r.model,
        train_window: liveHoldout.trainWindow,
        test_window: liveHoldout.testWindow,
        n_train: liveHoldout.nTrain,
        n_test: liveHoldout.nTest,
        mae_mm: r.mae_mm,
        rmse_mm: r.rmse_mm,
        mape_pct: r.mape_pct,
        skill_vs_naive_pct: r.skill_vs_naive_pct,
        skill_vs_clim_pct: r.skill_vs_clim_pct,
        beats_naive: r.beats_naive ? 'Yes' : 'No',
        beats_clim: r.beats_clim ? 'Yes' : 'No',
        lb_q5: r.diagnostics.lb_q5,
        lb_p5: r.diagnostics.lb_p5,
        white_noise_verdict: r.diagnostics.white_noise_verdict,
      })),
    );
    downloadTextFile(
      csv,
      `holdout_${trainSplitPct}_${100 - trainSplitPct}_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadBlockBootRulesCsv = () => {
    if (blockBootstrapRules.length === 0) return;
    const headers = Object.keys(blockBootstrapRules[0]);
    const csv = toCsvString(
      headers,
      blockBootstrapRules.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'block_bootstrap_5000_rules_L5_all_india.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadAcfCsv = () => {
    const regionAcf = residualsAcf.filter((r) => r.region === region);
    if (regionAcf.length === 0) return;
    const headers = Object.keys(regionAcf[0]);
    const csv = toCsvString(
      headers,
      regionAcf.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      `ljung_box_residuals_acf_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  return (
    <div className="space-y-8">
      <NoticeBox variant="info">{t(lang, 'val_suite_intro')}</NoticeBox>

      {/* Top 4 Validation KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="Best Expanding CV RMSE"
          value={bestExpanding ? bestExpanding.rmse_mm.toFixed(1) : '—'}
          unit="mm"
          footnote={`${bestExpanding?.model ?? '—'} · 1966–2016 (51 yrs)`}
          tone="teal"
        />
        <KpiCard
          label="Hybrid Skill vs. Naïve"
          value={
            hybridExpanding
              ? `${hybridExpanding.skill_vs_naive_pct >= 0 ? '+' : ''}${hybridExpanding.skill_vs_naive_pct.toFixed(1)}%`
              : '—'
          }
          footnote={
            hybridExpanding
              ? `vs Clim: ${hybridExpanding.skill_vs_clim_pct >= 0 ? '+' : ''}${hybridExpanding.skill_vs_clim_pct.toFixed(1)}%`
              : '—'
          }
          tone={
            hybridExpanding && hybridExpanding.skill_vs_clim_pct > 0
              ? 'teal'
              : 'amber'
          }
        />
        <KpiCard
          label="Block-Bootstrap Rules (5k)"
          value={`${rulesBootSigCount} / ${blockBootstrapRules.length}`}
          footnote="FDR-significant · L = 5 yr circular blocks"
          tone="amber"
        />
        <KpiCard
          label="Ljung-Box White Noise"
          value={
            hybridExpanding
              ? `p = ${hybridExpanding.lb_p5.toFixed(3)}`
              : '—'
          }
          footnote={
            naiveExpanding
              ? `Naïve Pers. p(5) = ${naiveExpanding.lb_p5.toFixed(4)}`
              : 'Q(5) residual check'
          }
          tone={
            hybridExpanding && hybridExpanding.lb_p5 >= 0.05 ? 'teal' : 'red'
          }
        />
      </div>

      {/* ===================================================================== */}
      {/* 01 · TIME SERIES CROSS-VALIDATION (ROLLING ORIGIN)                     */}
      {/* ===================================================================== */}
      <section>
        <SectionHeading
          title={t(lang, 'val_sec1_title')}
          subtitle={
            cvMode === 'expanding'
              ? `Expanding origin: train on 1874..t−1 → test 1-step ahead on t (51 out-of-sample years: 1966–2016) · ${regionName(lang, region)}`
              : `Sliding origin: fixed ${slidingWidth}-year moving window (t−${slidingWidth}..t−1 → t across 1966–2016) · ${regionName(lang, region)}`
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCvMode('expanding')}
                  className={`px-2.5 py-1 rounded font-medium transition-colors ${
                    cvMode === 'expanding'
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Expanding Window
                </button>
                <button
                  type="button"
                  onClick={() => setCvMode('sliding')}
                  className={`px-2.5 py-1 rounded font-medium transition-colors ${
                    cvMode === 'sliding'
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Sliding Window
                </button>
              </div>

              {cvMode === 'sliding' && (
                <div className="inline-flex items-center gap-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-mono">
                  <span className="text-[var(--ink-muted)] mr-1">W:</span>
                  {([30, 40, 50, 60] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setSlidingWidth(w)}
                      className={`px-1.5 py-0.5 rounded transition-colors ${
                        slidingWidth === w
                          ? 'bg-[var(--accent-teal)] text-white font-semibold'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      {w}y
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleDownloadRollingCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>CSV</span>
              </button>
            </div>
          }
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
                    RMSE (mm)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    MAPE (%)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Skill vs Naïve
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Skill vs Clim
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    LB Q(5) / p
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {useLiveSliding
                  ? [...liveRolling.results]
                      .sort((a, b) => a.rmse_mm - b.rmse_mm)
                      .map((row, idx) => (
                        <tr
                          key={row.model}
                          className={
                            idx === 0
                              ? 'bg-[var(--bg-surface-active)]'
                              : 'hover:bg-[var(--bg-surface-hover)]'
                          }
                        >
                          <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                            {row.model}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {row.mae_mm.toFixed(2)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              idx === 0
                                ? 'text-[var(--accent-teal)] font-semibold'
                                : 'text-[var(--ink-body)]'
                            }`}
                          >
                            {row.rmse_mm.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {row.mape_pct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              row.skill_vs_naive_pct > 0
                                ? 'text-[var(--accent-teal)]'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {row.skill_vs_naive_pct >= 0 ? '+' : ''}
                            {row.skill_vs_naive_pct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              row.skill_vs_clim_pct > 0
                                ? 'text-[var(--accent-teal)]'
                                : row.skill_vs_clim_pct < 0
                                  ? 'text-[var(--accent-red)]'
                                  : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {row.skill_vs_clim_pct >= 0 ? '+' : ''}
                            {row.skill_vs_clim_pct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                            {row.diagnostics.lb_q5.toFixed(2)}{' '}
                            <span
                              className={
                                row.diagnostics.lb_p5 < 0.05
                                  ? 'text-[var(--accent-red)] font-semibold'
                                  : 'text-[var(--ink-muted)]'
                              }
                            >
                              (p={row.diagnostics.lb_p5.toFixed(3)})
                            </span>
                          </td>
                        </tr>
                      ))
                  : [...precomputedRollingRows]
                      .sort((a, b) => a.rmse_mm - b.rmse_mm)
                      .map((row, idx) => (
                        <tr
                          key={row.model}
                          className={
                            idx === 0
                              ? 'bg-[var(--bg-surface-active)]'
                              : 'hover:bg-[var(--bg-surface-hover)]'
                          }
                        >
                          <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                            {row.model}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {row.mae_mm.toFixed(2)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              idx === 0
                                ? 'text-[var(--accent-teal)] font-semibold'
                                : 'text-[var(--ink-body)]'
                            }`}
                          >
                            {row.rmse_mm.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {row.mape_pct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              row.skill_vs_naive_pct > 0
                                ? 'text-[var(--accent-teal)]'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {row.skill_vs_naive_pct >= 0 ? '+' : ''}
                            {row.skill_vs_naive_pct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              row.skill_vs_clim_pct > 0
                                ? 'text-[var(--accent-teal)]'
                                : row.skill_vs_clim_pct < 0
                                  ? 'text-[var(--accent-red)]'
                                  : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {row.skill_vs_clim_pct >= 0 ? '+' : ''}
                            {row.skill_vs_clim_pct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                            {row.lb_q5.toFixed(2)}{' '}
                            <span
                              className={
                                row.lb_p5 < 0.05
                                  ? 'text-[var(--accent-red)] font-semibold'
                                  : 'text-[var(--ink-muted)]'
                              }
                            >
                              (p={row.lb_p5.toFixed(3)})
                            </span>
                          </td>
                        </tr>
                      ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-muted)] leading-relaxed">
          {useLiveSliding
            ? `Live browser calculation for W = ${slidingWidth}-year sliding window (exact Ridge & benchmark models). Switch to W = 50y or Expanding Window to also include the pre-computed 60-tree RF + Astro Hybrid and 10-seed Random Control.`
            : `All 7 models evaluated strictly step-by-step across 51 chronological origins (1966–2016) with zero future-year leakage.`}
        </p>
      </section>

      {/* ===================================================================== */}
      {/* 02 · OUT-OF-SAMPLE CHRONOLOGICAL HOLDOUT (TRAIN–TEST SPLIT)           */}
      {/* ===================================================================== */}
      <section className="pt-5 border-t border-[var(--border-subtle)]">
        <SectionHeading
          title={t(lang, 'val_sec2_title')}
          subtitle={
            trainSplitPct === 80
              ? `Standard 80/20 chronological split: Train 1874–1987 (114 yrs) → Holdout 1988–2016 (29 yrs) · ${regionName(lang, region)}`
              : `Custom ${trainSplitPct}/${100 - trainSplitPct} split: Train ${liveHoldout?.trainWindow} (${liveHoldout?.nTrain} yrs) → Holdout ${liveHoldout?.testWindow} (${liveHoldout?.nTest} yrs) · ${regionName(lang, region)}`
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-mono">
                <span className="text-[var(--ink-muted)] mr-1">Split:</span>
                {([70, 75, 80, 85] as const).map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTrainSplitPct(pct)}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      trainSplitPct === pct
                        ? 'bg-[var(--accent-teal)] text-white font-semibold'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {pct}/{100 - pct}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleDownloadHoldoutCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>CSV</span>
              </button>
            </div>
          }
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
                    RMSE (mm)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    MAPE (%)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    SS vs Naïve
                  </th>
                  <th className="py-2.5 px-3 font-medium text-center">
                    Beats Naïve
                  </th>
                  <th className="py-2.5 px-3 font-medium text-center">
                    Beats Clim
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    LB p(5)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {trainSplitPct === 80
                  ? [...precomputed8020Rows]
                      .sort((a, b) => a.rmse_mm - b.rmse_mm)
                      .map((row, idx) => (
                        <tr
                          key={row.model}
                          className={
                            idx === 0
                              ? 'bg-[var(--bg-surface-active)]'
                              : 'hover:bg-[var(--bg-surface-hover)]'
                          }
                        >
                          <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                            {row.model}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {row.mae_mm.toFixed(2)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              idx === 0
                                ? 'text-[var(--accent-teal)] font-semibold'
                                : 'text-[var(--ink-body)]'
                            }`}
                          >
                            {row.rmse_mm.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {row.mape_pct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--accent-teal)]">
                            {row.skill_vs_naive_pct >= 0 ? '+' : ''}
                            {row.skill_vs_naive_pct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-xs">
                            <span
                              className={
                                row.beats_naive === 'Yes'
                                  ? 'text-[var(--accent-teal)] font-semibold'
                                  : 'text-[var(--ink-muted)]'
                              }
                            >
                              {row.beats_naive}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-xs">
                            <span
                              className={
                                row.beats_clim === 'Yes'
                                  ? 'text-[var(--accent-teal)] font-semibold'
                                  : 'text-[var(--accent-red)]'
                              }
                            >
                              {row.beats_clim}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                            {row.lb_p5.toFixed(4)}
                          </td>
                        </tr>
                      ))
                  : [...(liveHoldout?.results ?? [])]
                      .sort((a, b) => a.rmse_mm - b.rmse_mm)
                      .map((row, idx) => (
                        <tr
                          key={row.model}
                          className={
                            idx === 0
                              ? 'bg-[var(--bg-surface-active)]'
                              : 'hover:bg-[var(--bg-surface-hover)]'
                          }
                        >
                          <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                            {row.model}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {row.mae_mm.toFixed(2)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              idx === 0
                                ? 'text-[var(--accent-teal)] font-semibold'
                                : 'text-[var(--ink-body)]'
                            }`}
                          >
                            {row.rmse_mm.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                            {row.mape_pct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--accent-teal)]">
                            {row.skill_vs_naive_pct >= 0 ? '+' : ''}
                            {row.skill_vs_naive_pct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-xs">
                            <span
                              className={
                                row.beats_naive
                                  ? 'text-[var(--accent-teal)] font-semibold'
                                  : 'text-[var(--ink-muted)]'
                              }
                            >
                              {row.beats_naive ? 'Yes' : 'No'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-xs">
                            <span
                              className={
                                row.beats_clim
                                  ? 'text-[var(--accent-teal)] font-semibold'
                                  : 'text-[var(--accent-red)]'
                              }
                            >
                              {row.beats_clim ? 'Yes' : 'No'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                            {row.diagnostics.lb_p5.toFixed(4)}
                          </td>
                        </tr>
                      ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 03 · CIRCULAR BLOCK BOOTSTRAPPING (5,000 REPLICATIONS)                */}
      {/* ===================================================================== */}
      <section className="pt-5 border-t border-[var(--border-subtle)] space-y-5">
        <SectionHeading
          title={t(lang, 'val_sec3_title')}
          subtitle="Contiguous multi-year blocks resampled with wrap-around to preserve multi-year trends and monsoon clustering while estimating 95% confidence intervals and null p-values."
          action={
            <button
              type="button"
              onClick={handleDownloadBlockBootRulesCsv}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
              <span>16-Rule Block Bootstrap (CSV)</span>
            </button>
          }
        />

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left: Paired Model Error Difference Block Bootstrap */}
          <div className="xl:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]">
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                A. Model Error Stability vs. Climatology (5,000 reps · L = 5 yr
                blocks)
              </div>
              <div className="text-[11px] font-mono text-[var(--ink-muted)] mt-0.5">
                ΔMAE = MAE(model) − MAE(Climatology) on 1966–2016 Expanding CV ·
                Negative values beat Climatology
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-card)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    <th className="py-2 px-3 font-medium">Model</th>
                    <th className="py-2 px-3 font-medium text-right">
                      ΔMAE (mm)
                    </th>
                    <th className="py-2 px-3 font-medium text-right">
                      95% Block-Boot CI
                    </th>
                    <th className="py-2 px-3 font-medium text-right">
                      P(Beats Clim)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {expandingBootstrapRows
                    .filter((r) => r.model !== 'Climatology')
                    .map((row) => (
                      <tr
                        key={row.model}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-2 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                          {row.model}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums ${
                            row.boot_delta_mae_vs_clim_mm < 0
                              ? 'text-[var(--accent-teal)] font-semibold'
                              : 'text-[var(--accent-red)]'
                          }`}
                        >
                          {row.boot_delta_mae_vs_clim_mm >= 0 ? '+' : ''}
                          {row.boot_delta_mae_vs_clim_mm.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                          [{row.boot_ci_low_mm >= 0 ? '+' : ''}
                          {row.boot_ci_low_mm.toFixed(2)},{' '}
                          {row.boot_ci_high_mm >= 0 ? '+' : ''}
                          {row.boot_ci_high_mm.toFixed(2)}]
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                          {row.boot_prob_beats_clim_pct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Live Regional Rule Block-Bootstrap Tester */}
          <div className="xl:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-3.5">
            <div>
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                B. Interactive Traditional Rule Block-Bootstrap Tester
              </div>
              <div className="text-[11px] font-mono text-[var(--ink-muted)] mt-0.5">
                Test any pre-31-May classical formula on{' '}
                {regionName(lang, region)} (1871–2016, 2,500 live reps)
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="boot-rule-select"
                  className="block text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-1"
                >
                  Classical Astronomical Rule
                </label>
                <select
                  id="boot-rule-select"
                  value={bootRuleId}
                  onChange={(e) => setBootRuleId(e.target.value)}
                  className="w-full rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
                >
                  {OPERATIONALIZED_RULES.map((r) => (
                    <option key={r.ruleId} value={r.ruleId}>
                      {r.ruleId} ({r.claimed}) — {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  Circular Block Length (L)
                </span>
                <div className="inline-flex items-center gap-1">
                  {([3, 5, 7] as const).map((L) => (
                    <button
                      key={L}
                      type="button"
                      onClick={() => setBootBlockLen(L)}
                      className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors ${
                        bootBlockLen === L
                          ? 'bg-[var(--accent-teal)] border-[var(--accent-teal)] text-white font-semibold'
                          : 'bg-[var(--bg-inset)] border-[var(--border-card)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {L} yrs
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {liveRuleBootstrap && (
              <div className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-3 space-y-1.5 text-xs font-mono">
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">
                    Active / Inactive years:
                  </span>
                  <span className="text-[var(--ink-primary)] tabular-nums">
                    {liveRuleBootstrap.nActive} / {liveRuleBootstrap.nInactive}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">
                    Observed Δ anomaly:
                  </span>
                  <span className="text-[var(--ink-primary)] font-semibold tabular-nums">
                    {liveRuleBootstrap.obsDiffPct >= 0 ? '+' : ''}
                    {liveRuleBootstrap.obsDiffPct.toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">
                    95% Block-Boot CI (L={liveRuleBootstrap.blockLen}y):
                  </span>
                  <span className="text-[var(--ink-primary)] tabular-nums">
                    [{liveRuleBootstrap.ciLowPct >= 0 ? '+' : ''}
                    {liveRuleBootstrap.ciLowPct.toFixed(2)}%,{' '}
                    {liveRuleBootstrap.ciHighPct >= 0 ? '+' : ''}
                    {liveRuleBootstrap.ciHighPct.toFixed(2)}%]
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">
                    Block-preserving null p-value:
                  </span>
                  <span
                    className={
                      liveRuleBootstrap.blockNullPValue < 0.05
                        ? 'text-[var(--accent-teal)] font-semibold tabular-nums'
                        : 'text-[var(--accent-amber)] font-semibold tabular-nums'
                    }
                  >
                    p = {liveRuleBootstrap.blockNullPValue.toFixed(4)}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-[var(--border-subtle)] text-[11px] font-sans text-[var(--ink-secondary)]">
                  {liveRuleBootstrap.ciIncludesZero
                    ? '95% block-bootstrap CI spans 0% — effect is statistically indistinguishable from temporal chance.'
                    : '95% block-bootstrap CI excludes 0% in this single-region view (check multi-rule FDR before claiming significance).'}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 04 · BACKTESTING WITH BENCHMARK MODELS (NAÏVE & CLIMATOLOGY)          */}
      {/* ===================================================================== */}
      <section className="pt-5 border-t border-[var(--border-subtle)]">
        <SectionHeading
          title={t(lang, 'val_sec4_title')}
          subtitle={`Formal benchmark gate on 51-year Expanding Rolling-Origin CV (1966–2016) · Skill Score = (1 − RMSE_model / RMSE_benchmark) × 100% · ${regionName(lang, region)}`}
        />

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden mb-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Model</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    RMSE (mm)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    MAPE (%)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    SS vs. Naïve
                  </th>
                  <th className="py-2.5 px-3 font-medium text-center">
                    Beats Naïve?
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    SS vs. Clim
                  </th>
                  <th className="py-2.5 px-3 font-medium text-center">
                    Beats Clim?
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {[...benchmarkRows]
                  .sort((a, b) => a.rmse_mm - b.rmse_mm)
                  .map((row) => (
                    <tr
                      key={row.model}
                      className={
                        row.model === 'Climatology' ||
                        row.model === 'Naïve Persistence'
                          ? 'bg-[var(--bg-surface-alt)]/60'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }
                    >
                      <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                        {row.model}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {row.rmse_mm.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {row.mape_pct.toFixed(2)}%
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          row.skill_vs_naive_pct > 0
                            ? 'text-[var(--accent-teal)] font-semibold'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {row.skill_vs_naive_pct >= 0 ? '+' : ''}
                        {row.skill_vs_naive_pct.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-xs">
                        <span
                          className={
                            row.beats_naive === 'Yes'
                              ? 'text-[var(--accent-teal)] font-semibold'
                              : 'text-[var(--ink-muted)]'
                          }
                        >
                          {row.model === 'Naïve Persistence'
                            ? 'Baseline'
                            : row.beats_naive}
                        </span>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          row.skill_vs_clim_pct > 0
                            ? 'text-[var(--accent-teal)] font-semibold'
                            : row.skill_vs_clim_pct < 0
                              ? 'text-[var(--accent-red)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {row.skill_vs_clim_pct >= 0 ? '+' : ''}
                        {row.skill_vs_clim_pct.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-xs">
                        <span
                          className={
                            row.model === 'Climatology'
                              ? 'text-[var(--ink-muted)]'
                              : row.beats_clim === 'Yes'
                                ? 'text-[var(--accent-teal)] font-semibold'
                                : 'text-[var(--accent-red)]'
                          }
                        >
                          {row.model === 'Climatology'
                            ? 'Baseline'
                            : row.beats_clim}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        <NoticeBox variant="warning">
          <span className="font-semibold text-[var(--ink-primary)]">
            Benchmark interpretation:
          </span>{' '}
          All mean-reverting models strongly beat the{' '}
          <span className="font-semibold">Naïve Persistence</span> guess (
          <code>ŷ_t = y_(t−1)</code>, which adds ~40% extra RMSE on
          weakly-autocorrelated monsoon rainfall), but none consistently beats
          the simpler <span className="font-semibold">Climatology</span>{' '}
          benchmark — showing that adding the 16 pre-31-May classical
          astronomical indicators does not deliver net forecast skill over the
          historical mean.
        </NoticeBox>
      </section>

      {/* ===================================================================== */}
      {/* 05 · RESIDUAL DIAGNOSTICS (LJUNG-BOX TEST & ACF CORRELOGRAM)          */}
      {/* ===================================================================== */}
      <section className="pt-5 border-t border-[var(--border-subtle)] space-y-4">
        <SectionHeading
          title={t(lang, 'val_sec5_title')}
          subtitle={`Verify whether out-of-sample forecast errors (1966–2016 Expanding CV, n = 51) behave as random white noise using Ljung-Box Q(h) = n(n+2) Σ r_k²/(n−k) · ${regionName(lang, region)}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Residual diagnostics model"
                value={diagModel}
                onChange={(e) => setDiagModel(e.target.value)}
                className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
              >
                {DIAGNOSTIC_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleDownloadAcfCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>ACF CSV</span>
              </button>
            </div>
          }
        />

        {selectedDiagSummary && (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-3.5">
              <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Ljung-Box Q(5)
              </div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
                {selectedDiagSummary.lb_q5.toFixed(2)}
              </div>
              <div
                className={`text-xs font-mono tabular-nums ${
                  selectedDiagSummary.lb_p5 < 0.05
                    ? 'text-[var(--accent-red)] font-semibold'
                    : 'text-[var(--accent-teal)]'
                }`}
              >
                p = {selectedDiagSummary.lb_p5.toFixed(4)}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-3.5">
              <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Ljung-Box Q(10)
              </div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
                {selectedDiagSummary.lb_q10.toFixed(2)}
              </div>
              <div
                className={`text-xs font-mono tabular-nums ${
                  selectedDiagSummary.lb_p10 < 0.05
                    ? 'text-[var(--accent-red)] font-semibold'
                    : 'text-[var(--accent-teal)]'
                }`}
              >
                p = {selectedDiagSummary.lb_p10.toFixed(4)}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-3.5">
              <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Lag-1 ACF (r₁)
              </div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
                {selectedDiagSummary.lag1_acf >= 0 ? '+' : ''}
                {selectedDiagSummary.lag1_acf.toFixed(3)}
              </div>
              <div className="text-xs font-mono text-[var(--ink-muted)]">
                95% band ±0.274
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-3.5">
              <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Residual Bias / SD
              </div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
                {selectedDiagSummary.resid_bias_mm >= 0 ? '+' : ''}
                {selectedDiagSummary.resid_bias_mm.toFixed(1)}
              </div>
              <div className="text-xs font-mono text-[var(--ink-muted)] tabular-nums">
                SD = {selectedDiagSummary.resid_std_mm.toFixed(1)} mm
              </div>
            </div>

            <div className="col-span-2 lg:col-span-1 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-3.5">
              <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Diagnostic Verdict
              </div>
              <div
                className={`mt-1.5 text-sm font-semibold ${
                  selectedDiagSummary.white_noise_verdict.includes('White')
                    ? 'text-[var(--accent-teal)]'
                    : 'text-[var(--accent-red)]'
                }`}
              >
                {selectedDiagSummary.white_noise_verdict}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                H₀: uncorrelated errors
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div>
            <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-2">
              Residual ACF Correlogram (Lags 1–10) · {diagModel}
            </div>
            <ResidualAcfChart
              acfPoints={selectedAcfPoints.map((r) => ({
                lag: r.lag,
                acf: r.acf,
              }))}
              ciBound={selectedAcfPoints[0]?.ci_bound ?? 0.2745}
            />
          </div>

          <div>
            <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-2">
              Out-of-Sample Residual Series (y − ŷ, mm · 1966–2016)
            </div>
            <ResidualTimelineChart data={liveResidualTimeline} />
          </div>
        </div>
      </section>
    </div>
  );
}
