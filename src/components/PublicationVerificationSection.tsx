import React, { useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiCard, NoticeBox, SectionHeading } from './UiPrimitives';
import type { ImdRegionalTargetRow } from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';

interface PubTable1Row {
  hypothesis_id: string;
  tier: string;
  family: string;
  rule_label: string;
  target: string;
  window: string;
  n_years: number;
  pearson_r: number;
  spearman_rho: number;
  raw_p: number;
  detrended_r: number;
  detrended_block_boot_p: number;
  partial_r_ctrl_tier1: number;
  partial_p: number;
  bh_fdr_q_raw: number;
  bh_fdr_q_detrended: number;
  bh_fdr_q_partial: number;
  survives_q05: string;
  survives_q10: string;
  verdict: string;
}

interface PubTable2Row {
  window: string;
  model_config: string;
  model_label: string;
  algorithm: string;
  is_primary_row: string;
  n_test_years: number;
  train_cv_rmse_pct: number;
  pearson_r: number;
  rmse_pct: number;
  mae_pct: number;
  tercile_hit_rate_pct: number;
  hss: number;
  rpss: number;
  msess_vs_clim: number;
}

interface PubTable3Row {
  target_domain: string;
  span: string;
  n_train: number;
  n_test: number;
  top_physical_driver: string;
  phys_r_full: number;
  phys_q_fdr: number;
  top_tier2_itk: string;
  itk_r_full: number;
  top_astro_r_full: number;
  oos_phys_ridge_r: number;
  oos_phys_ridge_rmse: number;
  oos_astro_ridge_r: number;
  oos_astro_ridge_rmse: number;
  verdict: string;
}

interface PubCaseStudyRow {
  year: number;
  actual_jjas_pct_lpa: number;
  actual_category: string;
  june_pct_lpa_bs23: number;
  bs23_dry_first_round_signal: string;
  nino34_may: number;
  nino34_tend_may_djf: number;
  nino34_jjas: number;
  soi_may: number;
  dmi_may: number;
  eqwin_may: number;
  mayur_ante_cooling_anom_c: number;
  mayur_signal: string;
  imd_stage1_apr_pct: number;
  imd_stage2_mayjun_pct: number;
  model_b_astro_pct: number;
  model_c_phys_pct: number;
  model_d_phys_itk_pct: number;
  model_d_plus_jun_pct: number;
  kerala_onset_anom_d: number;
  diagnostic_summary: string;
}

interface IndoreCrossValRow {
  year: number;
  valid_full_season_gauges: number;
  excluded_stations: string;
  indore_jjas_mm: number | null;
  indore_mam_mm: number;
  indore_jul_aug_break_3d: number | null;
  central_india_grid_jjas_mm: number | null;
  central_india_grid_pct_lpa: number | null;
  wmp_era5_mam_t2m_c: number;
  wmp_era5_mam_rh_pct: number;
  wmp_era5_mam_cape_jkg: number;
  wmp_era5_mam_sw_pct: number;
}

interface PubSummary {
  generated_at: string;
  methodology: {
    full_span: string;
    train_split: string;
    holdout_split: string;
    imd_mme_subperiod: string;
    antecedent_window: string;
    tercile_thresholds: string;
    train_clim_mean_pct_lpa: number;
    train_clim_sd_pct_lpa: number;
    break_spell_note: string;
  };
  tier_counts: {
    total_hypotheses: number;
    tier1_pass_q05: number;
    tier2_pass_q05: number;
    tier2_pass_q10: number;
    tier3_pass_q05: number;
    tier3_pass_q10: number;
  };
  indore_audit: {
    total_station_files: number;
    valid_stations: number;
    excluded_empty: string;
    excluded_partial_2023_jjas: string;
    corr_indore_vs_central_india_grid_2020_2024: number;
    corr_indore_vs_wmp_era5_mam_rh: number;
    corr_indore_vs_wmp_era5_mam_t2m: number;
    corr_indore_vs_indore_jul_aug_break_days: number;
    annual_cross_validation: IndoreCrossValRow[];
  };
}

function parseCsv<T>(text: string): T[] {
  return Papa.parse<T>(text, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  }).data;
}

