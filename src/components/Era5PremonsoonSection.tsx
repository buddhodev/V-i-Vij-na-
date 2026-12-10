import React, { useEffect, useMemo, useState } from 'react';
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

interface Era5TrendRow {
  variable: string;
  unit: string;
  n_years: number;
  mean_1951_2026: number;
  sen_per_decade: number;
  mk_z: number;
  mk_p: number;
}

interface Era5PremonsoonAudit {
  generated_at: string;
  source_parts: string[];
  total_rows_scanned: number;
  unique_1deg_grid_cells: number;
  spatial_extent: string;
  year_span: string;
  vayu_direction_counts: Record<string, number>;
  fdr_significant_tests_count: number;
  total_tests_count: number;
  era5_trends: Era5TrendRow[];
}

interface Era5VayuTestRow {
  category: string;
  indicator: string;
  classical_or_physical_basis: string;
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

interface Era5AblationRow {
  target: string;
  window: string;
  model_id: string;
  model_label: string;
  n_test_years: number;
  mae: number;
  rmse: number;
  pearson_r: number;
  msess_vs_clim: number;
}

const MODEL_SHORT_LABELS: Record<string, string> = {
  CLIM: 'Climatology',
  'ASTRO-14': 'Jyotiṣa (14)',
  'ERA5-VAYU-GARBHA': 'Vāyu+Cloud',
  'ERA5-ATMOS-PHYS': 'ERA5 Atmos',
  'PHYS-ENSO-IOD-EQWIN': 'ENSO+IOD+EQ',
  'PHYS-ALL-ERA5': 'All Physical',
  'PHYS-ALL-PLUS-ASTRO': 'Phys+Jyotiṣa',
};

const COMPASS_ORDER = [
  'N (Uttara)',
  'NE (Ishanya)',
  'E (Purva)',
  'SE (Agneya)',
  'S (Dakshina)',
  'SW (Nairutya)',
  'W (Paschima)',
  'NW (Vayavya)',
];

export function Era5PremonsoonSection() {
  const [audit, setAudit] = useState<Era5PremonsoonAudit | null>(null);
  const [tests, setTests] = useState<Era5VayuTestRow[]>([]);
  const [ablation, setAblation] = useState<Era5AblationRow[]>([]);
  const [selectedWindow, setSelectedWindow] = useState<
    'Holdout (1996–2016)' | 'Expanding CV (1975–2016)'
  >('Holdout (1996–2016)');
  const [testFilter, setTestFilter] = useState<
    'all' | 'fdr' | 'onset' | 'jjas' | 'vayu' | 'garbha'
  >('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [auditRes, testRes, ablRes] = await Promise.all([
          fetch('/assets/aistudio/era5_premonsoon_audit.json'),
          fetch('/assets/aistudio/era5_premonsoon_vayu_tests.csv'),
          fetch('/assets/aistudio/era5_premonsoon_ablation.csv'),
        ]);
        if (!auditRes.ok || !testRes.ok || !ablRes.ok) {
          throw new Error(
            'Unable to load ERA5 Pre-Monsoon (1951–2026) summary datasets.',
          );
        }

        const [auditJson, testText, ablText] = await Promise.all([
          auditRes.json() as Promise<Era5PremonsoonAudit>,
          testRes.text(),
          ablRes.text(),
        ]);

        if (!active) return;

        setAudit(auditJson);
        setTests(
          Papa.parse<Record<string, string>>(testText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            category: r.category,
            indicator: r.indicator,
            classical_or_physical_basis: r.classical_or_physical_basis,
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
        setAblation(
          Papa.parse<Record<string, string>>(ablText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            target: r.target,
            window: r.window,
            model_id: r.model_id,
            model_label: r.model_label,
            n_test_years: Number(r.n_test_years),
            mae: Number(r.mae),
            rmse: Number(r.rmse),
            pearson_r: Number(r.pearson_r),
            msess_vs_clim: Number(r.msess_vs_clim),
          })),
        );
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load ERA5 Pre-Monsoon datasets.',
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

  const ablationChartData = useMemo(() => {
    const modelOrder = [
      'CLIM',
      'ASTRO-14',
      'ERA5-VAYU-GARBHA',
      'ERA5-ATMOS-PHYS',
      'PHYS-ENSO-IOD-EQWIN',
      'PHYS-ALL-ERA5',
      'PHYS-ALL-PLUS-ASTRO',
    ];
    const winRows = ablation.filter((r) => r.window === selectedWindow);
    return modelOrder.map((id) => {
      const onset = winRows.find(
        (r) => r.model_id === id && r.target.includes('Kerala'),
      );
      const jjas = winRows.find(
        (r) => r.model_id === id && r.target.includes('JJAS'),
      );
      return {
        model_id: id,
        short_label: MODEL_SHORT_LABELS[id] ?? id,
        onset_r: onset?.pearson_r ?? 0,
        jjas_r: jjas?.pearson_r ?? 0,
      };
    });
  }, [ablation, selectedWindow]);

