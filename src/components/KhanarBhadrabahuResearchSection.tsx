import React, { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import Papa from 'papaparse';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiCard, NoticeBox, SectionHeading } from './UiPrimitives';
import { downloadTextFile, toCsvString } from '../data/reports';

interface HypothesisRow {
  test_id: string;
  corpus: string;
  verse_ref: string;
  tier: string;
  rule_label: string;
  target_label: string;
  expected_sign: string;
  span: string;
  n_years: number;
  raw_r: number;
  spearman_rho: number;
  raw_p: number;
  detrended_r: number;
  boot_p: number;
  partial_r_tier1: number;
  partial_p_tier1: number;
  partial_n: number;
  fdr_q: number;
  verdict: string;
}

interface Kb190GroupRow {
  group: string;
  claimed_days: number;
  n_spells: number;
  mean_duration_days: number;
  median_duration_days: number;
  mean_7d_rain_mm: number;
}

interface Kb190Summary {
  n_total_spells: number;
  r_claimed_vs_actual: number;
  p_value: number;
  groups: Kb190GroupRow[];
}

interface Bb10IndoreYearRow {
  year: number;
  first_rain_date: string;
  first_rain_mm: number;
  moon_naksatra: string;
  bb_predicted_adhaka: number;
  bb_apagraha_days: number;
  bb_crop_verdict: string;
  observed_indore_jjas_mm: number;
}

interface HoldoutRow {
  window: string;
  model_id: string;
  model_label: string;
  tier_summary: string;
  n_test: number;
  r: number;
  rmse_pct_lpa: number;
  mae_pct_lpa: number;
  hit_rate_pct: number;
  hss: number;
  rpss: number;
}

interface KbBbSummaryJson {
  generated_at: string;
  corpus_scope: {
    khanar_bacan_catalog_rules: number;
    bhadrabahu_samhita_catalog_rules: number;
    total_catalog_rules_all_14_corpora: number;
    operationalized_annual_tests: number;
    khanar_tests: number;
    bhadrabahu_tests: number;
    tier2_tests: number;
    tier3_tests: number;
    pass_fdr_q05: number;
    pass_fdr_q10: number;
    nominal_p05_count: number;
  };
  daily_indore_audits: {
    kb_190_weekday_persistence_all_year: Kb190Summary;
    kb_190_weekday_persistence_jjas: Kb190Summary;
    bb_ch10_first_rain_indore_2020_2024: Bb10IndoreYearRow[];
    bb_ch12_196day_garbha_audit: {
      n_jjas_days_matched: number;
      r_day_t_minus_196_vs_t: number;
      p_value: number;
      abundant_naksatra_garbha_n: number;
      abundant_naksatra_mean_delivery_mm_day: number;
      condemned_krsna_citra_garbha_n: number;
      condemned_krsna_citra_mean_delivery_mm_day: number;
      neutral_garbha_n: number;
      neutral_mean_delivery_mm_day: number;
      welch_p_abundant_vs_condemned: number;
    };
  };
  holdout_ablation: HoldoutRow[];
}

function fmtSigned(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;
}

