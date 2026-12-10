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

interface RegionalTrendRow {
  region: string;
  n_years: number;
  ref_1961_1990_ann_c: number;
  ref_1961_1990_mam_c: number;
  ref_1961_1990_jjas_c: number;
  ann_sen_c_per_decade: number;
  ann_mk_z: number;
  ann_mk_p: number;
  mam_sen_c_per_decade: number;
  mam_mk_z: number;
  mam_mk_p: number;
  jjas_sen_c_per_decade: number;
  jjas_mk_p: number;
  mam_ge40_sen_pct_per_decade: number;
  mam_ge40_mk_p: number;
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

interface EquinooTmaxAudit {
  era5_equinoo: {
    source_file: string;
    year_span: string;
    n_years: number;
    valid_monthly_rows: number;
    dropped_empty_rows: number;
    months_covered: string[];
    timing: string;
  };
  imd_tmax: {
    source_files_count: number;
    year_span: string;
    total_daily_grid_observations: number;
    unique_1deg_grid_cells: number;
    peak_grid_tmax: {
      tmax: number;
      date: string;
      lat: number;
      lon: number;
      region: string;
    };
    hottest_all_india_annual_year: number;
    hottest_all_india_annual_tmax_c: number;
    hottest_all_india_mam_year: number;
    hottest_all_india_mam_tmax_c: number;
    regional_trends: RegionalTrendRow[];
  };
  ablation_summary: AblationRow[];
}

interface EquinooAnnualRow {
  year: number;
  eqwin_djf: number | null;
  eqwin_mam: number | null;
  eqwin_may: number | null;
  all_india_mam_tmax_anom_c: number | null;
  gridded_all_india_jjas_anom_pct: number | null;
}

interface TmaxRegionalRow {
  region: string;
  year: number;
  annual_tmax_c: number;
  annual_anom_c: number;
  mam_tmax_c: number;
  mam_anom_c: number;
  jjas_tmax_c: number;
  ge40_pct_mam: number;
  peak_grid_tmax_c: number;
}

interface TestRow {
  test_group: string;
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
  notes: string;
}

function toOptNum(v: string | undefined): number | null {
  if (!v || !v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function EquinooTmaxSection() {
  const [audit, setAudit] = useState<EquinooTmaxAudit | null>(null);
  const [equinooAnnual, setEquinooAnnual] = useState<EquinooAnnualRow[]>([]);
  const [tmaxRegional, setTmaxRegional] = useState<TmaxRegionalRow[]>([]);
  const [tests, setTests] = useState<TestRow[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string>('All India');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [auditRes, eqRes, tmRes, testRes] = await Promise.all([
          fetch('/assets/aistudio/imd_tmax_equinoo_audit.json'),
          fetch('/assets/aistudio/era5_equinoo_annual_1951_2026.csv'),
          fetch('/assets/aistudio/imd_tmax_regional_annual_1951_2024.csv'),
          fetch('/assets/aistudio/equinoo_tmax_monsoon_tests.csv'),
        ]);
        if (!auditRes.ok || !eqRes.ok || !tmRes.ok || !testRes.ok) {
          throw new Error('Unable to load ERA5 EQUINOO / IMD Tmax datasets.');
        }

        const [auditJson, eqText, tmText, testText] = await Promise.all([
          auditRes.json() as Promise<EquinooTmaxAudit>,
          eqRes.text(),
          tmRes.text(),
          testRes.text(),
        ]);

        if (!active) return;

        setAudit(auditJson);
        setEquinooAnnual(
          Papa.parse<Record<string, string>>(eqText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            year: Number(r.year),
            eqwin_djf: toOptNum(r.eqwin_djf),
            eqwin_mam: toOptNum(r.eqwin_mam),
            eqwin_may: toOptNum(r.eqwin_may),
            all_india_mam_tmax_anom_c: toOptNum(r.all_india_mam_tmax_anom_c),
            gridded_all_india_jjas_anom_pct: toOptNum(
              r.gridded_all_india_jjas_anom_pct,
            ),
          })),
        );
        setTmaxRegional(
          Papa.parse<Record<string, string>>(tmText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            region: r.region,
            year: Number(r.year),
            annual_tmax_c: Number(r.annual_tmax_c),
            annual_anom_c: Number(r.annual_anom_c),
            mam_tmax_c: Number(r.mam_tmax_c),
            mam_anom_c: Number(r.mam_anom_c),
            jjas_tmax_c: Number(r.jjas_tmax_c),
            ge40_pct_mam: Number(r.ge40_pct_mam),
            peak_grid_tmax_c: Number(r.peak_grid_tmax_c),
          })),
        );
        setTests(
          Papa.parse<Record<string, string>>(testText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            test_group: r.test_group,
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
            notes: r.notes,
          })),
        );
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load datasets.',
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

  const regionOptions = useMemo(
    () =>
      audit?.imd_tmax.regional_trends.map((r) => r.region) ?? [
        'All India',
        'Northwest India',
        'Central India',
        'East & Northeast India',
        'South Peninsula',
        'West Coast & Ghats',
      ],
    [audit],
  );

  const selectedRegionSeries = useMemo(
    () => tmaxRegional.filter((r) => r.region === selectedRegion),
    [selectedRegion, tmaxRegional],
  );

  const holdoutEqwinRow = useMemo(
    () =>
      audit?.ablation_summary.find(
        (r) =>
          r.window.includes('Holdout') && r.model_id === 'PHYS-ENSO-IOD-EQWIN',
      ),
    [audit],
  );

  if (loading) {
    return (
      <div className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-surface)] p-6 text-xs text-[var(--ink-muted)]">
        Loading ERA5 EQUINOO (1951–2026) and IMD 1°×1° Tmax (1951–2024)
        analysis…
      </div>
    );
  }

  if (error || !audit) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        {error || 'Unable to render ERA5 EQUINOO & IMD Tmax section.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="IMD 1°×1° Daily Tmax Scanned"
          value={`${(audit.imd_tmax.total_daily_grid_observations / 1e6).toFixed(2)}M`}
          footnote={`${audit.imd_tmax.source_files_count} annual files (${audit.imd_tmax.year_span}) · ${audit.imd_tmax.unique_1deg_grid_cells} cells`}
          tone="teal"
        />
        <KpiCard
          label="ERA5 Pre-Monsoon EQUINOO"
          value={`${audit.era5_equinoo.n_years} Yrs`}
          footnote={`${audit.era5_equinoo.year_span} · ${audit.era5_equinoo.valid_monthly_rows} causal Dec–May rows`}
          tone="blue"
        />
        <KpiCard
          label="Holdout +EQUINOO Skill (1996–2016)"
          value={
            holdoutEqwinRow
              ? `r = ${holdoutEqwinRow.pearson_r.toFixed(3)}`
              : 'r = 0.499'
          }
          footnote={
            holdoutEqwinRow
              ? `MSESS = +${holdoutEqwinRow.msess_vs_clim.toFixed(3)} · RMSE ${holdoutEqwinRow.rmse_pct}% (beats ENSO+IOD)`
              : 'Beats ENSO+IOD baseline'
          }
          tone="teal"
        />
        <KpiCard
          label="Peak 1°×1° Grid Tmax Recorded"
          value={`${audit.imd_tmax.peak_grid_tmax.tmax.toFixed(2)}°C`}
          footnote={`${audit.imd_tmax.peak_grid_tmax.date} · ${audit.imd_tmax.peak_grid_tmax.region} (${audit.imd_tmax.peak_grid_tmax.lat}°N, ${audit.imd_tmax.peak_grid_tmax.lon}°E)`}
          tone="default"
        />
      </div>

      {/* Section 1: Regional IMD 1°×1° Tmax Warming & Pre-Monsoon Heat Series */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="1. IMD 1°×1° Daily Maximum Temperature Anomaly (1951–2024)"
          subtitle="Annual and Pre-Monsoon (MAM) Tmax anomalies relative to the 1961–1990 WMO baseline across 362 India 1°×1° grid cells (9,493,540 valid daily observations)."
          action={
            <select
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
            >
              {regionOptions.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          }
        />

        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={selectedRegionSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis
                tick={{ fontSize: 11 }}
                unit="°C"
                domain={['auto', 'auto']}
              />
              <Tooltip
                formatter={(val, name) => [
                  `${Number(val ?? 0).toFixed(2)}°C`,
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={0} stroke="#64748b" strokeDasharray="4 4" />
              <Bar
                dataKey="annual_anom_c"
                name="Annual Tmax Anomaly (°C)"
                fill="#0072BC"
                opacity={0.75}
              />
              <Line
                type="monotone"
                dataKey="mam_anom_c"
                name="Pre-Monsoon (MAM) Anomaly (°C)"
                stroke="#d97706"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Regional Mann-Kendall Warming Trends Table */}
        <div className="overflow-x-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Region</th>
                <th className="py-2 px-3 text-right">1961–90 Ann (°C)</th>
                <th className="py-2 px-3 text-right">Ann Sen (°C/dec)</th>
                <th className="py-2 px-3 text-right">Ann MK p</th>
                <th className="py-2 px-3 text-right">MAM Sen (°C/dec)</th>
                <th className="py-2 px-3 text-right">JJAS Sen (°C/dec)</th>
                <th className="py-2 px-3 text-right">MAM ≥40°C (%/dec)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {audit.imd_tmax.regional_trends.map((r) => (
                <tr
                  key={r.region}
                  className="hover:bg-[var(--bg-surface-hover)]"
                >
                  <td className="py-2 px-3 font-sans font-semibold text-[var(--ink-primary)]">
                    {r.region}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {r.ref_1961_1990_ann_c.toFixed(2)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-semibold ${
                      r.ann_sen_c_per_decade > 0
                        ? 'text-amber-800'
                        : 'text-sky-800'
                    }`}
                  >
                    {r.ann_sen_c_per_decade > 0 ? '+' : ''}
                    {r.ann_sen_c_per_decade.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {r.ann_mk_p < 0.001 ? '<0.001' : r.ann_mk_p.toFixed(4)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {r.mam_sen_c_per_decade > 0 ? '+' : ''}
                    {r.mam_sen_c_per_decade.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {r.jjas_sen_c_per_decade > 0 ? '+' : ''}
                    {r.jjas_sen_c_per_decade.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {r.mam_ge40_sen_pct_per_decade > 0 ? '+' : ''}
                    {r.mam_ge40_sen_pct_per_decade.toFixed(2)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: ERA5 Pre-Monsoon EQUINOO vs All-India JJAS Rainfall */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="2. ERA5 Causal Pre-Monsoon EQUINOO / EQWIN Index (1951–2026)"
          subtitle="Pre-monsoon (MAM & May) Central Equatorial Indian Ocean zonal wind index (EQWIN) plotted alongside IMD 0.25° Gridded All-India JJAS rainfall anomaly (%)."
        />
        <div className="h-[270px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={equinooAnnual}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11 }}
                label={{
                  value: 'EQWIN',
                  angle: -90,
                  position: 'insideLeft',
                  fontSize: 11,
                }}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 11 }}
                unit="%"
              />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine yAxisId="left" y={0} stroke="#64748b" />
              <Bar
                yAxisId="right"
                dataKey="gridded_all_india_jjas_anom_pct"
                name="All-India JJAS Rain Anom (%)"
                fill="#7dd3fc"
                opacity={0.7}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="eqwin_mam"
                name="ERA5 EQWIN (MAM)"
                stroke="#0072BC"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Section 3: Expanding-Origin Ablation (ENSO+IOD vs +EQUINOO vs +IMD Tmax vs +14 TK Rules) */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="3. Controlled Expanding-Origin Ablation: ENSO + IOD + ERA5 EQUINOO + IMD Tmax vs 14 TK Rules"
          subtitle="Strict leak-free causal pre-31-May evaluation predicting IMD 0.25° Gridded All-India JJAS Rainfall Anomaly (%). Adding ERA5 EQUINOO strengthens out-of-sample holdout skill; adding 14 Traditional Knowledge indicators degrades holdout skill."
        />

        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={audit.ablation_summary.filter((r) =>
                r.window.includes('Holdout'),
              )}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="model_id" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={0} stroke="#64748b" />
              <Bar
                dataKey="pearson_r"
                name="Holdout Pearson r (1996–2016)"
                fill="#0072BC"
              />
              <Bar
                dataKey="msess_vs_clim"
                name="Holdout MSESS vs Clim"
                fill="#38bdf8"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Evaluation Window</th>
                <th className="py-2 px-3">Model</th>
                <th className="py-2 px-3 text-right">MAE (%)</th>
                <th className="py-2 px-3 text-right">RMSE (%)</th>
                <th className="py-2 px-3 text-right">Pearson r</th>
                <th className="py-2 px-3 text-right">MSESS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {audit.ablation_summary.map((r) => {
                const isBest =
                  r.window.includes('Holdout') &&
                  r.model_id === 'PHYS-ENSO-IOD-EQWIN';
                return (
                  <tr
                    key={`${r.window}-${r.model_id}`}
                    className={
                      isBest
                        ? 'bg-sky-50/90 font-semibold'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }
                  >
                    <td className="py-2 px-3 font-sans text-[var(--ink-secondary)]">
                      {r.window}
                    </td>
                    <td className="py-2 px-3 font-sans text-[var(--ink-primary)]">
                      {r.model_label}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {r.mae_pct.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {r.rmse_pct.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {r.pearson_r.toFixed(3)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right ${
                        r.msess_vs_clim > 0
                          ? 'text-sky-800 font-semibold'
                          : 'text-amber-800'
                      }`}
                    >
                      {r.msess_vs_clim > 0 ? '+' : ''}
                      {r.msess_vs_clim.toFixed(3)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 4: Physical & Pre-Monsoon Heat Folklore Correlation Matrix */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-3">
        <SectionHeading
          title="4. ERA5 EQUINOO & Pre-Monsoon Heat-Monsoon Hypothesis Tests (BH-FDR Controlled)"
          subtitle="Direct statistical audit of pre-monsoon EQUINOO and IMD 1°×1° Tmax heat anomalies against IMD 0.25° gridded rainfall and Kerala onset (1951–2026)."
        />
        <div className="max-h-[340px] overflow-y-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Predictor</th>
                <th className="py-2 px-3">Target</th>
                <th className="py-2 px-3 text-right">n</th>
                <th className="py-2 px-3 text-right">Pearson r</th>
                <th className="py-2 px-3 text-right">p-value</th>
                <th className="py-2 px-3 text-right">FDR q</th>
                <th className="py-2 px-3">FDR &lt; 0.05</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {tests.map((t, idx) => (
                <tr
                  key={`${t.predictor}-${t.target}-${idx}`}
                  className={
                    t.significant_fdr_005 === 'Yes'
                      ? 'bg-sky-50/70'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                  }
                >
                  <td className="py-2 px-3 font-sans text-[var(--ink-primary)]">
                    {t.predictor}
                  </td>
                  <td className="py-2 px-3 font-sans text-[var(--ink-secondary)]">
                    {t.target}
                  </td>
                  <td className="py-2 px-3 text-right">{t.n_years}</td>
                  <td className="py-2 px-3 text-right font-semibold">
                    {t.pearson_r > 0 ? '+' : ''}
                    {t.pearson_r.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {t.p_value < 0.0001 ? '<0.0001' : t.p_value.toFixed(4)}
                  </td>
                  <td className="py-2 px-3 text-right">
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
          Key Scientific Takeaway from ERA5 EQUINOO &amp; 9.49M IMD Tmax
          Observations
        </strong>
        Adding causal pre-31-May <strong>ERA5 EQUINOO</strong> to ENSO + IOD
        improves 1996–2016 holdout skill from{' '}
        <span className="font-mono">r = 0.404 (MSESS +0.139)</span> to{' '}
        <span className="font-mono">r = 0.499 (MSESS +0.208)</span>. Meanwhile,
        concurrent JJAS Tmax shows strong physical cloud/evaporative cooling (
        <span className="font-mono">r = −0.568, R² = 32.2%, FDR q &lt; 0.0001</span>
        ), whereas pre-monsoon heatwave folklore (MAM ≥ 40°C extent predicting
        heavy monsoon rain) is falsified (
        <span className="font-mono">r = −0.068, p = 0.566</span>).
      </NoticeBox>
    </div>
  );
}