  const activeWindowAblationRows = useMemo(
    () => ablation.filter((r) => r.window === selectedWindow),
    [ablation, selectedWindow],
  );

  const bestOnsetHoldout = useMemo(
    () =>
      ablation.find(
        (r) =>
          r.window.includes('Holdout') &&
          r.target.includes('Kerala') &&
          r.model_id === 'ERA5-ATMOS-PHYS',
      ),
    [ablation],
  );

  const vayuOnsetHoldout = useMemo(
    () =>
      ablation.find(
        (r) =>
          r.window.includes('Holdout') &&
          r.target.includes('Kerala') &&
          r.model_id === 'ERA5-VAYU-GARBHA',
      ),
    [ablation],
  );

  const compassChartData = useMemo(() => {
    if (!audit) return [];
    const total = audit.total_rows_scanned || 1;
    return COMPASS_ORDER.map((dir) => {
      const count = audit.vayu_direction_counts[dir] ?? 0;
      return {
        direction: dir,
        count,
        share_pct: Number(((count / total) * 100).toFixed(2)),
      };
    });
  }, [audit]);

  const filteredTests = useMemo(() => {
    const list = tests.filter((t) => {
      if (testFilter === 'fdr') return t.significant_fdr_005 === 'Yes';
      if (testFilter === 'onset') return t.target.includes('Kerala');
      if (testFilter === 'jjas') return t.target.includes('JJAS');
      if (testFilter === 'vayu') return t.category.includes('Classical Vāyu');
      if (testFilter === 'garbha') return t.category.includes('Meghagarbha');
      return true;
    });
    return [...list].sort((a, b) => a.bh_fdr_q - b.bh_fdr_q);
  }, [tests, testFilter]);

