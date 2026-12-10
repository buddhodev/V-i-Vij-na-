import React, { useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiCard, NoticeBox, SectionHeading } from './UiPrimitives';

interface TrendRow {
  variable: string;
  unit: string;
  span: string;
  n_years: number;
  mean_value: number;
  sen_per_decade: number;
  mk_z: number;
  mk_p: number;
}

interface SnowEraRow {
  era: string;
  span: string;
  n_years: number;
  pearson_r: number;
  spearman_rho: number;
  p_value: number;
}

interface AblationRow {
  window: string;
  model_id: string;
  model_label: string;
  n_test_years: number;
  mae_pct: number;
  rmse_pct: number;
  pearson_r: number;
  msess_vs_clim: number;
}

interface PhysicalSnowAudit {
  generated_at: string;
  source_files: string[];
  monthly_master_rows: number;
  rutgers_spring_years: number;
  rutgers_span: string;
  fdr_significant_tests_count: number;
  total_tests_count: number;
  trends: TrendRow[];
  snow_secular_eras: SnowEraRow[];
  ablation_summary: AblationRow[];
}

interface AnnualRow {
  year: number;
  rutgers_mam_snow_mkm2: number | null;
  rutgers_mam_snow_anom_std: number | null;
  snow_may_mkm2: number | null;
  soi_may: number | null;
  soi_tendency_may_minus_djf: number | null;
  nino34_tendency_may_minus_djf: number | null;
  all_india_jjas_anom_pct: number | null;
  kerala_onset_days_june1: number | null;
}

interface TestRow {
  group: string;
  timing: string;
  predictor: string;
  target: string;
  span: string;
  n_years: number;
  pearson_r: number;
  spearman_rho: number;
  r_squared_pct: number;
  p_value: number;
  bh_fdr_q: number;
  significant_fdr_005: string;
}

type SeriesKey =
  | 'rutgers_mam_snow_mkm2'
  | 'snow_may_mkm2'
  | 'soi_tendency_may_minus_djf'
  | 'nino34_tendency_may_minus_djf';

const SERIES_META: Array<{
  key: SeriesKey;
  label: string;
  unit: string;
  startYear: number;
  subtitle: string;
}> = [
  {
    key: 'rutgers_mam_snow_mkm2',
    label: 'Rutgers Spring (MAM) Eurasian Snow (Mkm²)',
    unit: 'Mkm²',
    startYear: 1967,
    subtitle:
      'Rapid spring cryosphere retreat across 1967–2026 (−0.436 Mkm²/decade, Mann–Kendall z = −5.06, p < 0.0001) plotted with All-India JJAS rainfall anomaly (%).',
  },
  {
    key: 'snow_may_mkm2',
    label: 'May Late-Spring Eurasian Snow Cover (Mkm²)',
    unit: 'Mkm²',
    startYear: 1967,
    subtitle:
      'Accelerated May Eurasian snowmelt across 1967–2026 (−0.528 Mkm²/decade, z = −5.36, p < 0.0001) while winter (DJF) snow remains flat.',
  },
  {
    key: 'soi_tendency_may_minus_djf',
    label: 'SOI Spring Tendency (May − DJF)',
    unit: 'idx',
    startYear: 1951,
    subtitle:
      'Causal pre-31-May Walker circulation shift strongly forecasts All-India JJAS rainfall (r = +0.381, R² = 14.5%, BH-FDR q = 0.0056).',
  },
  {
    key: 'nino34_tendency_may_minus_djf',
    label: 'Niño 3.4 Spring Tendency (May − DJF, °C)',
    unit: '°C',
    startYear: 1951,
    subtitle:
      'Strongest single causal pre-31-May All-India JJAS predictor across 1951–2024: spring El Niño growth suppresses monsoon rainfall (r = −0.428, R² = 18.3%, FDR q = 0.0017).',
  },
];

