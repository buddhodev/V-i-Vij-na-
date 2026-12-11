import React, { useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import { downloadTextFile, toCsvString } from '../data/reports';

interface RegionalTrendRow {
  region: string;
  n_years: number;
  ref_1961_1990_tmin_ann_c: number;
  ref_1961_1990_dtr_ann_c: number;
  tmin_ann_sen_c_per_decade: number;
  tmin_ann_mk_z: number;
  tmin_ann_mk_p: number;
  tmin_mam_sen_c_per_decade: number;
  tmin_mam_mk_p: number;
  tmin_jjas_sen_c_per_decade: number;
  tmin_jjas_mk_p: number;
  tmean_ann_sen_c_per_decade: number;
  tmean_ann_mk_p: number;
  dtr_ann_sen_c_per_decade: number;
  dtr_ann_mk_z: number;
  dtr_ann_mk_p: number;
  dtr_mam_sen_c_per_decade: number;
  dtr_mam_mk_p: number;
  warm25_mam_sen_pct_per_decade: number;
  warm25_mam_mk_p: number;
  cold10_jf_sen_pct_per_decade: number;
  cold10_jf_mk_p: number;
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

interface TminAstroAudit {
  generated_at: string;
  imd_tmin_dtr: {
    source_files_count: number;
    year_span: string;
    total_daily_tmin_observations: number;
    total_paired_dtr_observations: number;
    unique_1deg_grid_cells: number;
    unique_days: number;
    lowest_grid_tmin: {
      tmin: number;
      date: string;
      lat: number;
      lon: number;
      region: string;
    };
    highest_grid_tmin: {
      tmin: number;
      date: string;
      lat: number;
      lon: number;
      region: string;
    };
    warmest_all_india_night_year: number | null;
    warmest_all_india_annual_tmin_c: number | null;
    narrowest_all_india_dtr_year: number | null;
    narrowest_all_india_dtr_c: number | null;
    regional_trends: RegionalTrendRow[];
    fdr_significant_tests_count: number;
    total_tests_count: number;
  };
  astro_1901_2026: {
    annual_file: string;
    daily_file: string;
    annual_years: number;
    daily_rows: number;
    daily_thermal_antecedent_days: number;
    daily_thermal_monsoon_days: number;
    daily_indore_monsoon_days: number;
    supported_tests_count: number;
    weak_tests_count: number;
    total_tests_count: number;
  };
  ablation_summary: AblationRow[];
}

interface RegionalAnnualRow {
  region: string;
  year: number;
  annual_tmin_c: number;
  annual_tmin_anom_c: number;
  mam_tmin_c: number;
  jjas_tmin_c: number;
  annual_tmean_c: number;
  annual_dtr_c: number;
  annual_dtr_anom_c: number;
  mam_dtr_c: number;
  jjas_dtr_c: number;
  warm_night_ge25_pct_mam: number;
  cold_night_le10_pct_jf: number;
}

interface TminTestRow {
  test_group: string;
  timing: string;
  predictor: string;
  target: string;
  span: string;
  n_years: number;
  pearson_r: number;
  spearman_rho: number;
  r_squared_pct: number;
  p_value: number;
  notes: string;
  bh_fdr_q: number;
  significant_fdr_005: string;
}

interface AstroTestRow {
  test_id: string;
  dataset_source: string;
  scale: string;
  target_metric: string;
  hypothesis: string;
  classical_basis: string;
  test_type: string;
  n_obs: number;
  n_active: number;
  effect_value: number;
  effect_units: string;
  ci_95_lo: number | null;
  ci_95_hi: number | null;
  p_value: number;
  bh_fdr_q: number;
  verdict: string;
}

interface ProfileRow {
  profile_type: 'Jupiter_Rashi' | 'Saturn_Rashi' | 'Solar_Nakshatra_Thermal';
  index: number;
  label: string;
  n_obs: number;
  mean_jjas_anom_pct: number | null;
  sd_jjas_anom_pct: number | null;
  mean_tmin_c: number | null;
  mean_tmax_c: number | null;
  mean_dtr_c: number | null;
  warm25_pct: number | null;
  window_tag: string;
}

const REGIONS = [
  'All India',
  'Northwest India',
  'Central India',
  'East & Northeast India',
  'South Peninsula',
  'West Coast & Ghats',
] as const;

const ABLATION_WINDOWS = [
  'Expanding CV (1975–2024)',
  'Extended Holdout (1996–2024)',
  'Recent Decade Holdout (2015–2024)',
] as const;

const MODEL_SHORT: Record<string, string> = {
  CLIM: 'Clim',
  'ASTRO-NEW-15': 'Astro 15',
  'IMD-TMIN-DTR': 'Tmin/DTR',
  'PHYS-OCEAN-ATMOS': 'Ocean+Atmos',
  'PHYS-OCEAN-PLUS-NEW-ASTRO': 'Ocean+Astro',
  'PHYS-OCEAN-PLUS-THERMAL': 'Ocean+Therm',
  'PHYS-ALL-PLUS-NEW-ASTRO': 'All+Astro',
};

function toOptNum(v: string | undefined): number | null {
  if (!v || !v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fmtP(p: number): string {
  if (!Number.isFinite(p)) return '—';
  return p < 0.0001 ? '<0.0001' : p.toFixed(4);
}

export function TminDtrAstroSection() {
  const [audit, setAudit] = useState<TminAstroAudit | null>(null);
  const [regionalAnnual, setRegionalAnnual] = useState<RegionalAnnualRow[]>([]);
  const [tminTests, setTminTests] = useState<TminTestRow[]>([]);
  const [astroTests, setAstroTests] = useState<AstroTestRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);

  const [selectedRegion, setSelectedRegion] =
    useState<(typeof REGIONS)[number]>('All India');
  const [tminFilter, setTminFilter] = useState<
    'all' | 'fdr' | 'causal' | 'concurrent' | 'dtr' | 'tmin'
  >('all');
  const [astroFilter, setAstroFilter] = useState<
    'all' | 'annual' | 'daily_thermal' | 'daily_indore'
  >('all');
  const [profileMode, setProfileMode] = useState<
    'Jupiter_Rashi' | 'Saturn_Rashi' | 'Solar_Nakshatra_Thermal'
  >('Jupiter_Rashi');
  const [selectedWindow, setSelectedWindow] =
    useState<(typeof ABLATION_WINDOWS)[number]>('Extended Holdout (1996–2024)');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [auditRes, regRes, tminRes, astroRes, profRes] =
          await Promise.all([
            fetch('/assets/aistudio/tmin_dtr_astro_1901_2026_audit.json'),
            fetch('/assets/aistudio/imd_tmin_dtr_regional_annual_1951_2024.csv'),
            fetch('/assets/aistudio/imd_tmin_dtr_monsoon_tests.csv'),
            fetch('/assets/aistudio/astro_1901_2026_integrated_tests.csv'),
            fetch('/assets/aistudio/astro_1901_2026_rashi_samvatsara_profile.csv'),
          ]);

        if (
          !auditRes.ok ||
          !regRes.ok ||
          !tminRes.ok ||
          !astroRes.ok ||
          !profRes.ok
        ) {
          throw new Error(
            'Unable to load IMD 1° Tmin/DTR (1951–2024) and 1901–2026 Ephemeris test tables.',
          );
        }

        const [auditJson, regText, tminText, astroText, profText] =
          await Promise.all([
            auditRes.json() as Promise<TminAstroAudit>,
            regRes.text(),
            tminRes.text(),
            astroRes.text(),
            profRes.text(),
          ]);

        if (!active) return;

        setAudit(auditJson);

        setRegionalAnnual(
          Papa.parse<Record<string, string>>(regText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            region: r.region,
            year: Number(r.year),
            annual_tmin_c: Number(r.annual_tmin_c),
            annual_tmin_anom_c: Number(r.annual_tmin_anom_c),
            mam_tmin_c: Number(r.mam_tmin_c),
            jjas_tmin_c: Number(r.jjas_tmin_c),
            annual_tmean_c: Number(r.annual_tmean_c),
            annual_dtr_c: Number(r.annual_dtr_c),
            annual_dtr_anom_c: Number(r.annual_dtr_anom_c),
            mam_dtr_c: Number(r.mam_dtr_c),
            jjas_dtr_c: Number(r.jjas_dtr_c),
            warm_night_ge25_pct_mam: Number(r.warm_night_ge25_pct_mam),
            cold_night_le10_pct_jf: Number(r.cold_night_le10_pct_jf),
          })),
        );

        setTminTests(
          Papa.parse<Record<string, string>>(tminText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            test_group: r.test_group,
            timing: r.timing,
            predictor: r.predictor,
            target: r.target,
            span: r.span,
            n_years: Number(r.n_years),
            pearson_r: Number(r.pearson_r),
            spearman_rho: Number(r.spearman_rho),
            r_squared_pct: Number(r.r_squared_pct),
            p_value: Number(r.p_value),
            notes: r.notes,
            bh_fdr_q: Number(r.bh_fdr_q),
            significant_fdr_005: r.significant_fdr_005,
          })),
        );

        setAstroTests(
          Papa.parse<Record<string, string>>(astroText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            test_id: r.test_id,
            dataset_source: r.dataset_source,
            scale: r.scale,
            target_metric: r.target_metric,
            hypothesis: r.hypothesis,
            classical_basis: r.classical_basis,
            test_type: r.test_type,
            n_obs: Number(r.n_obs),
            n_active: Number(r.n_active),
            effect_value: Number(r.effect_value),
            effect_units: r.effect_units,
            ci_95_lo: toOptNum(r.ci_95_lo),
            ci_95_hi: toOptNum(r.ci_95_hi),
            p_value: Number(r.p_value),
            bh_fdr_q: Number(r.bh_fdr_q),
            verdict: r.verdict,
          })),
        );

        setProfiles(
          Papa.parse<Record<string, string>>(profText, {
            header: true,
            skipEmptyLines: true,
          }).data.map((r) => ({
            profile_type: r.profile_type as ProfileRow['profile_type'],
            index: Number(r.index),
            label: r.label,
            n_obs: Number(r.n_obs),
            mean_jjas_anom_pct: toOptNum(r.mean_jjas_anom_pct),
            sd_jjas_anom_pct: toOptNum(r.sd_jjas_anom_pct),
            mean_tmin_c: toOptNum(r.mean_tmin_c),
            mean_tmax_c: toOptNum(r.mean_tmax_c),
            mean_dtr_c: toOptNum(r.mean_dtr_c),
            warm25_pct: toOptNum(r.warm25_pct),
            window_tag: r.window_tag,
          })),
        );
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load IMD Tmin/DTR & 1901–2026 Ephemeris datasets.',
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

  const activeRegionSeries = useMemo(
    () =>
      regionalAnnual
        .filter((r) => r.region === selectedRegion)
        .sort((a, b) => a.year - b.year),
    [regionalAnnual, selectedRegion],
  );

  const activeRegionTrend = useMemo(
    () =>
      audit?.imd_tmin_dtr.regional_trends.find(
        (tr) => tr.region === selectedRegion,
      ) ?? null,
    [audit, selectedRegion],
  );

  const filteredTminTests = useMemo(() => {
    const list = tminTests.filter((row) => {
      if (tminFilter === 'fdr') return row.significant_fdr_005 === 'Yes';
      if (tminFilter === 'causal') return row.timing.includes('Causal');
      if (tminFilter === 'concurrent') return row.timing.includes('Concurrent');
      if (tminFilter === 'dtr')
        return row.predictor.includes('DTR') || row.test_group.includes('DTR');
      if (tminFilter === 'tmin')
        return (
          row.predictor.includes('Tmin') || row.predictor.includes('Warm Nights')
        );
      return true;
    });
    return [...list].sort((a, b) => a.bh_fdr_q - b.bh_fdr_q);
  }, [tminTests, tminFilter]);

  const filteredAstroTests = useMemo(() => {
    const list = astroTests.filter((row) => {
      if (astroFilter === 'annual') return row.scale.startsWith('Annual');
      if (astroFilter === 'daily_thermal')
        return row.dataset_source.includes('IMD Tmin/Tmax');
      if (astroFilter === 'daily_indore')
        return row.dataset_source.includes('Indore');
      return true;
    });
    return [...list].sort((a, b) => a.p_value - b.p_value);
  }, [astroTests, astroFilter]);

  const activeProfileRows = useMemo(
    () =>
      profiles
        .filter((p) => p.profile_type === profileMode)
        .sort((a, b) => a.index - b.index),
    [profiles, profileMode],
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

  const holdoutOcean = useMemo(
    () =>
      audit?.ablation_summary.find(
        (r) =>
          r.window.includes('1996–2024') && r.model_id === 'PHYS-OCEAN-ATMOS',
      ) ?? null,
    [audit],
  );

  const holdoutOceanPlusAstro = useMemo(
    () =>
      audit?.ablation_summary.find(
        (r) =>
          r.window.includes('1996–2024') &&
          r.model_id === 'PHYS-OCEAN-PLUS-NEW-ASTRO',
      ) ?? null,
    [audit],
  );

  const causalFdrCount = useMemo(
    () =>
      tminTests.filter(
        (r) => r.significant_fdr_005 === 'Yes' && r.timing.includes('Causal'),
      ).length,
    [tminTests],
  );

  const concurrentFdrCount = useMemo(
    () =>
      tminTests.filter(
        (r) =>
          r.significant_fdr_005 === 'Yes' && r.timing.includes('Concurrent'),
      ).length,
    [tminTests],
  );

  const annualAstroCount = useMemo(
    () => astroTests.filter((r) => r.scale.startsWith('Annual')).length,
    [astroTests],
  );
  const dailyThermalAstroCount = useMemo(
    () =>
      astroTests.filter((r) => r.dataset_source.includes('IMD Tmin/Tmax'))
        .length,
    [astroTests],
  );
  const dailyIndoreAstroCount = useMemo(
    () =>
      astroTests.filter((r) => r.dataset_source.includes('Indore')).length,
    [astroTests],
  );

  const handleDownloadTminTests = () => {
    if (!tminTests.length) return;
    const csv = toCsvString(
      Object.keys(tminTests[0]),
      tminTests.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'imd_tmin_dtr_monsoon_tests_1951_2024.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadAstroTests = () => {
    if (!astroTests.length) return;
    const csv = toCsvString(
      Object.keys(astroTests[0]),
      astroTests.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'astro_1901_2026_integrated_tests.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadAblation = () => {
    if (!audit?.ablation_summary.length) return;
    const csv = toCsvString(
      Object.keys(audit.ablation_summary[0]),
      audit.ablation_summary.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'tmin_dtr_astro_ablation_1952_2024.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  if (loading) {
    return (
      <div className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-surface)] p-6 text-xs text-[var(--ink-muted)]">
        Loading IMD 1°×1° Tmin/DTR (1951–2024) &amp; 1901–2026 Sidereal
        Ephemeris test suite…
      </div>
    );
  }

  if (error || !audit) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        {error ||
          'Unable to render IMD 1° Tmin/DTR & 1901–2026 Ephemeris section.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="IMD 1° Tmin & Paired DTR Obs"
          value={`${(audit.imd_tmin_dtr.total_daily_tmin_observations / 1e6).toFixed(2)}M`}
          footnote={`${audit.imd_tmin_dtr.year_span} · ${audit.imd_tmin_dtr.source_files_count} files · ${audit.imd_tmin_dtr.unique_1deg_grid_cells} cells (${(audit.imd_tmin_dtr.total_paired_dtr_observations / 1e6).toFixed(2)}M DTR pairs)`}
          tone="teal"
        />
        <KpiCard
          label="Tmin & DTR BH-FDR Signals"
          value={`${audit.imd_tmin_dtr.fdr_significant_tests_count} / ${audit.imd_tmin_dtr.total_tests_count}`}
          footnote={`${causalFdrCount} causal pre-31-May · ${concurrentFdrCount} concurrent JJAS (q < 0.05)`}
          tone="blue"
        />
        <KpiCard
          label="1901–2026 Ephemeris Tests Passed"
          value={`${audit.astro_1901_2026.supported_tests_count} / ${audit.astro_1901_2026.total_tests_count}`}
          footnote={`${audit.astro_1901_2026.annual_years} yrs · ${audit.astro_1901_2026.daily_rows.toLocaleString()} daily rows · 0 pass FDR or p < 0.05`}
          tone="amber"
        />
        <KpiCard
          label="1996–2024 Holdout (29-Yr)"
          value={
            holdoutOcean
              ? `r = +${holdoutOcean.pearson_r.toFixed(3)}`
              : '—'
          }
          footnote={
            holdoutOcean && holdoutOceanPlusAstro
              ? `Ocean–Atmos MSESS +${holdoutOcean.msess_vs_clim.toFixed(3)} → +${holdoutOceanPlusAstro.msess_vs_clim.toFixed(3)} w/ Astro`
              : 'Full 1952–2024 expanding-origin ablation'
          }
          tone="teal"
        />
      </div>

      {/* Section 1: IMD 1°×1° Nighttime Tmin & Diurnal Temperature Range (DTR) Trends */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="1. IMD 1°×1° Nighttime Minimum Temperature (Tmin) & Diurnal Range (DTR = Tmax − Tmin), 1951–2024"
          subtitle={
            activeRegionTrend
              ? `${selectedRegion} (1961–1990 WMO baseline: Tmin ${activeRegionTrend.ref_1961_1990_tmin_ann_c.toFixed(2)}°C, DTR ${activeRegionTrend.ref_1961_1990_dtr_ann_c.toFixed(2)}°C) · Annual Tmin Sen slope ${activeRegionTrend.tmin_ann_sen_c_per_decade >= 0 ? '+' : ''}${activeRegionTrend.tmin_ann_sen_c_per_decade.toFixed(3)} °C/dec (p=${fmtP(activeRegionTrend.tmin_ann_mk_p)}), DTR slope ${activeRegionTrend.dtr_ann_sen_c_per_decade >= 0 ? '+' : ''}${activeRegionTrend.dtr_ann_sen_c_per_decade.toFixed(3)} °C/dec (p=${fmtP(activeRegionTrend.dtr_ann_mk_p)}).`
              : 'Cell-by-cell daily pairing of IMD 1°×1° Tmin and Tmax across 362 Indian grid cells (1951–2024).'
          }
          action={
            <select
              aria-label="Select IMD region for Tmin and DTR series"
              value={selectedRegion}
              onChange={(e) =>
                setSelectedRegion(e.target.value as (typeof REGIONS)[number])
              }
              className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
            >
              {REGIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          }
        />

        <div className="h-[270px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={activeRegionSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11 }}
                unit="°C"
                domain={['auto', 'auto']}
              />
              <Tooltip
                formatter={(val, name) => [
                  `${Number(val ?? 0) >= 0 ? '+' : ''}${Number(val ?? 0).toFixed(2)} °C`,
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine
                yAxisId="left"
                y={0}
                stroke="#64748b"
                strokeDasharray="4 4"
              />
              <Bar
                yAxisId="left"
                dataKey="annual_dtr_anom_c"
                name="Annual DTR Anomaly (°C)"
                fill="#bae6fd"
                opacity={0.9}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="annual_tmin_anom_c"
                name="Annual Tmin Anomaly (°C)"
                stroke="#0072BC"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">IMD Region (1951–2024)</th>
                <th className="py-2 px-3 text-right">Base Tmin / DTR</th>
                <th className="py-2 px-3 text-right">Ann Tmin / dec</th>
                <th className="py-2 px-3 text-right">JJAS Tmin / dec</th>
                <th className="py-2 px-3 text-right">Ann Tmean / dec</th>
                <th className="py-2 px-3 text-right">Ann DTR / dec</th>
                <th className="py-2 px-3 text-right">MAM DTR / dec</th>
                <th className="py-2 px-3 text-right">Warm ≥25°C (MAM)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {audit.imd_tmin_dtr.regional_trends.map((tr) => {
                const isSel = tr.region === selectedRegion;
                return (
                  <tr
                    key={tr.region}
                    onClick={() =>
                      setSelectedRegion(tr.region as (typeof REGIONS)[number])
                    }
                    className={`cursor-pointer transition-colors ${
                      isSel
                        ? 'bg-sky-50/90 font-semibold'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <td className="py-2 px-3 font-sans font-medium text-[var(--ink-primary)] whitespace-nowrap">
                      {tr.region}
                    </td>
                    <td className="py-2 px-3 text-right text-[var(--ink-muted)] whitespace-nowrap">
                      {tr.ref_1961_1990_tmin_ann_c.toFixed(1)}° /{' '}
                      {tr.ref_1961_1990_dtr_ann_c.toFixed(1)}°
                    </td>
                    <td
                      className={`py-2 px-3 text-right whitespace-nowrap ${
                        tr.tmin_ann_mk_p < 0.05
                          ? 'text-amber-800 font-semibold'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {tr.tmin_ann_sen_c_per_decade >= 0 ? '+' : ''}
                      {tr.tmin_ann_sen_c_per_decade.toFixed(3)}°
                      <span className="text-[10px] text-[var(--ink-muted)] ml-1">
                        ({fmtP(tr.tmin_ann_mk_p)})
                      </span>
                    </td>
                    <td
                      className={`py-2 px-3 text-right whitespace-nowrap ${
                        tr.tmin_jjas_mk_p < 0.05
                          ? 'text-amber-800 font-semibold'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {tr.tmin_jjas_sen_c_per_decade >= 0 ? '+' : ''}
                      {tr.tmin_jjas_sen_c_per_decade.toFixed(3)}°
                    </td>
                    <td
                      className={`py-2 px-3 text-right whitespace-nowrap ${
                        tr.tmean_ann_mk_p < 0.05
                          ? 'text-amber-800 font-semibold'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {tr.tmean_ann_sen_c_per_decade >= 0 ? '+' : ''}
                      {tr.tmean_ann_sen_c_per_decade.toFixed(3)}°
                    </td>
                    <td
                      className={`py-2 px-3 text-right whitespace-nowrap ${
                        tr.dtr_ann_mk_p < 0.05
                          ? tr.dtr_ann_sen_c_per_decade < 0
                            ? 'text-sky-800 font-semibold'
                            : 'text-amber-800 font-semibold'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {tr.dtr_ann_sen_c_per_decade >= 0 ? '+' : ''}
                      {tr.dtr_ann_sen_c_per_decade.toFixed(3)}°
                      <span className="text-[10px] text-[var(--ink-muted)] ml-1">
                        ({fmtP(tr.dtr_ann_mk_p)})
                      </span>
                    </td>
                    <td
                      className={`py-2 px-3 text-right whitespace-nowrap ${
                        tr.dtr_mam_mk_p < 0.05
                          ? 'text-amber-800 font-semibold'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {tr.dtr_mam_sen_c_per_decade >= 0 ? '+' : ''}
                      {tr.dtr_mam_sen_c_per_decade.toFixed(3)}°
                    </td>
                    <td className="py-2 px-3 text-right text-[var(--ink-secondary)] whitespace-nowrap">
                      {tr.warm25_mam_sen_pct_per_decade >= 0 ? '+' : ''}
                      {tr.warm25_mam_sen_pct_per_decade.toFixed(2)}%/dec
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: IMD 1° Tmin, Tmean & DTR Monsoon & Kerala Onset Audit */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-3">
        <SectionHeading
          title={`2. IMD 1°×1° Tmin, Tmean & DTR vs Monsoon Rainfall & Kerala Onset Audit (${tminTests.length} Tests · BH-FDR)`}
          subtitle="Separates strict causal pre-31-May thermal indicators (May DTR, NW India MAM Tmin, MAM Warm Nights ≥25°C, May Tmin) from concurrent JJAS diagnostics across 1951–2024."
          action={
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  ['all', `All (${tminTests.length})`],
                  ['fdr', `FDR < 0.05 (${audit.imd_tmin_dtr.fdr_significant_tests_count})`],
                  ['causal', 'Causal Pre-31-May'],
                  ['concurrent', 'Concurrent JJAS'],
                  ['dtr', 'DTR'],
                  ['tmin', 'Tmin / Warm Nights'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTminFilter(id)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors ${
                    tminFilter === id
                      ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleDownloadTminTests}
                className="inline-flex items-center gap-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)]"
              >
                <Download className="w-3 h-3 text-[var(--accent-teal)]" />
                <span>CSV</span>
              </button>
            </div>
          }
        />

        <div className="max-h-[360px] overflow-y-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Thermal Predictor</th>
                <th className="py-2 px-3">Timing</th>
                <th className="py-2 px-3">Monsoon / Onset Target</th>
                <th className="py-2 px-3 text-right">n</th>
                <th className="py-2 px-3 text-right">r</th>
                <th className="py-2 px-3 text-right">ρ</th>
                <th className="py-2 px-3 text-right">R²</th>
                <th className="py-2 px-3 text-right">p-value</th>
                <th className="py-2 px-3 text-right">FDR q</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {filteredTminTests.map((row, idx) => (
                <tr
                  key={`${row.predictor}-${row.target}-${idx}`}
                  className={
                    row.significant_fdr_005 === 'Yes'
                      ? 'bg-sky-50/80'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                  }
                >
                  <td className="py-2 px-3 font-sans font-medium text-[var(--ink-primary)]">
                    <div>{row.predictor}</div>
                    <div className="text-[10px] font-mono text-[var(--ink-muted)]">
                      {row.notes}
                    </div>
                  </td>
                  <td className="py-2 px-3 font-sans text-[11px] whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border ${
                        row.timing.includes('Causal')
                          ? 'bg-sky-50 text-sky-900 border-sky-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {row.timing}
                    </span>
                  </td>
                  <td className="py-2 px-3 font-sans text-[var(--ink-secondary)] whitespace-nowrap">
                    {row.target}
                  </td>
                  <td className="py-2 px-3 text-right">{row.n_years}</td>
                  <td
                    className={`py-2 px-3 text-right font-semibold ${
                      row.significant_fdr_005 === 'Yes'
                        ? 'text-sky-800'
                        : 'text-[var(--ink-primary)]'
                    }`}
                  >
                    {row.pearson_r >= 0 ? '+' : ''}
                    {row.pearson_r.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 text-right text-[var(--ink-secondary)]">
                    {row.spearman_rho >= 0 ? '+' : ''}
                    {row.spearman_rho.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {row.r_squared_pct.toFixed(1)}%
                  </td>
                  <td className="py-2 px-3 text-right">{fmtP(row.p_value)}</td>
                  <td
                    className={`py-2 px-3 text-right font-semibold ${
                      row.significant_fdr_005 === 'Yes'
                        ? 'text-sky-800'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {fmtP(row.bh_fdr_q)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: 1901–2026 Sidereal Ephemeris Falsification Suite + Rāśi / Solar Nakṣatra Profiles */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title={`3. 1901–2026 Sidereal Ephemeris Multi-Scale Falsification Suite (${astroTests.length} Tests · Annual + Daily)`}
          subtitle="Tests astro_features_annual_1901_2026 (126 yrs: Jupiter/Saturn Rāśis, 60-yr Saṃvatsara, 18.6-yr Rāhu node) & astro_features_daily_1901_2026 (46,021 days: Mayūracitra Antecedent/Monsoon windows, Tithis, Moon/Sun Nakṣatras) against 1901–2024 Gridded JJAS, 1901–2026 Kerala Onset, deseasonalized 1951–2024 daily Tmin/DTR, and 2020–2026 Indore gauges using block bootstrap & circular-shift permutations."
          action={
            <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] p-0.5 text-xs">
              {(
                [
                  ['Jupiter_Rashi', '12 Jupiter Rāśis'],
                  ['Saturn_Rashi', '12 Saturn Rāśis'],
                  ['Solar_Nakshatra_Thermal', '27 Solar Nakṣatras Thermal'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setProfileMode(mode)}
                  className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    profileMode === mode
                      ? 'bg-[var(--bg-button)] text-white'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />

        {/* Profile Chart */}
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)]/40 p-3 space-y-2">
          <div className="text-[11px] font-mono text-[var(--ink-secondary)]">
            {profileMode === 'Jupiter_Rashi'
              ? 'Mean All-India JJAS Rainfall Anomaly (%) by Jupiter Sidereal Rāśi (1901–2024 · One-Way ANOVA F = 1.149, p = 0.331 — Null)'
              : profileMode === 'Saturn_Rashi'
                ? 'Mean All-India JJAS Rainfall Anomaly (%) by Saturn Sidereal Rāśi (1901–2024 · One-Way ANOVA F = 0.933, p = 0.512 — Null)'
                : 'All-India 1°×1° Mean Tmax, Tmin & Diurnal Range (DTR = Tmax − Tmin) Across 27 Solar Nakṣatras (1951–2024 · Seasonal Cycle)'}
          </div>
          <div className="h-[245px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {profileMode === 'Solar_Nakshatra_Thermal' ? (
                <ComposedChart data={activeProfileRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 9.5 }}
                    interval={1}
                    angle={-28}
                    textAnchor="end"
                    height={56}
                  />
                  <YAxis tick={{ fontSize: 11 }} unit="°C" />
                  <Tooltip
                    formatter={(val, name) => [
                      `${Number(val ?? 0).toFixed(2)} °C`,
                      String(name ?? ''),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="mean_dtr_c"
                    name="Mean DTR (°C)"
                    fill="#bae6fd"
                    opacity={0.9}
                  />
                  <Line
                    type="monotone"
                    dataKey="mean_tmax_c"
                    name="Mean Tmax (°C)"
                    stroke="#d97706"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="mean_tmin_c"
                    name="Mean Tmin (°C)"
                    stroke="#0072BC"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              ) : (
                <BarChart data={activeProfileRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10 }}
                    angle={-22}
                    textAnchor="end"
                    height={52}
                  />
                  <YAxis tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip
                    formatter={(val, _name, item) => [
                      `${Number(val ?? 0) >= 0 ? '+' : ''}${Number(val ?? 0).toFixed(2)}% (n = ${item?.payload?.n_obs ?? '—'}, ${item?.payload?.window_tag ?? ''})`,
                      'Mean JJAS Anom',
                    ]}
                  />
                  <ReferenceLine y={0} stroke="#64748b" />
                  <Bar dataKey="mean_jjas_anom_pct" name="Mean JJAS Anom (%)">
                    {activeProfileRows.map((entry) => (
                      <Cell
                        key={`${entry.profile_type}-${entry.index}`}
                        fill={
                          entry.window_tag.includes('Watery')
                            ? '#0072BC'
                            : entry.window_tag.includes('Fiery')
                              ? '#d97706'
                              : '#94a3b8'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
          {profileMode !== 'Solar_Nakshatra_Thermal' && (
            <div className="flex flex-wrap items-center gap-4 text-[10.5px] font-mono text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#0072BC]" />
                Watery Rāśi (4/8/12)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#d97706]" />
                Fiery Rāśi (1/5/9)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#94a3b8]" />
                Earth / Air Rāśi
              </span>
            </div>
          )}
        </div>

        {/* Filter bar + 29-test falsification table */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                ['all', `All Ephemeris Tests (${astroTests.length})`],
                ['annual', `Annual 1901–2026 (${annualAstroCount})`],
                [
                  'daily_thermal',
                  `Daily Mayūracitra Thermal (${dailyThermalAstroCount})`,
                ],
                ['daily_indore', `Daily Indore Gauges (${dailyIndoreAstroCount})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAstroFilter(id)}
                className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors ${
                  astroFilter === id
                    ? 'bg-[var(--bg-button)] text-white border-[var(--border-strong)]'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleDownloadAstroTests}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)]"
          >
            <Download className="w-3 h-3 text-[var(--accent-teal)]" />
            <span>Ephemeris Tests CSV</span>
          </button>
        </div>

        <div className="max-h-[390px] overflow-y-auto rounded-md border border-[var(--border-card)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[var(--bg-inset)] border-b border-[var(--border-card)] text-[var(--ink-secondary)] font-mono uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Test Hypothesis &amp; Classical Basis</th>
                <th className="py-2 px-3">Scale &amp; Target</th>
                <th className="py-2 px-3 text-right">n (Active)</th>
                <th className="py-2 px-3 text-right">Effect [95% Boot CI]</th>
                <th className="py-2 px-3 text-right">p-value</th>
                <th className="py-2 px-3 text-right">FDR q</th>
                <th className="py-2 px-3 text-right">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {filteredAstroTests.map((t) => (
                <tr
                  key={t.test_id}
                  className="hover:bg-[var(--bg-surface-hover)]"
                >
                  <td className="py-2 px-3 font-sans">
                    <div className="font-medium text-[var(--ink-primary)]">
                      {t.hypothesis}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--ink-muted)]">
                      {t.test_id} · {t.classical_basis}
                    </div>
                  </td>
                  <td className="py-2 px-3 font-sans text-[11px] text-[var(--ink-secondary)]">
                    <div className="font-medium text-[var(--ink-primary)]">
                      {t.scale}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--ink-muted)]">
                      {t.target_metric}
                    </div>
                  </td>
                  <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-secondary)]">
                    {t.n_obs.toLocaleString()}{' '}
                    <span className="text-[10px] text-[var(--ink-muted)]">
                      ({t.n_active.toLocaleString()})
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right whitespace-nowrap">
                    <div className="font-semibold text-[var(--ink-primary)]">
                      {t.effect_value > 0 ? '+' : ''}
                      {t.effect_value} {t.effect_units}
                    </div>
                    {t.ci_95_lo !== null && t.ci_95_hi !== null && (
                      <div className="text-[10px] text-[var(--ink-muted)]">
                        [{t.ci_95_lo}, {t.ci_95_hi}]
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right">{fmtP(t.p_value)}</td>
                  <td className="py-2 px-3 text-right font-semibold text-[var(--ink-muted)]">
                    {fmtP(t.bh_fdr_q)}
                  </td>
                  <td className="py-2 px-3 text-right font-sans whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-medium ${
                        t.verdict === 'supported'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : t.verdict.startsWith('weak')
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {t.verdict}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 4: Extended Causal Pre-31-May Expanding-Origin Ablation (1952–2024) */}
      <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-4">
        <SectionHeading
          title="4. Extended Causal Pre-31-May Expanding-Origin Ablation (1952–2024 · Full 50 / 29 / 10-Yr Windows)"
          subtitle="Strict leak-free expanding-origin Ridge forecasts targeting All-India 0.25° Gridded JJAS Rainfall Anomaly (%) using strictly causal pre-31-May Ocean–Atmos (ENSO+SOI+IOD), IMD 1° Tmin/Tmax/DTR, and 15 pre-31-May ephemeris features extracted from astro_features_daily_1901_2026 & Samvatsara_Cycle_60."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-inset)] p-0.5 text-xs">
                {ABLATION_WINDOWS.map((win) => (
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
              <button
                type="button"
                onClick={handleDownloadAblation}
                className="inline-flex items-center gap-1 rounded border border-[var(--border-card)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                <span>Ablation CSV</span>
              </button>
            </div>
          }
        />

        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={ablationChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="short_label" tick={{ fontSize: 10.5 }} />
              <YAxis tick={{ fontSize: 11 }} domain={[-0.45, 0.65]} />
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
                <th className="py-2 px-3">
                  Model Predictor Set ({selectedWindow})
                </th>
                <th className="py-2 px-3 text-right">n</th>
                <th className="py-2 px-3 text-right">MAE (%)</th>
                <th className="py-2 px-3 text-right">RMSE (%)</th>
                <th className="py-2 px-3 text-right">Pearson r</th>
                <th className="py-2 px-3 text-right">MSESS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums font-mono">
              {activeAblationRows.map((r) => {
                const isBest = r.model_id === 'PHYS-OCEAN-ATMOS';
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

      <NoticeBox variant="info">
        <strong className="block text-[var(--ink-primary)] mb-1">
          Key Scientific Takeaway from IMD 1° Tmin/DTR (1951–2024) &amp;
          1901–2026 Ephemeris Integration
        </strong>
        Pairing{' '}
        <span className="font-mono">
          {(
            audit.imd_tmin_dtr.total_paired_dtr_observations / 1e6
          ).toFixed(2)}
          M
        </span>{' '}
        daily 1°×1° Tmax–Tmin observations uncovers{' '}
        <strong>
          {audit.imd_tmin_dtr.fdr_significant_tests_count} BH-FDR-significant
          physical signals
        </strong>{' '}
        ({causalFdrCount} strictly causal pre-31-May—led by All-India May DTR
        forecasting Kerala onset and MAM warm nights / May Tmin forecasting JJAS
        rainfall—plus {concurrentFdrCount} concurrent JJAS diagnostics led by
        monsoon DTR collapse at <span className="font-mono">r = −0.681</span>),
        alongside sharp regional warming in South Peninsula, Central, East/NE,
        and West Coast nights and DTR narrowing in Northwest India. In contrast,
        across{' '}
        <strong>
          {audit.astro_1901_2026.total_tests_count} multi-scale sidereal
          ephemeris tests
        </strong>{' '}
        spanning 126 annual years and{' '}
        <span className="font-mono">
          {audit.astro_1901_2026.daily_rows.toLocaleString()}
        </span>{' '}
        daily ephemeris rows (including Jupiter/Saturn 12-Rāśi ANOVAs, 60-year
        Saṃvatsara, 18.6-year Rāhu lunar node, and deseasonalized Mayūracitra
        daily Tmin/DTR and Indore tests),{' '}
        <strong>
          {audit.astro_1901_2026.supported_tests_count} /{' '}
          {audit.astro_1901_2026.total_tests_count} survive BH-FDR
        </strong>
        , and appending the 15 pre-31-May ephemeris features to the coupled
        ENSO+SOI+IOD baseline consistently reduces out-of-sample skill across
        all three extended windows (1975–2024, 1996–2024, and 2015–2024).
      </NoticeBox>
    </div>
  );
}