const fmtSigned = (v: number, digits = 3) =>
  Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(digits)}` : '—';

const fmtRegionLabel = (code: string) =>
  code.replace(/_/g, ' ').replace('East Northeast', 'East & Northeast');

export function PublicationVerificationSection({
  imdRegionalTargets = [],
}: {
  imdRegionalTargets?: ImdRegionalTargetRow[];
}) {
  const [table1, setTable1] = useState<PubTable1Row[]>([]);
  const [table2, setTable2] = useState<PubTable2Row[]>([]);
  const [table3, setTable3] = useState<PubTable3Row[]>([]);
  const [caseStudies, setCaseStudies] = useState<PubCaseStudyRow[]>([]);
  const [summary, setSummary] = useState<PubSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tierFilter, setTierFilter] = useState<'all' | 'Tier 1' | 'Tier 2' | 'Tier 3'>('all');
  const [ablationWindow, setAblationWindow] = useState<'2017' | '2021'>('2017');
  const [showAllAlgos, setShowAllAlgos] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/assets/aistudio/pub_verification_table1_hypotheses.csv').then((r) => r.text()),
      fetch('/assets/aistudio/pub_verification_table2_ablation.csv').then((r) => r.text()),
      fetch('/assets/aistudio/pub_verification_table3_regional.csv').then((r) => r.text()),
      fetch('/assets/aistudio/pub_verification_case_studies_2020_2026.csv').then((r) => r.text()),
      fetch('/assets/aistudio/pub_verification_summary.json').then((r) => r.json()),
    ])
      .then(([t1, t2, t3, cs, sum]) => {
        if (!active) return;
        setTable1(parseCsv<PubTable1Row>(t1));
        setTable2(parseCsv<PubTable2Row>(t2));
        setTable3(parseCsv<PubTable3Row>(t3));
        setCaseStudies(parseCsv<PubCaseStudyRow>(cs));
        setSummary(sum as PubSummary);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load publication verification report.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredTable1 = useMemo(() => {
    if (tierFilter === 'all') return table1;
    return table1.filter((r) => String(r.tier).startsWith(tierFilter));
  }, [table1, tierFilter]);

  const filteredTable2 = useMemo(() => {
    const winKey = ablationWindow === '2017' ? 'Holdout 2017' : 'IMD MME Sub-Period';
    return table2.filter(
      (r) =>
        String(r.window).startsWith(winKey) &&
        (showAllAlgos || r.is_primary_row === 'Primary'),
    );
  }, [table2, ablationWindow, showAllAlgos]);

  const modelC2017 = useMemo(
    () =>
      table2.find(
        (r) =>
          String(r.window).startsWith('Holdout 2017') &&
          r.model_config === 'Model C' &&
          r.is_primary_row === 'Primary',
      ),
    [table2],
  );
  const modelB2017 = useMemo(
    () =>
      table2.find(
        (r) =>
          String(r.window).startsWith('Holdout 2017') &&
          r.model_config === 'Model B' &&
          r.is_primary_row === 'Primary',
      ),
    [table2],
  );
  const modelE2021 = useMemo(
    () =>
      table2.find(
        (r) =>
          String(r.window).startsWith('IMD MME Sub-Period') &&
          r.model_config === 'Model E (Stage 2)',
      ),
    [table2],
  );

  const handleDownloadCsv = (filename: string, rows: object[]) => {
    if (!rows.length) return;
    const headers = Object.keys(rows[0]);
    const csv = toCsvString(
      headers,
      rows.map((r) => ({ ...(r as Record<string, unknown>) })),
    );
    downloadTextFile(csv, filename, 'text/csv;charset=utf-8', true);
  };

  if (loading) {
    return (
      <div className="p-6 text-xs font-mono text-[var(--ink-muted)] bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg">
        Loading 5-stage publication verification &amp; holdout ablation report (1951–2026)…
      </div>
    );
  }

  if (error || !summary) {
    return (
      <NoticeBox variant="warning">
        {error ?? 'Publication verification artifacts are unavailable.'}
      </NoticeBox>
    );
  }

  return (
    <div className="space-y-8">
      <NoticeBox variant="info">
        <span className="font-semibold text-[var(--ink-primary)]">
          Stage 1 · Leak-Free Experimental Protocol ({summary.methodology.full_span}):
        </span>{' '}
        Strictly pre-monsoon predictors (<strong>{summary.methodology.antecedent_window}</strong>),
        training climatology &amp; tercile base rates fit solely on{' '}
        <strong>{summary.methodology.train_split}</strong> (mean{' '}
        <span className="font-mono">{summary.methodology.train_clim_mean_pct_lpa.toFixed(2)}% LPA</span>,
        SD <span className="font-mono">{summary.methodology.train_clim_sd_pct_lpa.toFixed(2)}%</span>),
        evaluated strictly out-of-sample on{' '}
        <strong>{summary.methodology.holdout_split}</strong> and the{' '}
        <strong>{summary.methodology.imd_mme_subperiod}</strong> IMD MME sub-period. All uploaded
        IMD 1901–2026 onset, 1988–2026 Stage 1 &amp; Stage 2 LRF, and 2025–2026 regional targets are
        integrated with zero imputation of empty <code>MANPUR(TAPPA)</code> or partial 2023{' '}
        <code>HATOD</code> records.
      </NoticeBox>

      {/* Headline KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="BH-FDR Survivors (q < 0.05)"
          value={`${summary.tier_counts.tier1_pass_q05} / ${summary.tier_counts.tier2_pass_q05} / ${summary.tier_counts.tier3_pass_q05}`}
          footnote="Tier 1 Phys · Tier 2 ITK · Tier 3 Astro (0/12)"
          tone="teal"
        />
        <KpiCard
          label="Model C · Physical OOS (2017–2026)"
          value={modelC2017 ? fmtSigned(modelC2017.pearson_r) : '—'}
          unit="r"
          footnote={
            modelC2017
              ? `RMSE ${modelC2017.rmse_pct.toFixed(2)}% · HSS ${fmtSigned(modelC2017.hss)} · RPSS ${fmtSigned(modelC2017.rpss)}`
              : ''
          }
          tone="blue"
        />
        <KpiCard
          label="Model B · Astro OOS (2017–2026)"
          value={modelB2017 ? fmtSigned(modelB2017.pearson_r) : '—'}
          unit="r"
          footnote={
            modelB2017
              ? `RMSE ${modelB2017.rmse_pct.toFixed(2)}% · RPSS ${fmtSigned(modelB2017.rpss)} (worse than clim)`
              : ''
          }
          tone="red"
        />
        <KpiCard
          label="Model E · IMD MME Stage 2 (2021–2026)"
          value={modelE2021 ? `${modelE2021.mae_pct.toFixed(2)}%` : '—'}
          unit="MAE"
          footnote={
            modelE2021
              ? `r = ${fmtSigned(modelE2021.pearson_r)} · RMSE ${modelE2021.rmse_pct.toFixed(2)}% · RPSS ${fmtSigned(modelE2021.rpss)}`
              : ''
          }
          tone="teal"
        />
      </div>

      {/* TABLE 1: HYPOTHESIS & PARTIAL-CORRELATION LEDGER */}
      <section className="space-y-3">
        <SectionHeading
          title={`Table 1. Complete Hypothesis & Partial-Correlation Ledger (${filteredTable1.length} / ${table1.length} Tests)`}
          subtitle="Raw Pearson r, Spearman ρ, linearly detrended 2,000-iteration circular block-bootstrap p (L=4 yrs), controlled partial r after regressing out Tier 1 ocean–land controls, and Benjamini–Hochberg FDR q-values"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
                {(['all', 'Tier 1', 'Tier 2', 'Tier 3'] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTierFilter(tf)}
                    className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                      tierFilter === tf
                        ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {tf === 'all' ? 'All Tiers' : tf}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleDownloadCsv('pub_verification_table1_hypotheses.csv', table1)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Table 1 CSV</span>
              </button>
            </div>
          }
        />

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Tier / Rule</th>
                  <th className="py-2.5 px-3 font-medium">Target</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">n</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">Raw r</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">Spearman ρ</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">Partial r</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">Raw p</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">Detrended p</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">BH-FDR q</th>
                  <th className="py-2.5 px-3 font-medium">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredTable1.map((row) => {
                  const passed = String(row.verdict).startsWith('Pass');
                  const marginal = String(row.verdict).startsWith('Marginal');
                  return (
                    <tr
                      key={row.hypothesis_id}
                      className={
                        passed
                          ? 'bg-[#ECFDF5]/50 hover:bg-[#ECFDF5]/80'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }
                    >
                      <td className="py-2 px-3 font-sans">
                        <div className="font-medium text-[var(--ink-primary)]">{row.rule_label}</div>
                        <div className="text-[10.5px] text-[var(--ink-muted)]">
                          {row.tier} · {row.family} · {row.window}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-sans text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
                        {row.target}
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-muted)]">{row.n_years}</td>
                      <td className="py-2 px-2.5 text-right font-semibold text-[var(--ink-primary)]">
                        {fmtSigned(row.pearson_r)}
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-secondary)]">
                        {fmtSigned(row.spearman_rho)}
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-body)]">
                        {fmtSigned(row.partial_r_ctrl_tier1)}
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-secondary)]">
                        {row.raw_p.toFixed(4)}
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-secondary)]">
                        {row.detrended_block_boot_p.toFixed(4)}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-semibold ${
                          row.bh_fdr_q_detrended < 0.05
                            ? 'text-[var(--accent-teal)]'
                            : row.bh_fdr_q_detrended < 0.1
                              ? 'text-[var(--accent-amber)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {row.bh_fdr_q_detrended.toFixed(4)}
                      </td>
                      <td
                        className={`py-2 px-3 font-sans text-[11px] font-medium whitespace-nowrap ${
                          passed
                            ? 'text-[var(--accent-teal)]'
                            : marginal
                              ? 'text-[var(--accent-amber)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {row.verdict}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* TABLE 2: STRICT OUT-OF-SAMPLE HOLDOUT ABLATION LEADERBOARD */}
      <section className="space-y-4">
        <SectionHeading
          title="Table 2. Out-of-Sample Holdout Ablation Leaderboard (Train: 1951–2016)"
          subtitle="Strictly out-of-sample evaluation comparing Climatology (A), Jyotiṣa Astro (B), Physical Climate Indices (C), Physical + Atmospheric ITK (D / D+Jun), and Official IMD Stage 1 & Stage 2 LRF (E)"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setAblationWindow('2017')}
                  className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    ablationWindow === '2017'
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  2017–2026 Holdout (n=10)
                </button>
                <button
                  type="button"
                  onClick={() => setAblationWindow('2021')}
                  className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    ablationWindow === '2021'
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  2021–2026 IMD MME (n=6)
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowAllAlgos((v) => !v)}
                className="px-2.5 py-1.5 rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap"
              >
                {showAllAlgos ? 'Show Primary Only' : 'Show Ridge / EN / RF / GBM'}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCsv('pub_verification_table2_ablation.csv', table2)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Table 2 CSV</span>
              </button>
            </div>
          }
        />

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Configuration</th>
                  <th className="py-2.5 px-3 font-medium">Algorithm</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">Pearson r</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">RMSE (% LPA)</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">MAE (% LPA)</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">Tercile Hit</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">HSS</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">RPSS</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">MSESS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredTable2.map((row, idx) => {
                  const isHighlight =
                    row.model_config === 'Model C' || row.model_config === 'Model E (Stage 2)';
                  const isAstro = row.model_config === 'Model B';
                  return (
                    <tr
                      key={`${row.model_config}-${row.algorithm}-${idx}`}
                      className={
                        isHighlight
                          ? 'bg-[#DBEAFE]/35 hover:bg-[#DBEAFE]/55'
                          : isAstro
                            ? 'bg-[#FEF2F2]/50 hover:bg-[#FEF2F2]/80'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                      }
                    >
                      <td className="py-2 px-3 font-sans">
                        <div className="font-semibold text-[var(--ink-primary)]">
                          {row.model_config}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-muted)]">{row.model_label}</div>
                      </td>
                      <td className="py-2 px-3 font-sans text-[11.5px] text-[var(--ink-secondary)] whitespace-nowrap">
                        {row.algorithm}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-semibold ${
                          row.pearson_r >= 0.5
                            ? 'text-[var(--accent-teal)]'
                            : row.pearson_r < 0
                              ? 'text-[var(--accent-red)]'
                              : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {fmtSigned(row.pearson_r)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-semibold text-[var(--ink-primary)]">
                        {row.rmse_pct.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-body)]">
                        {row.mae_pct.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-body)]">
                        {row.tercile_hit_rate_pct.toFixed(1)}%
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-body)]">
                        {fmtSigned(row.hss)}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-semibold ${
                          row.rpss > 0.1
                            ? 'text-[var(--accent-teal)]'
                            : row.rpss < 0
                              ? 'text-[var(--accent-red)]'
                              : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {fmtSigned(row.rpss)}
                      </td>
                      <td className="py-2 px-2.5 text-right text-[var(--ink-secondary)]">
                        {fmtSigned(row.msess_vs_clim)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Visual Comparison Chart: 2020–2026 Forecast Trajectories vs Actual */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
          <div className="text-xs font-semibold text-[var(--ink-primary)] mb-1">
            2020–2026 Out-of-Sample Trajectories: Actual JJAS vs. Physical Model C, Jyotiṣa Model B &amp; IMD Stage 2
          </div>
          <div className="text-[11px] text-[var(--ink-muted)] mb-3">
            Note 2026 (Actual 87.0% LPA): Model C Physical Ridge predicted 88.6% pre-31-May and Model D+Jun predicted 85.1%, whereas Astro Model B stayed flat at 100.0% (+13.0% error).
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={caseStudies} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fontFamily: 'var(--font-mono)' }} />
                <YAxis
                  domain={[80, 115]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fontFamily: 'var(--font-mono)' }}
                  width={46}
                />
                <ReferenceLine y={100} stroke="#94A3B8" strokeDasharray="4 4" />
                <ReferenceLine y={90} stroke="#DC2626" strokeDasharray="3 3" />
                <Tooltip formatter={(v, name) => [`${Number(v).toFixed(1)}% LPA`, String(name)]} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="actual_jjas_pct_lpa" name="Actual JJAS" stroke="#0F766E" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="imd_stage2_mayjun_pct" name="Model E: IMD Stage 2" stroke="#D97706" strokeWidth={2} strokeDasharray="4 3" dot={{ r: 2.5 }} />
                <Line type="monotone" dataKey="model_c_phys_pct" name="Model C: Physical Ridge" stroke="#2563EB" strokeWidth={2} dot={{ r: 2.5 }} />
                <Line type="monotone" dataKey="model_b_astro_pct" name="Model B: Jyotiṣa Astro" stroke="#DC2626" strokeWidth={1.6} strokeDasharray="2 3" dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* TABLE 3: REGIONAL, INTRA-SEASONAL & INDORE 7-GAUGE BREAKDOWN */}
      <section className="space-y-4">
        <SectionHeading
          title="Table 3. Regional, Intra-Seasonal & Indore District Station Audit (1951–2026)"
          subtitle="Homogeneous region JJAS % LPA, Kerala onset anomaly, CMZ July–August thermodynamic break-spell days (validated r = −0.609 vs Central India Jul–Aug rain), and Indore 7-gauge audit"
          action={
            <button
              type="button"
              onClick={() => handleDownloadCsv('pub_verification_table3_regional.csv', table3)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Table 3 CSV</span>
            </button>
          }
        />

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Target Domain</th>
                  <th className="py-2.5 px-3 font-medium">Top Physical Driver (r / q)</th>
                  <th className="py-2.5 px-3 font-medium">Top Tier 2 ITK (r)</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">OOS Phys r</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">OOS Phys RMSE</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">OOS Astro r</th>
                  <th className="py-2.5 px-2.5 font-medium text-right">OOS Astro RMSE</th>
                  <th className="py-2.5 px-3 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {table3.map((row) => (
                  <tr key={row.target_domain} className="hover:bg-[var(--bg-surface-hover)]">
                    <td className="py-2 px-3 font-sans">
                      <div className="font-medium text-[var(--ink-primary)]">{row.target_domain}</div>
                      <div className="text-[10.5px] text-[var(--ink-muted)]">
                        {row.span} · train {row.n_train} / test {row.n_test}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-sans text-[11.5px] text-[var(--ink-body)]">
                      {row.top_physical_driver}{' '}
                      <span className="font-mono text-[var(--accent-teal)]">
                        ({fmtSigned(row.phys_r_full)}, q={row.phys_q_fdr.toFixed(4)})
                      </span>
                    </td>
                    <td className="py-2 px-3 font-sans text-[11.5px] text-[var(--ink-secondary)]">
                      {row.top_tier2_itk}{' '}
                      <span className="font-mono">({fmtSigned(row.itk_r_full)})</span>
                    </td>
                    <td className="py-2 px-2.5 text-right font-semibold text-[var(--accent-teal)]">
                      {row.n_train > 0 ? fmtSigned(row.oos_phys_ridge_r) : '—'}
                    </td>
                    <td className="py-2 px-2.5 text-right text-[var(--ink-primary)]">
                      {row.n_train > 0 ? row.oos_phys_ridge_rmse.toFixed(2) : '—'}
                    </td>
                    <td className="py-2 px-2.5 text-right text-[var(--accent-red)]">
                      {row.n_train > 0 ? fmtSigned(row.oos_astro_ridge_r) : '—'}
                    </td>
                    <td className="py-2 px-2.5 text-right text-[var(--ink-secondary)]">
                      {row.n_train > 0 ? row.oos_astro_ridge_rmse.toFixed(2) : '—'}
                    </td>
                    <td className="py-2 px-3 font-sans text-[11px] text-[var(--ink-secondary)]">
                      {row.verdict}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Indore 7-Gauge Cross-Validation Table */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                Stage 4B · Indore District 7-Gauge Audit vs. Central India 0.25° Grid &amp; Western MP ERA5 (2020–2025)
              </div>
              <div className="text-[11px] text-[var(--ink-muted)]">
                Excluded: {summary.indore_audit.excluded_empty} · {summary.indore_audit.excluded_partial_2023_jjas}.
                W-MP ERA5 MAM RH% vs Indore JJAS r = {fmtSigned(summary.indore_audit.corr_indore_vs_wmp_era5_mam_rh)} · W-MP MAM T2m r = {fmtSigned(summary.indore_audit.corr_indore_vs_wmp_era5_mam_t2m)}.
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2 px-2.5">Year</th>
                  <th className="py-2 px-2.5 text-right">Valid Full Gauges</th>
                  <th className="py-2 px-2.5 text-right">Indore JJAS (mm)</th>
                  <th className="py-2 px-2.5 text-right">Indore MAM (mm)</th>
                  <th className="py-2 px-2.5 text-right">Jul–Aug Break (≥3d)</th>
                  <th className="py-2 px-2.5 text-right">Central India Grid (% LPA)</th>
                  <th className="py-2 px-2.5 text-right">W-MP ERA5 MAM RH%</th>
                  <th className="py-2 px-2.5 text-right">W-MP ERA5 MAM T2m</th>
                  <th className="py-2 px-2.5">Excluded Stations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {summary.indore_audit.annual_cross_validation.map((row) => (
                  <tr key={row.year} className="hover:bg-[var(--bg-surface-hover)]">
                    <td className="py-1.5 px-2.5 font-semibold text-[var(--ink-primary)]">{row.year}</td>
                    <td className="py-1.5 px-2.5 text-right">{row.valid_full_season_gauges}</td>
                    <td className="py-1.5 px-2.5 text-right font-semibold">
                      {row.indore_jjas_mm !== null ? `${row.indore_jjas_mm.toFixed(1)}` : 'Jan–May only'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right">{row.indore_mam_mm.toFixed(1)}</td>
                    <td className="py-1.5 px-2.5 text-right">
                      {row.indore_jul_aug_break_3d !== null ? `${row.indore_jul_aug_break_3d} d` : '—'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right">
                      {row.central_india_grid_pct_lpa !== null ? `${row.central_india_grid_pct_lpa.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right">{row.wmp_era5_mam_rh_pct.toFixed(1)}%</td>
                    <td className="py-1.5 px-2.5 text-right">{row.wmp_era5_mam_t2m_c.toFixed(2)}°C</td>
                    <td className="py-1.5 px-2.5 font-sans text-[11px] text-[var(--ink-muted)]">
                      {row.excluded_stations}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* STAGE 4A: 2020–2026 CASE STUDY & 2025–2026 OFFICIAL REGIONAL TARGETS */}
      <section className="space-y-4">
        <SectionHeading
          title="Stage 4A. 2020–2026 Case-Study Diagnostics & Official 2025–2026 Regional Targets"
          subtitle="Diagnosing the 2026 El Niño drought override (87.0% LPA, June 65.0% LPA) alongside official IMD monthly & regional targets"
        />

        {imdRegionalTargets.length > 0 && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-xs font-semibold text-[var(--ink-primary)]">
                Official IMD Regional &amp; Monthly Monsoon Verification (2025 vs. 2026 · % LPA)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10px] uppercase text-[var(--ink-muted)]">
                      <th className="py-2 px-2.5">Yr</th>
                      <th className="py-2 px-2.5">Region</th>
                      <th className="py-2 px-2 text-right">Jun</th>
                      <th className="py-2 px-2 text-right">Jul</th>
                      <th className="py-2 px-2 text-right">Aug</th>
                      <th className="py-2 px-2 text-right">Sep</th>
                      <th className="py-2 px-2.5 text-right">JJAS</th>
                      <th className="py-2 px-2.5">Category</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {imdRegionalTargets.map((r) => (
                      <tr key={`${r.year}-${r.region}`} className="hover:bg-[var(--bg-surface-hover)]">
                        <td className="py-1.5 px-2.5 font-semibold">{r.year}</td>
                        <td className="py-1.5 px-2.5 font-sans text-[11.5px] text-[var(--ink-primary)]">
                          {fmtRegionLabel(r.region)}
                        </td>
                        <td className={`py-1.5 px-2 text-right ${r.jun_pct_lpa < 80 ? 'text-[var(--accent-red)] font-semibold' : ''}`}>
                          {r.jun_pct_lpa.toFixed(0)}%
                        </td>
                        <td className="py-1.5 px-2 text-right">{r.jul_pct_lpa.toFixed(0)}%</td>
                        <td className="py-1.5 px-2 text-right">{r.aug_pct_lpa.toFixed(0)}%</td>
                        <td className="py-1.5 px-2 text-right">{r.sep_pct_lpa.toFixed(0)}%</td>
                        <td
                          className={`py-1.5 px-2.5 text-right font-semibold ${
                            r.jjas_pct_lpa < 90
                              ? 'text-[var(--accent-red)]'
                              : r.jjas_pct_lpa > 110
                                ? 'text-[var(--accent-teal)]'
                                : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          {r.jjas_pct_lpa.toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-2.5 font-sans text-[11px] text-[var(--ink-secondary)]">
                          {r.category.replace(/_/g, ' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
              <div className="text-xs font-semibold text-[var(--ink-primary)] mb-1">
                2025 vs. 2026 Homogeneous Region JJAS Contrast (% LPA)
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mb-3">
                Direct regional impact of the 2026 rapid El Niño surge without positive IOD buffering
              </div>
              <div className="h-[245px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={['All_India', 'Northwest_India', 'Central_India', 'South_Peninsula', 'East_Northeast_India'].map(
                      (reg) => ({
                        region: fmtRegionLabel(reg).replace(' India', ''),
                        y2025:
                          imdRegionalTargets.find((t) => t.year === 2025 && t.region === reg)
                            ?.jjas_pct_lpa ?? 0,
                        y2026:
                          imdRegionalTargets.find((t) => t.year === 2026 && t.region === reg)
                            ?.jjas_pct_lpa ?? 0,
                      }),
                    )}
                    margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="region" tick={{ fontSize: 10.5 }} />
                    <YAxis domain={[60, 135]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fontFamily: 'var(--font-mono)' }} width={44} />
                    <ReferenceLine y={100} stroke="#64748B" strokeDasharray="4 4" />
                    <ReferenceLine y={90} stroke="#DC2626" strokeDasharray="3 3" />
                    <Tooltip formatter={(v, name) => [`${Number(v).toFixed(1)}% LPA`, String(name)]} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="y2025" name="2025 JJAS (% LPA)" fill="#0F766E" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="y2026" name="2026 JJAS (% LPA)" fill="#DC2626" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* 2020-2026 Diagnostic Ledger */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2.5 px-2.5">Yr</th>
                  <th className="py-2.5 px-2.5 text-right">Actual</th>
                  <th className="py-2.5 px-2.5 text-right">Jun (BS 23.5)</th>
                  <th className="py-2.5 px-2.5 text-right">Niño3.4 May→JJAS</th>
                  <th className="py-2.5 px-2.5 text-right">DMI / EQW</th>
                  <th className="py-2.5 px-2.5 text-right">IMD St2</th>
                  <th className="py-2.5 px-2.5 text-right">Model C</th>
                  <th className="py-2.5 px-2.5 text-right">Model B</th>
                  <th className="py-2.5 px-3">Diagnostic Synthesis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {caseStudies.map((c) => (
                  <tr
                    key={c.year}
                    className={
                      c.year === 2026
                        ? 'bg-[#FEF2F2]/60 hover:bg-[#FEF2F2]/90'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }
                  >
                    <td className="py-2 px-2.5 font-semibold">{c.year}</td>
                    <td
                      className={`py-2 px-2.5 text-right font-semibold ${
                        c.actual_jjas_pct_lpa < 90 ? 'text-[var(--accent-red)]' : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      {c.actual_jjas_pct_lpa.toFixed(1)}%
                    </td>
                    <td className="py-2 px-2.5 text-right">{c.june_pct_lpa_bs23.toFixed(1)}%</td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      {fmtSigned(c.nino34_may, 2)} → {fmtSigned(c.nino34_jjas, 2)}
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      {fmtSigned(c.dmi_may, 2)} / {fmtSigned(c.eqwin_may, 2)}
                    </td>
                    <td className="py-2 px-2.5 text-right">{c.imd_stage2_mayjun_pct.toFixed(1)}%</td>
                    <td className="py-2 px-2.5 text-right font-semibold text-[var(--accent-teal)]">
                      {c.model_c_phys_pct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-2.5 text-right text-[var(--ink-muted)]">
                      {c.model_b_astro_pct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 font-sans text-[11px] text-[var(--ink-body)] leading-relaxed">
                      {c.diagnostic_summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* STAGE 5: KEY SCIENTIFIC CONCLUSIONS */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-3">
        <div className="text-sm font-semibold text-[var(--ink-primary)]">
          Stage 5. Key Scientific Conclusions (Peer-Review Synthesis)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[var(--ink-body)] leading-relaxed">
          <div className="space-y-1.5">
            <div className="font-semibold text-[var(--accent-teal)]">
              1. Coupled Ocean–Atmosphere Memory Dominates Skill
            </div>
            <p>
              Spring ENSO tendency (Niño 3.4 May−DJF <em>r</em> = −0.425, <em>q</em> = 0.020) and
              Walker circulation (SOI tendency <em>r</em> = +0.399, <em>q</em> = 0.030) are the
              primary leak-free seasonal predictors. Model C (Physical Ridge) achieved{' '}
              <em>r</em> = +0.597 (HSS +0.615, RPSS +0.165) on 2017–2026 and <em>r</em> = +0.931 on
              2021–2026, accurately flagging the 2026 drought (88.6% vs. 87.0% actual) before May 31.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-[var(--accent-blue)]">
              2. Physical ITK Signals vs. Climate Non-Stationarity
            </div>
            <p>
              Two classical atmospheric rules survive strict BH-FDR (<em>q</em> &lt; 0.05): May
              Diurnal Temperature Range (<em>Garbha-Lakṣaṇa</em> thermal-moisture precursor for
              Kerala onset, partial <em>r</em> = +0.324 independent of ENSO/IOD) and{' '}
              <em>Bṛhat Saṃhitā</em> 23.5 (“Dry First Round” June % LPA → JJAS, <em>r</em> = +0.409),
              which sharply flagged 2026 (June 65%). Conversely, <em>Mayūracitra v. 17</em>{' '}
              pre-monsoon thermal cooling loses discrimination under anthropogenic warming.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-[var(--accent-red)]">
              3. Zero Out-of-Sample Skill in Pure Jyotiṣa Cycles
            </div>
            <p>
              Across 12 planetary longitude, Rāśi, Tithi, and 60-year Saṃvatsara tests (1951–2026 &amp;
              1901–2026), <strong>0 / 12</strong> survive BH-FDR at <em>q</em> &lt; 0.10. Out of
              sample, Model B (Astro Only) scores <em>r</em> = −0.306 (2017–2026) and −0.583
              (2021–2026), degrading RMSE and RPSS relative to simple climatology and remaining flat
              at 100.0% during the 2026 drought.
            </p>
          </div>
        </div>
        <div className="pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--ink-muted)]">
          Methodological note: {summary.methodology.break_spell_note}
        </div>
      </section>
    </div>
  );
}