const MODEL_SHORT: Record<string, string> = {
  CLIM: 'Clim',
  'ASTRO-14': 'Jyotiṣa',
  'RUTGERS-SNOW': 'Snow Only',
  'SOI-ONLY': 'SOI Only',
  'ENSO-IOD-EQWIN': 'ENSO+IOD+EQ',
  'ENSO-SOI-IOD-EQWIN': '+SOI Coupled',
  'FULL-PHYS-WITH-SNOW': 'All Phys+Snow',
  'FULL-PHYS-PLUS-ASTRO': 'Phys+Jyotiṣa',
};

function toOptNum(v: string | undefined): number | null {
  if (!v || !v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function PhysicalIndicesSnowSection() {
  const [audit, setAudit] = useState<PhysicalSnowAudit | null>(null);
  const [annual, setAnnual] = useState<AnnualRow[]>([]);
  const [tests, setTests] = useState<TestRow[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<SeriesKey>(
    'rutgers_mam_snow_mkm2',
  );
  const [selectedWindow, setSelectedWindow] = useState<
    'Expanding CV (1983–2016)' | 'Holdout (1996–2016)'
  >('Expanding CV (1983–2016)');
  const [testFilter, setTestFilter] = useState<
    'all' | 'fdr' | 'causal' | 'concurrent' | 'snow' | 'soi'
  >('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [auditRes, annRes, testRes] = await Promise.all([
          fetch('/assets/aistudio/physical_indices_snow_audit.json'),
          fetch('/assets/aistudio/physical_indices_snow_annual_1951_2026.csv'),
          fetch('/assets/aistudio/physical_indices_snow_tests.csv'),
        ]);
        if (!auditRes.ok || !annRes.ok || !testRes.ok) {
          throw new Error(
            'Unable to load Multi-Driver Climate Indices & Rutgers Snow datasets.',
          );
        }

        const [auditJson, annText, testText] = await Promise.all([
          auditRes.json() as Promise<PhysicalSnowAudit>,
          annRes.text(),
          testRes.text(),
        ]);

        if (!active) return;

        setAudit(auditJson);
        setAnnual(
          Papa.parse<Record<string, string>>(annText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            year: Number(r.year),
            rutgers_mam_snow_mkm2: toOptNum(r.rutgers_mam_snow_mkm2),
            rutgers_mam_snow_anom_std: toOptNum(r.rutgers_mam_snow_anom_std),
            snow_may_mkm2: toOptNum(r.snow_may_mkm2),
            soi_may: toOptNum(r.soi_may),
            soi_tendency_may_minus_djf: toOptNum(r.soi_tendency_may_minus_djf),
            nino34_tendency_may_minus_djf: toOptNum(
              r.nino34_tendency_may_minus_djf,
            ),
            all_india_jjas_anom_pct: toOptNum(r.all_india_jjas_anom_pct),
            kerala_onset_days_june1: toOptNum(r.kerala_onset_days_june1),
          })),
        );
        setTests(
          Papa.parse<Record<string, string>>(testText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            group: r.group,
            timing: r.timing,
            predictor: r.predictor,
            target: r.target,
            span: r.span,
            n_years: Number(r.n_years),
            pearson_r: Number(r.pearson_r),
            spearman_rho: Number(r.spearman_rho),
            r_squared_pct: Number(r.r_squared_pct),
            p_value: Number(r.p_value),
            bh_fdr_q: Number(r.bh_fdr_q),
            significant_fdr_005: r.significant_fdr_005,
          })),
        );
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load climate indices & Rutgers snow datasets.',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const activeSeriesMeta = useMemo(
    () =>
      SERIES_META.find((s) => s.key === selectedSeries) ?? SERIES_META[0],
    [selectedSeries],
  );

  const chartSeriesData = useMemo(
    () => annual.filter((r) => r.year >= activeSeriesMeta.startYear),
    [annual, activeSeriesMeta.startYear],
  );

  const activeAblationRows = useMemo(
    () =>
      (audit?.ablation_summary ?? []).filter(
        (r) => r.window === selectedWindow,
      ),
    [audit, selectedWindow],
  );

  const ablationChartData = useMemo(
    () =>
      activeAblationRows.map((r) => ({
        ...r,
        short_label: MODEL_SHORT[r.model_id] ?? r.model_id,
      })),
    [activeAblationRows],
  );

  const coupledCvBest = useMemo(
    () =>
      audit?.ablation_summary.find(
        (r) =>
          r.window.includes('Expanding') &&
          r.model_id === 'ENSO-SOI-IOD-EQWIN',
      ),
    [audit],
  );

  const mamSnowTrend = useMemo(
    () =>
      audit?.trends.find((tr) =>
        tr.variable.includes('Rutgers Spring (MAM) Eurasian Snow Cover'),
      ),
    [audit],
  );

  const filteredTests = useMemo(() => {
    const list = tests.filter((t) => {
      if (testFilter === 'fdr') return t.significant_fdr_005 === 'Yes';
      if (testFilter === 'causal') return t.timing.includes('Causal');
      if (testFilter === 'concurrent') return t.timing.includes('Concurrent');
      if (testFilter === 'snow') return t.group.includes('Snow');
      if (testFilter === 'soi') return t.group.includes('SOI');
      return true;
    });
    return [...list].sort((a, b) => a.bh_fdr_q - b.bh_fdr_q);
  }, [tests, testFilter]);

  if (loading) {
    return (
      <div className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-surface)] p-6 text-xs text-[var(--ink-muted)]">
        Loading Multi-Driver Physical Climate Indices (1871–2026) &amp; Rutgers
        Eurasian Snow Cover (1967–2026)…
      </div>
    );
  }

  if (error || !audit) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        {error || 'Unable to render Multi-Driver & Eurasian Snow section.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="Monthly Climate Master Rows"
          value={audit.monthly_master_rows.toLocaleString()}
          footnote="1871–2026 · DMI, SOI, Niño 3.4, EQUINOO & Snow"
          tone="teal"
        />
        <KpiCard
          label="Rutgers Spring Snow Retreat"
          value={
            mamSnowTrend
              ? `${mamSnowTrend.sen_per_decade.toFixed(3)} Mkm²/dec`
              : '−0.436 Mkm²/dec'
          }
          footnote={
            mamSnowTrend
              ? `${audit.rutgers_span} · MK z = ${mamSnowTrend.mk_z.toFixed(2)}, p < 0.0001`
              : '1967–2026 · p < 0.0001'
          }
          tone="blue"
        />
        <KpiCard
          label="Top Causal Expanding CV (+SOI)"
          value={
            coupledCvBest
              ? `r = +${coupledCvBest.pearson_r.toFixed(3)}`
              : 'r = +0.416'
          }
          footnote={
            coupledCvBest
              ? `MSESS +${coupledCvBest.msess_vs_clim.toFixed(3)} · RMSE ${coupledCvBest.rmse_pct}% (1983–2016)`
              : 'MSESS +0.145 · Coupled ENSO+SOI+IOD+EQ'
          }
          tone="teal"
        />
        <KpiCard
          label="BH-FDR Significant Signals"
          value={`${audit.fdr_significant_tests_count} / ${audit.total_tests_count}`}
          footnote="Niño 3.4 & SOI spring tendencies + SOI May Onset"
          tone="default"
        />
      </div>

      {/* Section 1: Rutgers Spring Snow & Causal Spring Tendency Time Series */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="1. Rutgers Spring Eurasian Snow Cover (1967–2026) & Walker / ENSO Spring Tendencies"
          subtitle={activeSeriesMeta.subtitle}
          action={
            <select
              aria-label="Select physical climate or snow series"
              value={selectedSeries}
              onChange={(e) => setSelectedSeries(e.target.value as SeriesKey)}
              className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
            >
              {SERIES_META.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          }
        />

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartSeriesData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11 }}
                domain={['auto', 'auto']}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 11 }}
                unit="%"
              />
              <Tooltip
                formatter={(val, name) => [
                  `${Number(val ?? 0).toFixed(2)}`,
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine
                yAxisId="right"
                y={0}
                stroke="#64748b"
                strokeDasharray="4 4"
              />
              <Bar
                yAxisId="right"
                dataKey="all_india_jjas_anom_pct"
                name="All-India JJAS Rain Anom (%)"
                fill="#bae6fd"
                opacity={0.85}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey={selectedSeries}
                name={activeSeriesMeta.label}
                stroke="#0072BC"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Two side-by-side compact tables: Blanford Secular Shift + Climate Trends */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 overflow-x-auto rounded-md border border-[var(--border-card)]">
            <div className="bg-[var(--bg-inset)] px-3 py-2 border-b border-[var(--border-card)] text-[10.5px] font-mono uppercase tracking-wider text-[var(--ink-secondary)]">
              Blanford (1884) Eurasian Snow–ISMR Secular Check
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-surface-alt)] border-b border-[var(--border-card)] text-[var(--ink-muted)] font-mono text-[10px]">
                  <th className="py-1.5 px-2.5">Era &amp; Target</th>
                  <th className="py-1.5 px-2.5 text-right">r</th>
                  <th className="py-1.5 px-2.5 text-right">p</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
                {audit.snow_secular_eras.map((e) => (
                  <tr
                    key={`${e.era}-${e.span}`}
                    className="hover:bg-[var(--bg-surface-hover)]"
                  >
                    <td className="py-1.5 px-2.5 font-sans text-[var(--ink-primary)]">
                      <div>{e.era}</div>
                      <div className="text-[10px] font-mono text-[var(--ink-muted)]">
                        {e.span} (n = {e.n_years})
                      </div>
                    </td>
                    <td
                      className={`py-1.5 px-2.5 text-right font-semibold ${
                        e.pearson_r < 0 ? 'text-sky-800' : 'text-amber-800'
                      }`}
                    >
                      {e.pearson_r >= 0 ? '+' : ''}
                      {e.pearson_r.toFixed(3)}
                    </td>
                    <td className="py-1.5 px-2.5 text-right">
                      {e.p_value.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="xl:col-span-7 overflow-x-auto rounded-md border border-[var(--border-card)]">
            <div className="bg-[var(--bg-inset)] px-3 py-2 border-b border-[var(--border-card)] text-[10.5px] font-mono uppercase tracking-wider text-[var(--ink-secondary)]">
              Mann–Kendall &amp; Sen&apos;s Slope Multi-Decadal Trends
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-surface-alt)] border-b border-[var(--border-card)] text-[var(--ink-muted)] font-mono text-[10px]">
                  <th className="py-1.5 px-2.5">Index / Snow Metric</th>
                  <th className="py-1.5 px-2.5 text-right">Sen / Decade</th>
                  <th className="py-1.5 px-2.5 text-right">MK z</th>
                  <th className="py-1.5 px-2.5 text-right">p-value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
                {audit.trends.map((tr) => (
                  <tr
                    key={tr.variable}
                    className={
                      tr.mk_p < 0.05
                        ? 'bg-sky-50/50'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }
                  >
                    <td className="py-1.5 px-2.5 font-sans text-[var(--ink-primary)]">
                      <span>{tr.variable}</span>{' '}
                      <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                        ({tr.span})
                      </span>
                    </td>
                    <td
                      className={`py-1.5 px-2.5 text-right font-semibold whitespace-nowrap ${
                        tr.mk_p < 0.05
                          ? tr.sen_per_decade < 0
                            ? 'text-sky-800'
                            : 'text-amber-800'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {tr.sen_per_decade > 0 ? '+' : ''}
                      {tr.sen_per_decade.toFixed(3)} {tr.unit}
                    </td>
                    <td className="py-1.5 px-2.5 text-right">
                      {tr.mk_z > 0 ? '+' : ''}
                      {tr.mk_z.toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2.5 text-right">
                      {tr.mk_p < 0.0001 ? '<0.0001' : tr.mk_p.toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 2: Controlled Pre-31-May Multi-Driver Ablation (1967–2016) */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="2. Controlled Causal Pre-31-May Ablation: Coupled ENSO + SOI + IOD + EQUINOO + Rutgers Snow vs 14 TK Rules"
          subtitle="Strict expanding-origin evaluation over the 1967–2016 satellite snow & astronomical overlap targeting All-India JJAS Rainfall Anomaly (%). Coupling SOI with Niño 3.4 + IOD + EQUINOO yields the strongest full expanding CV skill; adding 14 symbolic Jyotiṣa rules degrades out-of-sample skill."
          action={
            <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] p-0.5 text-xs">
              {(
                ['Expanding CV (1983–2016)', 'Holdout (1996–2016)'] as const
              ).map((win) => (
                <button
                  key={win}
                  type="button"
                  onClick={() => setSelectedWindow(win)}
                  className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    selectedWindow === win
                      ? 'bg-[var(--bg-button)] text-white'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {win}
                </button>
              ))}
            </div>
          }
        />

        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={ablationChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="short_label" tick={{ fontSize: 10.5 }} />
              <YAxis tick={{ fontSize: 11 }} domain={[-0.6, 0.55]} />
              <Tooltip
                formatter={(val, name) => [
                  `${Number(val ?? 0) >= 0 ? '+' : ''}${Number(val ?? 0).toFixed(3)}`,
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={0} stroke="#64748b" />
              <Bar
                dataKey="pearson_r"
                name="Out-of-Sample Pearson r"
                fill="#0072BC"
              />
              <Bar
                dataKey="msess_vs_clim"
                name="MSESS vs Climatology"
                fill="#38bdf8"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Model Predictor Set ({selectedWindow})</th>
                <th className="py-2 px-3 text-right">n</th>
                <th className="py-2 px-3 text-right">MAE (%)</th>
                <th className="py-2 px-3 text-right">RMSE (%)</th>
                <th className="py-2 px-3 text-right">Pearson r</th>
                <th className="py-2 px-3 text-right">MSESS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {activeAblationRows.map((r) => {
                const isBest =
                  (selectedWindow.includes('Expanding') &&
                    r.model_id === 'ENSO-SOI-IOD-EQWIN') ||
                  (selectedWindow.includes('Holdout') &&
                    r.model_id === 'ENSO-IOD-EQWIN');
                return (
                  <tr
                    key={`${r.window}-${r.model_id}`}
                    className={
                      isBest
                        ? 'bg-sky-50/90 font-semibold'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }
                  >
                    <td className="py-2 px-3 font-sans text-[var(--ink-primary)]">
                      {r.model_label}
                    </td>
                    <td className="py-2 px-3 text-right">{r.n_test_years}</td>
                    <td className="py-2 px-3 text-right">
                      {r.mae_pct.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {r.rmse_pct.toFixed(2)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold ${
                        r.pearson_r >= 0.3
                          ? 'text-sky-800'
                          : r.pearson_r < 0
                            ? 'text-amber-800'
                            : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      {r.pearson_r >= 0 ? '+' : ''}
                      {r.pearson_r.toFixed(3)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold ${
                        r.msess_vs_clim > 0
                          ? 'text-sky-800'
                          : 'text-amber-800'
                      }`}
                    >
                      {r.msess_vs_clim >= 0 ? '+' : ''}
                      {r.msess_vs_clim.toFixed(3)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: 48-Test Multi-Driver BH-FDR Audit */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-3">
        <SectionHeading
          title="3. Multi-Driver Physical Climate & Eurasian Snow BH-FDR Audit (48 Tests)"
          subtitle="Direct correlation audit separating strict causal pre-31-May predictors (including spring tendencies & May SOI) from concurrent JJAS diagnostics across All-India JJAS, Northwest India JJAS, and Kerala Monsoon Onset."
          action={
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  ['all', `All (${tests.length})`],
                  ['fdr', `FDR < 0.05 (${audit.fdr_significant_tests_count})`],
                  ['causal', 'Causal Pre-31-May'],
                  ['concurrent', 'Concurrent JJAS'],
                  ['soi', 'SOI / Walker'],
                  ['snow', 'Eurasian Snow'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTestFilter(id)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors ${
                    testFilter === id
                      ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />

        <div className="max-h-[380px] overflow-y-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Predictor</th>
                <th className="py-2 px-3">Timing</th>
                <th className="py-2 px-3">Target</th>
                <th className="py-2 px-3 text-right">n</th>
                <th className="py-2 px-3 text-right">r</th>
                <th className="py-2 px-3 text-right">R²</th>
                <th className="py-2 px-3 text-right">p-value</th>
                <th className="py-2 px-3 text-right">FDR q</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {filteredTests.map((t, idx) => (
                <tr
                  key={`${t.predictor}-${t.target}-${idx}`}
                  className={
                    t.significant_fdr_005 === 'Yes'
                      ? 'bg-sky-50/80'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                  }
                >
                  <td className="py-2 px-3 font-sans font-medium text-[var(--ink-primary)]">
                    <div>{t.predictor}</div>
                    <div className="text-[10px] font-mono text-[var(--ink-muted)]">
                      {t.group} · {t.span}
                    </div>
                  </td>
                  <td className="py-2 px-3 font-sans text-[11px] whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border ${
                        t.timing.includes('Causal')
                          ? 'bg-sky-50 text-sky-900 border-sky-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {t.timing}
                    </span>
                  </td>
                  <td className="py-2 px-3 font-sans text-[var(--ink-secondary)] whitespace-nowrap">
                    {t.target}
                  </td>
                  <td className="py-2 px-3 text-right">{t.n_years}</td>
                  <td className="py-2 px-3 text-right font-semibold">
                    {t.pearson_r >= 0 ? '+' : ''}
                    {t.pearson_r.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {t.r_squared_pct.toFixed(1)}%
                  </td>
                  <td className="py-2 px-3 text-right">
                    {t.p_value < 0.0001 ? '<0.0001' : t.p_value.toFixed(4)}
                  </td>
                  <td className="py-2 px-3 text-right font-semibold">
                    {t.bh_fdr_q < 0.0001 ? '<0.0001' : t.bh_fdr_q.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <NoticeBox variant="info">
        <strong className="block text-[var(--ink-primary)] mb-1">
          Key Scientific Takeaway from 1871–2026 Multi-Driver Telemetry &amp;
          Rutgers Satellite Snow
        </strong>
        Pre-31-May <strong>spring ENSO/Walker tendencies</strong> break through
        the spring predictability barrier: <strong>Niño 3.4 (May − DJF)</strong>{' '}
        (<span className="font-mono">r = −0.428, R² = 18.3%, q = 0.0017</span>)
        and <strong>SOI (May − DJF)</strong> (
        <span className="font-mono">r = +0.381, R² = 14.5%, q = 0.0056</span>)
        strongly forecast All-India JJAS rainfall, while{' '}
        <strong>SOI May</strong> directly accelerates{' '}
        <strong>Kerala Monsoon Onset</strong> (
        <span className="font-mono">r = −0.398, R² = 15.9%, q = 0.0035</span>).
        Meanwhile, Rutgers satellite snow documents steep spring Eurasian snow
        loss (
        <span className="font-mono">−0.436 Mkm²/dec, p &lt; 0.0001</span>) and
        confirms the modern secular breakdown of Blanford&apos;s (1884) inverse
        snow–ISMR link.
      </NoticeBox>
    </div>
  );
}