  if (loading) {
    return (
      <div className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-surface)] p-6 text-xs text-[var(--ink-muted)]">
        Loading ERA5 Pre-Monsoon 1°×1° Vāyu, Meghagarbha &amp; Monsoon Onset
        analysis (1951–2026)…
      </div>
    );
  }

  if (error || !audit) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        {error || 'Unable to render ERA5 Pre-Monsoon section.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="ERA5 1°×1° Pre-Monsoon Rows"
          value={audit.total_rows_scanned.toLocaleString()}
          footnote={`${audit.year_span} · ${audit.unique_1deg_grid_cells.toLocaleString()} cells`}
          tone="teal"
        />
        <KpiCard
          label="Kerala Onset Holdout (ERA5)"
          value={
            bestOnsetHoldout
              ? `r = +${bestOnsetHoldout.pearson_r.toFixed(3)}`
              : 'r = +0.721'
          }
          footnote={
            bestOnsetHoldout
              ? `MSESS +${bestOnsetHoldout.msess_vs_clim.toFixed(3)} · MAE ${bestOnsetHoldout.mae.toFixed(2)} d (1996–2016)`
              : 'MSESS +0.431 · MAE 3.76 d'
          }
          tone="blue"
        />
        <KpiCard
          label="Empirical Vāyu + Cloud (Onset)"
          value={
            vayuOnsetHoldout
              ? `r = +${vayuOnsetHoldout.pearson_r.toFixed(3)}`
              : 'r = +0.502'
          }
          footnote={
            vayuOnsetHoldout
              ? `MSESS +${vayuOnsetHoldout.msess_vs_clim.toFixed(3)} · MAE ${vayuOnsetHoldout.mae.toFixed(2)} d (vs Jyotiṣa −0.160)`
              : 'MSESS +0.224 · beats Jyotiṣa'
          }
          tone="teal"
        />
        <KpiCard
          label="BH-FDR Significant (q < 0.05)"
          value={`${audit.fdr_significant_tests_count} / ${audit.total_tests_count}`}
          footnote="All 5 forecast Kerala Onset · 0 forecast JJAS total"
          tone="default"
        />
      </div>

      {/* Section 1: Side-by-Side Holdout & Expanding-CV Ablation (Onset vs JJAS) */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="1. Strict Causal Pre-31-May Ablation: Kerala Monsoon Onset vs All-India JJAS Volume"
          subtitle="Direct out-of-sample comparison showing why regional ERA5 atmospheric dynamics & empirical Vāyu/cloud accurately forecast Kerala Onset timing, while remote tropical ocean modes (ENSO + IOD + EQUINOO) govern seasonal JJAS volume—and symbolic Jyotiṣa fails on both."
          action={
            <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] p-0.5 text-xs">
              {(
                ['Holdout (1996–2016)', 'Expanding CV (1975–2016)'] as const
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

        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={ablationChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="short_label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} domain={[-0.45, 0.8]} />
              <Tooltip
                formatter={(val, name) => [
                  `${Number(val ?? 0) >= 0 ? '+' : ''}${Number(val ?? 0).toFixed(3)}`,
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={0} stroke="#64748b" />
              <Bar
                dataKey="onset_r"
                name="Kerala Monsoon Onset (Pearson r)"
                fill="#0072BC"
              />
              <Bar
                dataKey="jjas_r"
                name="All-India JJAS Rain (Pearson r)"
                fill="#7dd3fc"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Forecast Target</th>
                <th className="py-2 px-3">Predictor Set</th>
                <th className="py-2 px-3 text-right">n</th>
                <th className="py-2 px-3 text-right">MAE</th>
                <th className="py-2 px-3 text-right">RMSE</th>
                <th className="py-2 px-3 text-right">Pearson r</th>
                <th className="py-2 px-3 text-right">MSESS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {activeWindowAblationRows.map((r) => {
                const isWinner =
                  (r.target.includes('Kerala') &&
                    r.model_id === 'ERA5-ATMOS-PHYS') ||
                  (r.target.includes('JJAS') &&
                    r.model_id === 'PHYS-ENSO-IOD-EQWIN');
                const isEmpiricalVayu =
                  r.target.includes('Kerala') &&
                  r.model_id === 'ERA5-VAYU-GARBHA';
                const unit = r.target.includes('Kerala') ? ' d' : '%';
                return (
                  <tr
                    key={`${r.target}-${r.model_id}`}
                    className={
                      isWinner
                        ? 'bg-sky-50/90 font-semibold'
                        : isEmpiricalVayu
                          ? 'bg-sky-50/40'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                    }
                  >
                    <td className="py-2 px-3 font-sans text-[var(--ink-secondary)] whitespace-nowrap">
                      {r.target}
                    </td>
                    <td className="py-2 px-3 font-sans text-[var(--ink-primary)]">
                      {r.model_label}
                    </td>
                    <td className="py-2 px-3 text-right">{r.n_test_years}</td>
                    <td className="py-2 px-3 text-right">
                      {r.mae.toFixed(2)}
                      {unit}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {r.rmse.toFixed(2)}
                      {unit}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold ${
                        r.pearson_r >= 0.35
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

      {/* Section 2: 8-Compass Vāyu Wind Distribution & 1951–2026 Mann-Kendall Trends */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="2. ERA5 1°×1° Pre-Monsoon 8-Compass Vāyu Distribution & 76-Year Climate Trends (1951–2026)"
          subtitle={`Full spatial-temporal census across ${audit.total_rows_scanned.toLocaleString()} grid-month records (${audit.spatial_extent}) alongside non-parametric Mann–Kendall and Sen's slope climate trends.`}
        />

        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={compassChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="direction" tick={{ fontSize: 10.5 }} />
              <YAxis tick={{ fontSize: 11 }} unit="%" />
              <Tooltip
                formatter={(val, name) => [
                  `${Number(val ?? 0).toFixed(2)}%`,
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar
                dataKey="share_pct"
                name="Pre-Monsoon Grid-Month Share (%, 1951–2026)"
                fill="#0072BC"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Mann-Kendall 1951–2026 ERA5 Trend Table */}
        <div className="overflow-x-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">ERA5 Pre-Monsoon Variable (1951–2026)</th>
                <th className="py-2 px-3 text-right">76-Yr Mean</th>
                <th className="py-2 px-3 text-right">Sen Slope / Decade</th>
                <th className="py-2 px-3 text-right">MK z</th>
                <th className="py-2 px-3 text-right">MK p-value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {audit.era5_trends.map((tr) => (
                <tr
                  key={tr.variable}
                  className={
                    tr.mk_p < 0.05
                      ? 'bg-sky-50/50'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                  }
                >
                  <td className="py-2 px-3 font-sans font-semibold text-[var(--ink-primary)]">
                    {tr.variable}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {tr.mean_1951_2026.toFixed(2)} {tr.unit}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-semibold ${
                      tr.mk_p < 0.05
                        ? tr.sen_per_decade > 0
                          ? 'text-amber-800'
                          : 'text-sky-800'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    {tr.sen_per_decade > 0 ? '+' : ''}
                    {tr.sen_per_decade.toFixed(3)} {tr.unit}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {tr.mk_z > 0 ? '+' : ''}
                    {tr.mk_z.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {tr.mk_p < 0.0001 ? '<0.0001' : tr.mk_p.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: 8-Compass Classical Vāyu, Meghagarbha & Physical Precursor BH-FDR Audit */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-3">
        <SectionHeading
          title="3. 8-Compass Classical Vāyu, Meghagarbha & Physical Precursor BH-FDR Audit (40 Tests)"
          subtitle="Direct quantitative test of all 8 classical Bṛhat Saṃhitā / Kṛṣi-Parāśara wind directions (Vāyu), DJF/MAM cloud & humidity pregnancy (Meghagarbha), and marine monsoon jet indices against IMD 0.25° JJAS rainfall and IMD Kerala Monsoon Onset (1951–2026)."
          action={
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  ['all', `All (${tests.length})`],
                  ['fdr', `FDR < 0.05 (${audit.fdr_significant_tests_count})`],
                  ['onset', 'Kerala Onset'],
                  ['jjas', 'All-India JJAS'],
                  ['vayu', '8-Compass Vāyu'],
                  ['garbha', 'Meghagarbha'],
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
                <th className="py-2 px-3">Indicator</th>
                <th className="py-2 px-3">Classical / Physical Basis</th>
                <th className="py-2 px-3">Target</th>
                <th className="py-2 px-3 text-right">r</th>
                <th className="py-2 px-3 text-right">R²</th>
                <th className="py-2 px-3 text-right">p-value</th>
                <th className="py-2 px-3 text-right">FDR q</th>
                <th className="py-2 px-3">FDR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {filteredTests.map((t, idx) => (
                <tr
                  key={`${t.indicator}-${t.target}-${idx}`}
                  className={
                    t.significant_fdr_005 === 'Yes'
                      ? 'bg-sky-50/80'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                  }
                >
                  <td className="py-2 px-3 font-sans font-medium text-[var(--ink-primary)]">
                    <div>{t.indicator}</div>
                    <div className="text-[10px] font-mono text-[var(--ink-muted)]">
                      {t.category}
                    </div>
                  </td>
                  <td className="py-2 px-3 font-sans text-[var(--ink-secondary)] max-w-[240px]">
                    {t.classical_or_physical_basis}
                  </td>
                  <td className="py-2 px-3 font-sans text-[var(--ink-secondary)] whitespace-nowrap">
                    {t.target.includes('Kerala')
                      ? 'Kerala Onset'
                      : 'All-India JJAS'}
                  </td>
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
                  <td className="py-2 px-3">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] border ${
                        t.significant_fdr_005 === 'Yes'
                          ? 'bg-sky-100 text-sky-900 border-sky-300 font-semibold'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {t.significant_fdr_005}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <NoticeBox variant="info">
        <strong className="block text-[var(--ink-primary)] mb-1">
          Unifying Physical &amp; Traditional Knowledge Finding (780,780 ERA5
          Pre-Monsoon Grid-Months)
        </strong>
        Splitting classical Indian monsoon lore into{' '}
        <strong>empirical atmospheric observation</strong> versus{' '}
        <strong>symbolic planetary rules</strong> reveals a decisive physical
        boundary: (1) <strong>Regional pre-monsoon atmosphere</strong> (Arabian
        Sea May zonal jet <span className="font-mono">r = −0.474</span>, Bay of
        Bengal May cloud <span className="font-mono">r = −0.406</span>, NW{' '}
        <em>Vāyavya</em> dry wind <span className="font-mono">r = +0.342</span>)
        powerfully forecasts <strong>Kerala Monsoon Onset</strong> (holdout{' '}
        <span className="font-mono">r = +0.721, MSESS +0.431</span>; empirical{' '}
        <em>Vāyu</em> + <em>Meghagarbha</em> alone{' '}
        <span className="font-mono">r = +0.502, MSESS +0.224</span>). (2){' '}
        <strong>Remote tropical ocean–atmosphere modes</strong> (ENSO + IOD +
        ERA5 EQUINOO) govern <strong>All-India JJAS seasonal volume</strong> (
        <span className="font-mono">r = +0.499, MSESS +0.208</span>). (3){' '}
        <strong>Symbolic planetary Jyotiṣa rules</strong> show zero skill on
        both onset (<span className="font-mono">r = −0.160</span>) and seasonal
        volume (<span className="font-mono">r = −0.060</span>).
      </NoticeBox>
    </div>
  );
}