export function KhanarBhadrabahuResearchSection() {
  const [rows, setRows] = useState<HypothesisRow[]>([]);
  const [summary, setSummary] = useState<KbBbSummaryJson | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<
    'all' | 'kb' | 'bb' | 'tier2' | 'tier3'
  >('all');
  const [spellScope, setSpellScope] = useState<'jjas' | 'all'>('jjas');
  const [holdoutWindow, setHoldoutWindow] = useState<'2017–2026' | '2021–2026'>(
    '2017–2026',
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [csvRes, sumRes] = await Promise.all([
          fetch('/assets/aistudio/pub_verification_khanar_bhadrabahu_tests.csv'),
          fetch('/assets/aistudio/pub_verification_khanar_bhadrabahu_summary.json'),
        ]);
        if (!csvRes.ok || !sumRes.ok) {
          throw new Error(
            'Unable to load Khanār Bacan & Bhadrabāhu research artifacts.',
          );
        }
        const [csvText, sumJson] = await Promise.all([
          csvRes.text(),
          sumRes.json() as Promise<KbBbSummaryJson>,
        ]);
        const parsed = Papa.parse<Record<string, string>>(csvText, {
          header: true,
          skipEmptyLines: 'greedy',
        }).data;

        const mapped: HypothesisRow[] = parsed
          .filter((r) => (r.test_id ?? '').trim().length > 0)
          .map((r) => ({
            test_id: r.test_id,
            corpus: r.corpus,
            verse_ref: r.verse_ref,
            tier: r.tier,
            rule_label: r.rule_label,
            target_label: r.target_label,
            expected_sign: r.expected_sign,
            span: r.span,
            n_years: Number(r.n_years),
            raw_r: Number(r.raw_r),
            spearman_rho: Number(r.spearman_rho),
            raw_p: Number(r.raw_p),
            detrended_r: Number(r.detrended_r),
            boot_p: Number(r.boot_p),
            partial_r_tier1: Number(r.partial_r_tier1),
            partial_p_tier1: Number(r.partial_p_tier1),
            partial_n: Number(r.partial_n),
            fdr_q: Number(r.fdr_q),
            verdict: r.verdict,
          }));

        if (active) {
          setRows(mapped);
          setSummary(sumJson);
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Load failed');
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredRows = useMemo(() => {
    if (filterMode === 'kb') return rows.filter((r) => r.corpus === 'Khanār Bacan');
    if (filterMode === 'bb')
      return rows.filter((r) => r.corpus === 'Bhadrabāhu Saṃhitā');
    if (filterMode === 'tier2')
      return rows.filter((r) => r.tier.startsWith('Tier 2'));
    if (filterMode === 'tier3')
      return rows.filter((r) => r.tier.startsWith('Tier 3'));
    return rows;
  }, [rows, filterMode]);

  const chartData = useMemo(
    () =>
      filteredRows.map((r) => ({
        shortId: r.test_id.replace(/^KB-|^BB-/, (m) => m),
        label: `${r.corpus} (${r.verse_ref}): ${r.rule_label}`,
        rawR: r.raw_r,
        partialR: r.partial_r_tier1,
      })),
    [filteredRows],
  );

  const filteredHoldout = useMemo(
    () =>
      (summary?.holdout_ablation ?? []).filter(
        (h) => h.window === holdoutWindow,
      ),
    [summary, holdoutWindow],
  );

  const handleDownloadCsv = () => {
    if (filteredRows.length === 0) return;
    const headers = Object.keys(filteredRows[0]);
    const csv = toCsvString(
      headers,
      filteredRows.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'khanar_bacan_bhadrabahu_research_ledger_1901_2026.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  if (loading) {
    return (
      <div className="p-6 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] text-xs font-mono text-[var(--ink-muted)]">
        Loading Khanār Bacan &amp; Bhadrabāhu Saṃhitā Empirical Research Suite…
      </div>
    );
  }

  if (error || !summary) {
    return (
      <NoticeBox variant="warning">
        <strong className="block mb-0.5">Research Artifacts Unavailable</strong>
        {error ?? 'Missing precomputed Khanār Bacan & Bhadrabāhu research files.'}
      </NoticeBox>
    );
  }

  const sc = summary.corpus_scope;
  const tier3Pass = rows.filter(
    (r) => r.tier.startsWith('Tier 3') && r.fdr_q < 0.1,
  ).length;
  const kb190Active =
    spellScope === 'jjas'
      ? summary.daily_indore_audits.kb_190_weekday_persistence_jjas
      : summary.daily_indore_audits.kb_190_weekday_persistence_all_year;
  const bb12Daily = summary.daily_indore_audits.bb_ch12_196day_garbha_audit;
  const phys17 = summary.holdout_ablation.find(
    (h) => h.window === '2017–2026' && h.model_id === 'PHYS_T1',
  );
  const comb17 = summary.holdout_ablation.find(
    (h) => h.window === '2017–2026' && h.model_id === 'PHYS_PLUS_KB_BB',
  );

  return (
    <div className="space-y-8">
      <NoticeBox variant="info">
        <strong className="block mb-1 text-[var(--ink-primary)]">
          Empirical Verification of Khanār Bacan (27 Sayings) &amp; Bhadrabāhu Saṃhitā (43 Rules)
        </strong>
        Every quantitatively operationalizable rule from the updated{' '}
        <strong>Khanār Bacan</strong> (including Bengal/East &amp; Northeast India agro-climatic
        targets) and newly added <strong>Bhadrabāhu Saṃhitā</strong> (Ch. 10 exact 27-nakṣatra{' '}
        <em>āḍhaka</em> table &amp; Ch. 12 <em>garbha</em> gestation/planetary-war rules) is tested
        across <strong>1901–2026</strong>, <strong>1951–2026</strong>, and{' '}
        <strong>IMD Indore daily gauges (2020–2024)</strong> using linear detrending, circular
        block-bootstrap (L = 4, B = 2,000), Tier 1 ocean–atmosphere partial correlation controls
        (Niño 3.4, SOI, DMI, EQUINOO), joint BH-FDR, and leak-free 1951–2016 → 2017–2026 holdout
        ablation.
      </NoticeBox>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="Rules Operationalized"
          value={`${sc.operationalized_annual_tests} annual + 3 daily`}
          tone="blue"
          footnote={
            <>
              <span className="block font-medium text-[var(--ink-secondary)]">
                {sc.khanar_tests} Khanār Bacan · {sc.bhadrabahu_tests} Bhadrabāhu
              </span>
              From {sc.khanar_bacan_catalog_rules} KB + {sc.bhadrabahu_samhita_catalog_rules} BB
              catalog entries
            </>
          }
        />
        <KpiCard
          label="BH-FDR Validated (q < 0.05)"
          value={`${sc.pass_fdr_q05} / ${sc.operationalized_annual_tests}`}
          tone="teal"
          footnote={
            <>
              <span className="block font-medium text-[var(--ink-secondary)]">
                KB-1.83 Triad &amp; KB-1.31 Vaiśākha Rain
              </span>
              Both Tier 2 Physical ITK in East &amp; NE India (q = 0.0055)
            </>
          }
        />
        <KpiCard
          label="Tier 3 Astro / Nakṣatra Pass"
          value={`${tier3Pass} / ${sc.tier3_tests}`}
          tone="red"
          footnote={
            <>
              <span className="block font-medium text-[var(--ink-secondary)]">
                0/9 Khanā Vāra/Planet · 0/5 Bhadrabāhu Ch.10/12
              </span>
              None survive BH-FDR even at q &lt; 0.10
            </>
          }
        />
        <KpiCard
          label="OOS Holdout (2017–2026)"
          value={`r = ${fmtSigned(phys17?.r ?? 0, 3)} → ${fmtSigned(comb17?.r ?? 0, 3)}`}
          tone="amber"
          footnote={
            <>
              <span className="block font-medium text-[var(--ink-secondary)]">
                RMSE: {phys17?.rmse_pct_lpa.toFixed(2)}% → {comb17?.rmse_pct_lpa.toFixed(2)}% LPA
              </span>
              Adding KB/BB rules to Tier 1 Physical increases error
            </>
          }
        />
      </div>

      {/* PHASE 1: ANNUAL / SEASONAL HYPOTHESIS LEDGER */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <SectionHeading
            title="Phase 1 · Annual & Regional Hypothesis Ledger (22 Joint BH-FDR Tests)"
            subtitle="Separates Khanār Bacan's regional Bengal/East-India pre-monsoon physical intuition (Tier 2, surviving ENSO/IOD/EQUINOO controls) from non-predictive calendar, planetary, and nakṣatra rules (Tier 3) across both treatises."
          />
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)]">
              {(
                [
                  ['all', `All (${rows.length})`],
                  ['kb', `Khanā (${sc.khanar_tests})`],
                  ['bb', `Bhadrabāhu (${sc.bhadrabahu_tests})`],
                  ['tier2', `Tier 2 (${sc.tier2_tests})`],
                  ['tier3', `Tier 3 (${sc.tier3_tests})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterMode(key)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    filterMode === key
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3">Corpus / Verse &amp; Rule</th>
                  <th className="py-2.5 px-2">Target (n)</th>
                  <th className="py-2.5 px-2 text-right">Raw r</th>
                  <th className="py-2.5 px-2 text-right">Detrend r</th>
                  <th className="py-2.5 px-2 text-right">Boot p</th>
                  <th className="py-2.5 px-2 text-right">Partial r (T1)</th>
                  <th className="py-2.5 px-2 text-right">BH-FDR q</th>
                  <th className="py-2.5 px-3">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredRows.map((r) => {
                  const passed = r.fdr_q < 0.05;
                  return (
                    <tr
                      key={r.test_id}
                      className={
                        passed
                          ? 'bg-[var(--bg-surface-active)]/50 hover:bg-[var(--bg-surface-hover)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }
                    >
                      <td className="py-2 px-3 font-sans">
                        <div className="text-[12px] font-medium text-[var(--ink-primary)]">
                          {r.rule_label}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-muted)]">
                          <strong>{r.corpus}</strong> ({r.verse_ref}) · {r.tier} · Exp ({r.expected_sign})
                        </div>
                      </td>
                      <td className="py-2 px-2 font-sans text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
                        {r.target_label}{' '}
                        <span className="font-mono text-[var(--ink-muted)]">({r.n_years})</span>
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${
                          passed ? 'text-[var(--accent-teal)] font-semibold' : ''
                        }`}
                      >
                        {fmtSigned(r.raw_r, 3)}
                      </td>
                      <td className="py-2 px-2 text-right text-[var(--ink-secondary)]">
                        {fmtSigned(r.detrended_r, 3)}
                      </td>
                      <td className="py-2 px-2 text-right">{r.boot_p.toFixed(4)}</td>
                      <td
                        className={`py-2 px-2 text-right ${
                          passed
                            ? 'text-[var(--accent-teal)] font-semibold'
                            : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {fmtSigned(r.partial_r_tier1, 3)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-semibold ${
                          passed ? 'text-[var(--accent-teal)]' : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {r.fdr_q.toFixed(4)}
                      </td>
                      <td
                        className={`py-2 px-3 font-sans text-[11px] font-medium whitespace-nowrap ${
                          passed
                            ? 'text-[var(--accent-teal)]'
                            : r.verdict.includes('Nominal')
                              ? 'text-[var(--accent-amber)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {r.verdict}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Correlation Bar Chart */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
          <div className="text-xs font-semibold text-[var(--ink-primary)] mb-1">
            Raw Pearson r vs. Tier 1 Controlled Partial r (ENSO, SOI, DMI, EQUINOO Removed)
          </div>
          <div className="text-[11px] text-[var(--ink-muted)] mb-3">
            Only Khanā&apos;s East &amp; Northeast India pre-monsoon physical rules (KB-1.83 triad
            &amp; KB-1.31 Vaiśākha rain) exhibit coherent positive skill surviving ocean–atmosphere
            controls and BH-FDR.
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 52 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="shortId"
                  angle={-35}
                  textAnchor="end"
                  interval={0}
                  tick={{ fontSize: 9.5, fontFamily: 'var(--font-mono)' }}
                  height={68}
                />
                <YAxis
                  domain={[-0.35, 0.5]}
                  tick={{ fontSize: 10.5, fontFamily: 'var(--font-mono)' }}
                  width={42}
                />
                <ReferenceLine y={0} stroke="#64748B" />
                <Tooltip
                  formatter={(v, n) => [fmtSigned(Number(v), 3), String(n)]}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.label ?? ''}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="rawR" name="Raw Pearson r" fill="#2563EB" radius={[2, 2, 0, 0]} />
                <Bar
                  dataKey="partialR"
                  name="Tier 1 Partial r (Controlled)"
                  fill="#0F766E"
                  radius={[2, 2, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* PHASE 2: DAILY-SCALE INDORE 7-GAUGE AUDITS */}
      <section className="space-y-4">
        <SectionHeading
          title="Phase 2 · Daily-Scale Empirical Audits (IMD Indore 7-Gauge Composite · 2020–2024)"
          subtitle="Direct daily falsification of Khanār Bacan v. 1.90 weekday rain-spell persistence, Bhadrabāhu Ch. 10 first-rain nakṣatra āḍhaka predictions, and Bhadrabāhu Ch. 12 exact 196-day garbha gestation."
        />

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* KB-1.90 Weekday Persistence Card */}
          <div className="xl:col-span-6 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Khanār Bacan v. 1.90 · Weekday Rain-Spell Persistence
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Claim: Saturday rain lasts 7 d, Tuesday 3 d, other days 1 d (n ={' '}
                  {kb190Active.n_total_spells} spells · r ={' '}
                  {fmtSigned(kb190Active.r_claimed_vs_actual, 3)}, p ={' '}
                  {kb190Active.p_value.toFixed(4)})
                </div>
              </div>
              <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)]">
                {(
                  [
                    ['jjas', 'JJAS Monsoon'],
                    ['all', 'Full Year'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSpellScope(k)}
                    className={`px-2 py-1 text-[11px] font-medium rounded ${
                      spellScope === k
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={kb190Active.groups.map((g) => ({
                    name: g.group.split(' (')[0],
                    claimed: g.claimed_days,
                    observed: g.mean_duration_days,
                  }))}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis
                    domain={[0, 8]}
                    tick={{ fontSize: 10.5, fontFamily: 'var(--font-mono)' }}
                    width={34}
                  />
                  <Tooltip formatter={(v, n) => [`${Number(v).toFixed(2)} d`, String(n)]} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="claimed"
                    name="Khanā Claimed Duration (d)"
                    fill="#D97706"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="observed"
                    name="Observed Indore Mean (d)"
                    fill="#2563EB"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                    <th className="py-2 px-2.5">Onset Weekday</th>
                    <th className="py-2 px-2 text-right">Spells</th>
                    <th className="py-2 px-2 text-right">Claim</th>
                    <th className="py-2 px-2 text-right">Obs Mean</th>
                    <th className="py-2 px-2 text-right">7d Rain</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {kb190Active.groups.map((g) => (
                    <tr key={g.group}>
                      <td className="py-1.5 px-2.5 font-sans text-[11.5px]">{g.group}</td>
                      <td className="py-1.5 px-2 text-right">{g.n_spells}</td>
                      <td className="py-1.5 px-2 text-right text-[var(--accent-amber)]">
                        {g.claimed_days} d
                      </td>
                      <td className="py-1.5 px-2 text-right font-semibold">
                        {g.mean_duration_days.toFixed(2)} d
                      </td>
                      <td className="py-1.5 px-2 text-right">{g.mean_7d_rain_mm.toFixed(1)} mm</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bhadrabāhu Ch.10 + Ch.12 Daily Audit Card */}
          <div className="xl:col-span-6 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-4">
            <div>
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                Bhadrabāhu Ch. 10 · Indore First Monsoon Rain Nakṣatra Audit (2020–2024)
              </div>
              <div className="text-[11px] text-[var(--ink-muted)]">
                First rainy day ≥ 2.5 mm on/after May 25 matched to Ch. 10 (vv. 10.3–52) āḍhaka
                prediction vs. actual Indore JJAS rainfall
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                    <th className="py-2 px-2">Year</th>
                    <th className="py-2 px-2">1st Rain</th>
                    <th className="py-2 px-2">Moon Nakṣatra</th>
                    <th className="py-2 px-2 text-right">BB Āḍhaka</th>
                    <th className="py-2 px-2 text-right">Obs JJAS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {summary.daily_indore_audits.bb_ch10_first_rain_indore_2020_2024.map((row) => (
                    <tr key={row.year}>
                      <td className="py-1.5 px-2 font-semibold">{row.year}</td>
                      <td className="py-1.5 px-2 text-[var(--ink-secondary)]">
                        {row.first_rain_date}
                      </td>
                      <td className="py-1.5 px-2 font-sans text-[11.5px]">
                        {row.moon_naksatra}{' '}
                        <span className="text-[10px] text-[var(--ink-muted)]">
                          ({row.bb_crop_verdict})
                        </span>
                      </td>
                      <td className="py-1.5 px-2 text-right text-[var(--accent-blue)]">
                        {row.bb_predicted_adhaka}
                      </td>
                      <td className="py-1.5 px-2 text-right font-semibold">
                        {row.observed_indore_jjas_mm.toFixed(1)} mm
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-3 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] space-y-1.5">
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                Bhadrabāhu Ch. 12 · Exact 196-Day Garbha Gestation Audit (vv. 12.4, 12.15–30)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                <div>
                  <span className="block text-[10px] text-[var(--ink-muted)] uppercase">
                    Lag t−196 vs t (n={bb12Daily.n_jjas_days_matched})
                  </span>
                  <span className="font-semibold text-[var(--ink-primary)]">
                    r = {fmtSigned(bb12Daily.r_day_t_minus_196_vs_t, 3)} (p ={' '}
                    {bb12Daily.p_value.toFixed(3)})
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-[var(--ink-muted)] uppercase">
                    Abundant Garbha (n={bb12Daily.abundant_naksatra_garbha_n})
                  </span>
                  <span className="font-semibold text-[var(--accent-teal)]">
                    {bb12Daily.abundant_naksatra_mean_delivery_mm_day.toFixed(2)} mm/d
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-[var(--ink-muted)] uppercase">
                    Condemned Kṛṣṇa/Citrā (n={bb12Daily.condemned_krsna_citra_garbha_n})
                  </span>
                  <span className="font-semibold text-[var(--ink-secondary)]">
                    {bb12Daily.condemned_krsna_citra_mean_delivery_mm_day.toFixed(2)} mm/d (Welch p
                    = {bb12Daily.welch_p_abundant_vs_condemned.toFixed(3)})
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PHASE 3: OUT-OF-SAMPLE HOLDOUT ABLATION */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <SectionHeading
            title="Phase 3 · Leak-Free Out-of-Sample Holdout Ablation (Train 1951–2016)"
            subtitle="All Ridge models standardized and fit exclusively on 1951–2016 (n=66). Tier 1 ocean–atmosphere physics achieves r = +0.722 (2017–2026) and r = +0.912 (2021–2026); adding Khanā + Bhadrabāhu rules increases RMSE in both windows."
          />
          <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] shrink-0">
            {(
              [
                ['2017–2026', 'Holdout 2017–2026 (n=10)'],
                ['2021–2026', 'IMD MME 2021–2026 (n=6)'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setHoldoutWindow(k)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  holdoutWindow === k
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3">Model Configuration</th>
                  <th className="py-2.5 px-2.5 text-right">Pearson r</th>
                  <th className="py-2.5 px-2.5 text-right">RMSE (% LPA)</th>
                  <th className="py-2.5 px-2.5 text-right">MAE (% LPA)</th>
                  <th className="py-2.5 px-2.5 text-right">Hit Rate</th>
                  <th className="py-2.5 px-2.5 text-right">HSS</th>
                  <th className="py-2.5 px-3 text-right">RPSS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredHoldout.map((h) => {
                  const isBest = h.model_id === 'PHYS_T1';
                  return (
                    <tr
                      key={`${h.window}-${h.model_id}`}
                      className={
                        isBest
                          ? 'bg-[var(--bg-surface-active)]/55 hover:bg-[var(--bg-surface-hover)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }
                    >
                      <td className="py-2.5 px-3 font-sans">
                        <div className="text-[12px] font-medium text-[var(--ink-primary)]">
                          {h.model_label}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-muted)]">
                          {h.tier_summary}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-semibold ${
                          isBest
                            ? 'text-[var(--accent-teal)]'
                            : h.r < 0
                              ? 'text-[var(--accent-red)]'
                              : ''
                        }`}
                      >
                        {h.model_id === 'CLIM' ? '0.000' : fmtSigned(h.r, 3)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-semibold">
                        {h.rmse_pct_lpa.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-2.5 text-right">{h.mae_pct_lpa.toFixed(2)}%</td>
                      <td className="py-2.5 px-2.5 text-right">{h.hit_rate_pct.toFixed(1)}%</td>
                      <td className="py-2.5 px-2.5 text-right">{fmtSigned(h.hss, 3)}</td>
                      <td
                        className={`py-2.5 px-3 text-right font-semibold ${
                          h.rpss > 0.05
                            ? 'text-[var(--accent-teal)]'
                            : h.rpss < 0
                              ? 'text-[var(--accent-red)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {fmtSigned(h.rpss, 3)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* PHASE 4: PEER-REVIEW SYNTHESIS */}
      <NoticeBox variant="info">
        <strong className="block mb-1 text-[var(--ink-primary)]">
          Key Scientific Synthesis — Khanār Bacan &amp; Bhadrabāhu Saṃhitā
        </strong>
        1. <strong>Genuine Regional Pre-Monsoon Physics in Khanār Bacan:</strong> When evaluated in
        Khanā&apos;s native Bengal / East &amp; Northeast India domain, the atmospheric triad of v.
        1.83 (cool March + active Vaiśākha pre-monsoon convection + clear May sky: r = +0.390,
        partial r = +0.399, q = 0.0055) and v. 1.31 Vaiśākha rainfall (r = +0.313, partial r =
        +0.315, q = 0.0055) survive both block-bootstrap and Tier 1 ENSO/IOD/EQUINOO controls,
        capturing regional spring land–atmosphere moisture preconditioning.{' '}
        2. <strong>Null Result for Calendar, Weekday &amp; Nakṣatra Rules:</strong> All 14 Tier 3
        rules across Khanā (King–Minister, Caitra 1st/13th weekday, five Saturdays/Sundays, Phālguna
        Rohiṇī tithi) and Bhadrabāhu (Ch. 10 27-nakṣatra <em>āḍhaka</em> table in Sidereal, ~550 CE,
        and Tropical frames; Ch. 10 <em>apagraha</em> lags; Ch. 12 <em>graha-yuddha</em> planetary
        wars) fail BH-FDR. Indore daily records likewise falsify v. 1.90 weekday persistence
        (Saturday 2.38 d vs. claimed 7 d) and Ch. 12 exact 196-day gestation (r = −0.051, p = 0.229).
      </NoticeBox>
    </div>
  );
}
