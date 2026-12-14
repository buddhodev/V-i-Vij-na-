import React, { useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';
import { Download } from 'lucide-react';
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

interface PrecessionHypothesisRow {
  pair_id: string;
  tier: string;
  family: string;
  rule_label: string;
  target_label: string;
  span: string;
  n_years: number;
  sidereal_r: number;
  sidereal_partial_r: number;
  sidereal_boot_p: number;
  sidereal_fdr_q: number;
  epoch550_r: number;
  epoch550_partial_r: number;
  epoch550_boot_p: number;
  epoch550_fdr_q: number;
  tropical_r: number;
  tropical_partial_r: number;
  tropical_boot_p: number;
  tropical_fdr_q: number;
  delta_abs_r_550_vs_sid: number;
  delta_abs_r_trop_vs_sid: number;
  verdict: string;
}

interface SolarWindowRow {
  frame: string;
  label: string;
  shift_deg_2026: number;
  shift_days_2026: number;
  mula_bharani_window_2024: string;
  ardra_svati_window_2024: string;
  ardra_svati_jjas_day_overlap_pct: number;
  ardra_svati_mean_rain_mm: number;
  jjas_mean_rain_mm: number;
  corr_ardra_svati_vs_jjas: number;
}

interface IndorePrecessionRow {
  frame: string;
  mean_ante_mm: number;
  mean_ardra_svati_mm: number;
  mean_jjas_mm: number;
  capture_ratio_pct: number;
  yearly: Array<{ year: number; anteMm: number; monMm: number; jjasMm: number }>;
}

interface HoldoutPrecessionRow {
  window: string;
  model_group: string;
  frame: string;
  r: number;
  rmse_pct: number;
  mae_pct: number;
  tercile_hit_pct: number;
  hss: number;
  rpss: number;
}

interface PrecessionSummary {
  generated_at: string;
  precession_constants: {
    iau2006_rate_arcsec_per_yr: number;
    lahiri_ayanamsa_2026_deg: number;
    lahiri_ayanamsa_2026_days: number;
    varahamihira_550ce_to_2026_deg: number;
    varahamihira_550ce_to_2026_days: number;
    gargi_100bce_to_2026_deg: number;
    gargi_100bce_to_2026_days: number;
  };
  counts: {
    total_paired_rules: number;
    total_frame_tests_fdr: number;
    tier2_pairs: number;
    tier3_pairs: number;
    tier3_pass_sidereal_q10: number;
    tier3_pass_550ce_q10: number;
    tier3_pass_tropical_q10: number;
  };
  solar_window_alignment: SolarWindowRow[];
  indore_daily_precession: IndorePrecessionRow[];
  holdout_precession_ablation: HoldoutPrecessionRow[];
}

const fmtSigned = (v: number, digits = 3) =>
  Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(digits)}` : '—';

export function PrecessionAblationSection() {
  const [rows, setRows] = useState<PrecessionHypothesisRow[]>([]);
  const [summary, setSummary] = useState<PrecessionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<'all' | 'Tier 2' | 'Tier 3'>('all');
  const [holdoutWindow, setHoldoutWindow] = useState<'2017' | '2021'>('2017');

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/assets/aistudio/pub_verification_precession_ablation.csv').then((r) => r.text()),
      fetch('/assets/aistudio/pub_verification_precession_summary.json').then((r) => r.json()),
    ])
      .then(([csvText, sumJson]) => {
        if (!active) return;
        const parsed = Papa.parse<PrecessionHypothesisRow>(csvText, {
          header: true,
          dynamicTyping: true,
          skipEmptyLines: true,
        }).data;
        setRows(parsed);
        setSummary(sumJson as PrecessionSummary);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Unable to load precession ablation dataset.',
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredRows = useMemo(() => {
    if (tierFilter === 'all') return rows;
    return rows.filter((r) => String(r.tier).startsWith(tierFilter));
  }, [rows, tierFilter]);

  const filteredHoldout = useMemo(() => {
    if (!summary) return [];
    const prefix = holdoutWindow === '2017' ? 'Holdout 2017' : 'IMD MME Sub-Period';
    return summary.holdout_precession_ablation.filter((h) => h.window.startsWith(prefix));
  }, [summary, holdoutWindow]);

  const chartEffectData = useMemo(
    () =>
      filteredRows.map((r) => ({
        shortId: r.pair_id.replace('P-T2-', '').replace('P-T3-', ''),
        label: r.rule_label,
        sidereal: Number(Math.abs(r.sidereal_r).toFixed(3)),
        epoch550: Number(Math.abs(r.epoch550_r).toFixed(3)),
        tropical: Number(Math.abs(r.tropical_r).toFixed(3)),
      })),
    [filteredRows],
  );

  const handleDownloadCsv = (filename: string, dataRows: object[]) => {
    if (!dataRows.length) return;
    const headers = Object.keys(dataRows[0]);
    const csv = toCsvString(
      headers,
      dataRows.map((r) => ({ ...(r as Record<string, unknown>) })),
    );
    downloadTextFile(filename, csv, 'text/csv;charset=utf-8;');
  };

  if (loading) {
    return (
      <div className="p-6 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] text-xs font-mono text-[var(--ink-muted)]">
        Loading Precession-Corrected Tropical vs. Sidereal Ablation (1951–2026)…
      </div>
    );
  }

  if (error || !summary) {
    return (
      <NoticeBox variant="warning">
        <strong className="block mb-0.5">Precession Ablation Unavailable</strong>
        {error ?? 'Missing precomputed precession ablation files.'}
      </NoticeBox>
    );
  }

  const c = summary.precession_constants;
  const sidWin = summary.solar_window_alignment.find((w) => w.frame === 'sidereal');
  const tropWin = summary.solar_window_alignment.find((w) => w.frame === 'tropical');
  const ep550Win = summary.solar_window_alignment.find((w) => w.frame === 'epoch550');
  const totalTier3Pass =
    summary.counts.tier3_pass_sidereal_q10 +
    summary.counts.tier3_pass_550ce_q10 +
    summary.counts.tier3_pass_tropical_q10;

  return (
    <div className="space-y-8">
      <NoticeBox variant="info">
        <strong className="block mb-1 text-[var(--ink-primary)]">
          Precession-Corrected Tropical vs. Sidereal Ablation (1951–2026 &amp; 1902–2024)
        </strong>
        Because classical monsoon treatises were composed 1,000–2,100 years ago, axial precession
        (IAU-2006 rate {c.iau2006_rate_arcsec_per_yr}&Prime;/yr) has shifted sidereal solar
        nakṣatras and planetary rāśis by <strong>{c.varahamihira_550ce_to_2026_deg.toFixed(2)}°</strong>{' '}
        (<strong>{c.varahamihira_550ce_to_2026_days.toFixed(1)} days</strong>) since Varāhamihira
        (~550 CE) and <strong>{c.gargi_100bce_to_2026_deg.toFixed(2)}°</strong> (
        <strong>{c.gargi_100bce_to_2026_days.toFixed(1)} days</strong>) since <em>Gārgī Saṃhitā</em>{' '}
        (~100 BCE). Every Tier 2 solar/atmospheric rule and Tier 3 planetary rule is re-evaluated
        head-to-head across three exact coordinate frames: <strong>Modern Sidereal (Lahiri)</strong>,{' '}
        <strong>De-Precessed ~550 CE (−20.9 d)</strong>, and{' '}
        <strong>De-Precessed Tropical (0° Ayanāṃśa, −24.6 d)</strong>, using daily ephemeris dates
        and leak-free 1951–2016 training / 2017–2026 holdout splits.
      </NoticeBox>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="Varāhamihira (~550 CE) Drift"
          value={`${c.varahamihira_550ce_to_2026_deg.toFixed(2)}°`}
          tone="amber"
          footnote={
            <>
              <span className="block font-medium text-[var(--ink-secondary)]">
                {c.varahamihira_550ce_to_2026_days.toFixed(1)} calendar days later
              </span>
              Gārgī (~100 BCE) drift: 29.70° (30.1 d)
            </>
          }
        />
        <KpiCard
          label="2026 Lahiri → Tropical Offset"
          value={`${c.lahiri_ayanamsa_2026_deg.toFixed(2)}°`}
          tone="blue"
          footnote={
            <>
              <span className="block font-medium text-[var(--ink-secondary)]">
                {c.lahiri_ayanamsa_2026_days.toFixed(1)} days (IAU-2006)
              </span>
              Zero-ayanāṃśa epoch ≈ 285 CE
            </>
          }
        />
        <KpiCard
          label="Ārdrā–Svātī JJAS Locking"
          value={`${sidWin?.ardra_svati_jjas_day_overlap_pct ?? 73.4}% → ${ep550Win?.ardra_svati_jjas_day_overlap_pct ?? 88.1}%`}
          tone="teal"
          footnote={
            <>
              <span className="block font-medium text-[var(--ink-secondary)]">
                r vs JJAS: {sidWin?.corr_ardra_svati_vs_jjas.toFixed(3)} →{' '}
                {tropWin?.corr_ardra_svati_vs_jjas.toFixed(3)}
              </span>
              ~550 CE Ārdrā ingress snaps onto Jun 01
            </>
          }
        />
        <KpiCard
          label="Tier 3 Planetary BH-FDR Pass"
          value={`${totalTier3Pass} / ${summary.counts.tier3_pairs * 3}`}
          tone="red"
          footnote={
            <>
              <span className="block font-medium text-[var(--ink-secondary)]">
                0 Sidereal · 0 ~550 CE · 0 Tropical
              </span>
              Joint BH-FDR across 48 frame tests (all q ≥ 0.85)
            </>
          }
        />
      </div>

      {/* SECTION 1: SOLAR-NAKSATRA CALENDAR LOCKING */}
      <section className="space-y-4">
        <SectionHeading
          title="Phase 1 · Solar-Nakṣatra Calendar Drift (Mayūracitra v. 17 Windows)"
          subtitle="Precession shifts sidereal solar nakṣatras ~3 weeks past the tropical monsoon. Restoring Varāhamihira's ~550 CE solar declination locks Ārdrā ingress directly onto June 1 (mean Kerala onset) and lifts JJAS correlation from 0.939 to 0.989."
        />

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                    <th className="py-2.5 px-3">Coordinate Frame</th>
                    <th className="py-2.5 px-2.5 text-right">Shift (2026)</th>
                    <th className="py-2.5 px-2.5">Mūla–Bharaṇī</th>
                    <th className="py-2.5 px-2.5">Ārdrā–Svātī</th>
                    <th className="py-2.5 px-2.5 text-right">JJAS Overlap</th>
                    <th className="py-2.5 px-2.5 text-right">Mean Rain</th>
                    <th className="py-2.5 px-3 text-right">r vs JJAS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {summary.solar_window_alignment.map((w) => (
                    <tr
                      key={w.frame}
                      className={
                        w.frame === 'epoch550'
                          ? 'bg-[var(--bg-surface-active)]/50 hover:bg-[var(--bg-surface-hover)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }
                    >
                      <td className="py-2.5 px-3 font-sans font-medium text-[12px] text-[var(--ink-primary)]">
                        {w.label}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-[var(--ink-secondary)]">
                        {w.shift_deg_2026 === 0
                          ? '0.0° (0 d)'
                          : `−${w.shift_deg_2026.toFixed(1)}° (−${w.shift_days_2026.toFixed(1)} d)`}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap text-[var(--ink-secondary)]">
                        {w.mula_bharani_window_2024}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap font-semibold text-[var(--accent-teal)]">
                        {w.ardra_svati_window_2024}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-semibold">
                        {w.ardra_svati_jjas_day_overlap_pct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-2.5 text-right">
                        {w.ardra_svati_mean_rain_mm.toFixed(1)} mm
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[var(--accent-teal)]">
                        {w.corr_ardra_svati_vs_jjas.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[11px] text-[var(--ink-muted)] leading-relaxed">
              <strong>Indore Daily 7-Gauge Check (2021–2024 exact daily totals):</strong> De-precessing
              <em> Ārdrā–Svātī</em> increases mean captured district rainfall from{' '}
              <span className="font-mono text-[var(--ink-primary)]">
                {summary.indore_daily_precession[0]?.mean_ardra_svati_mm.toFixed(1)} mm
              </span>{' '}
              (Modern Sidereal) to{' '}
              <span className="font-mono text-[var(--accent-teal)] font-semibold">
                {summary.indore_daily_precession[1]?.mean_ardra_svati_mm.toFixed(1)} mm
              </span>{' '}
              (~550 CE) and{' '}
              <span className="font-mono text-[var(--accent-teal)] font-semibold">
                {summary.indore_daily_precession[2]?.mean_ardra_svati_mm.toFixed(1)} mm
              </span>{' '}
              (0° Tropical), vs. mean JJAS of{' '}
              <span className="font-mono text-[var(--ink-primary)]">
                {summary.indore_daily_precession[0]?.mean_jjas_mm.toFixed(1)} mm
              </span>
              .
            </div>
          </div>

          <div className="xl:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
            <div className="text-xs font-semibold text-[var(--ink-primary)] mb-1">
              JJAS Day Overlap &amp; Rainfall Capture by Frame (1951–2024)
            </div>
            <div className="text-[11px] text-[var(--ink-muted)] mb-3">
              Percentage of Ārdrā–Svātī days inside Jun–Sep and r² (%) with official JJAS rainfall
            </div>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.solar_window_alignment.map((w) => ({
                    name:
                      w.frame === 'sidereal'
                        ? 'Sidereal (Lahiri)'
                        : w.frame === 'epoch550'
                          ? '~550 CE (−21 d)'
                          : 'Tropical (−24 d)',
                    overlap: w.ardra_svati_jjas_day_overlap_pct,
                    r2Pct: Number(((w.corr_ardra_svati_vs_jjas ** 2) * 100).toFixed(1)),
                  }))}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10.5 }} />
                  <YAxis
                    domain={[60, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 10.5, fontFamily: 'var(--font-mono)' }}
                    width={42}
                  />
                  <Tooltip formatter={(v, n) => [`${Number(v).toFixed(1)}%`, String(n)]} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="overlap"
                    name="JJAS Day Overlap (%)"
                    fill="#2563EB"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="r2Pct"
                    name="Variance Shared with JJAS (r² %)"
                    fill="#0F766E"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: PAIRED HYPOTHESIS LEDGER (48 TESTS) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <SectionHeading
            title="Phase 2 · Modern Sidereal vs. ~550 CE vs. Tropical Hypothesis Ledger"
            subtitle="Each rule is evaluated with identical detrended block-bootstrap (L=4, B=2,000), Tier 1 partial correlation controls, and joint BH-FDR q-values across all 48 frame-rule combinations."
          />
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)]">
              {(
                [
                  ['all', `All (${rows.length})`],
                  ['Tier 2', `Tier 2 ITK (${summary.counts.tier2_pairs})`],
                  ['Tier 3', `Tier 3 Jyotiṣa (${summary.counts.tier3_pairs})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTierFilter(key)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    tierFilter === key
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
              onClick={() =>
                handleDownloadCsv('pub_verification_precession_ablation.csv', filteredRows)
              }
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
                  <th className="py-2.5 px-3">Tier / Rule</th>
                  <th className="py-2.5 px-2 text-right">n</th>
                  <th className="py-2.5 px-2 text-right">Sidereal r (q)</th>
                  <th className="py-2.5 px-2 text-right">~550 CE r (q)</th>
                  <th className="py-2.5 px-2 text-right">Tropical r (q)</th>
                  <th className="py-2.5 px-2 text-right">Δ|r| (Trop−Sid)</th>
                  <th className="py-2.5 px-3">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredRows.map((r) => {
                  const anyPass =
                    r.sidereal_fdr_q < 0.05 ||
                    r.epoch550_fdr_q < 0.05 ||
                    r.tropical_fdr_q < 0.05;
                  return (
                    <tr key={r.pair_id} className="hover:bg-[var(--bg-surface-hover)]">
                      <td className="py-2 px-3 font-sans">
                        <div className="text-[12px] font-medium text-[var(--ink-primary)]">
                          {r.rule_label}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-muted)]">
                          {r.tier} · {r.family} · {r.target_label} ({r.span})
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right text-[var(--ink-muted)]">{r.n_years}</td>
                      <td
                        className={`py-2 px-2 text-right whitespace-nowrap ${
                          r.sidereal_fdr_q < 0.05
                            ? 'text-[var(--accent-teal)] font-semibold'
                            : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {fmtSigned(r.sidereal_r, 3)}{' '}
                        <span className="text-[10.5px] text-[var(--ink-muted)]">
                          ({r.sidereal_fdr_q.toFixed(3)})
                        </span>
                      </td>
                      <td
                        className={`py-2 px-2 text-right whitespace-nowrap ${
                          r.epoch550_fdr_q < 0.05
                            ? 'text-[var(--accent-teal)] font-semibold'
                            : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {fmtSigned(r.epoch550_r, 3)}{' '}
                        <span className="text-[10.5px] text-[var(--ink-muted)]">
                          ({r.epoch550_fdr_q.toFixed(3)})
                        </span>
                      </td>
                      <td
                        className={`py-2 px-2 text-right whitespace-nowrap ${
                          r.tropical_fdr_q < 0.05
                            ? 'text-[var(--accent-teal)] font-semibold'
                            : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {fmtSigned(r.tropical_r, 3)}{' '}
                        <span className="text-[10.5px] text-[var(--ink-muted)]">
                          ({r.tropical_fdr_q.toFixed(3)})
                        </span>
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${
                          r.delta_abs_r_trop_vs_sid > 0.05
                            ? 'text-[var(--accent-teal)]'
                            : r.delta_abs_r_trop_vs_sid < -0.05
                              ? 'text-[var(--accent-amber)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {fmtSigned(r.delta_abs_r_trop_vs_sid, 3)}
                      </td>
                      <td
                        className={`py-2 px-3 font-sans text-[11px] font-medium ${
                          anyPass ? 'text-[var(--accent-teal)]' : 'text-[var(--ink-muted)]'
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

        {/* Paired |r| Magnitude Bar Chart */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
          <div className="text-xs font-semibold text-[var(--ink-primary)] mb-1">
            Effect-Size Comparison |r| Across Coordinate Frames
          </div>
          <div className="text-[11px] text-[var(--ink-muted)] mb-3">
            Absolute correlation |r| for Modern Sidereal (Lahiri) vs. De-Precessed ~550 CE vs. Tropical
            (dashed reference marks approximate 95% nominal single-test threshold |r| ≈ 0.23 at n = 74)
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartEffectData}
                margin={{ top: 8, right: 12, left: 0, bottom: 36 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="shortId"
                  angle={-28}
                  textAnchor="end"
                  interval={0}
                  tick={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}
                  height={56}
                />
                <YAxis
                  domain={[0, 0.45]}
                  tick={{ fontSize: 10.5, fontFamily: 'var(--font-mono)' }}
                  width={40}
                />
                <ReferenceLine y={0.23} stroke="#DC2626" strokeDasharray="4 4" />
                <Tooltip
                  formatter={(v, n) => [Number(v).toFixed(3), String(n)]}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.label ?? ''
                  }
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="sidereal" name="Modern Sidereal (Lahiri)" fill="#64748B" radius={[2, 2, 0, 0]} />
                <Bar dataKey="epoch550" name="De-Precessed ~550 CE (−21 d)" fill="#D97706" radius={[2, 2, 0, 0]} />
                <Bar dataKey="tropical" name="De-Precessed Tropical (−24 d)" fill="#0F766E" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* SECTION 3: OUT-OF-SAMPLE HOLDOUT ABLATION */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <SectionHeading
            title="Phase 3 · Out-of-Sample Holdout Ablation (2017–2026 & 2021–2026)"
            subtitle="All Ridge models trained strictly on 1951–2016 (n=66) and evaluated out-of-sample. De-precessing atmospheric ITK windows improves Model D correlation on 2021–2026 (0.647 → 0.831), whereas Tier 3 Jyotiṣa remains non-predictive in every frame."
          />
          <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] shrink-0">
            {(
              [
                ['2017', 'Holdout 2017–2026 (n=10)'],
                ['2021', 'IMD MME 2021–2026 (n=6)'],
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
                  <th className="py-2.5 px-3">Model Family</th>
                  <th className="py-2.5 px-3">Coordinate Frame</th>
                  <th className="py-2.5 px-2.5 text-right">Pearson r</th>
                  <th className="py-2.5 px-2.5 text-right">RMSE (% LPA)</th>
                  <th className="py-2.5 px-2.5 text-right">MAE (% LPA)</th>
                  <th className="py-2.5 px-2.5 text-right">Hit Rate</th>
                  <th className="py-2.5 px-3 text-right">RPSS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredHoldout.map((h, idx) => {
                  const isRef = h.model_group.startsWith('Reference');
                  const isAstro = h.model_group.includes('Tier 3');
                  return (
                    <tr
                      key={`${h.model_group}-${h.frame}-${idx}`}
                      className={
                        isRef
                          ? 'bg-[var(--bg-surface-active)]/50 hover:bg-[var(--bg-surface-hover)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }
                    >
                      <td className="py-2 px-3 font-sans font-medium text-[12px] text-[var(--ink-primary)]">
                        {h.model_group}
                      </td>
                      <td className="py-2 px-3 font-sans text-[11.5px] text-[var(--ink-secondary)]">
                        {h.frame}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-semibold ${
                          isRef
                            ? 'text-[var(--accent-teal)]'
                            : isAstro
                              ? 'text-[var(--accent-red)]'
                              : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {fmtSigned(h.r, 3)}
                      </td>
                      <td className="py-2 px-2.5 text-right">{h.rmse_pct.toFixed(2)}%</td>
                      <td className="py-2 px-2.5 text-right">{h.mae_pct.toFixed(2)}%</td>
                      <td className="py-2 px-2.5 text-right">{h.tercile_hit_pct.toFixed(1)}%</td>
                      <td
                        className={`py-2 px-3 text-right font-semibold ${
                          h.rpss > 0.1
                            ? 'text-[var(--accent-teal)]'
                            : h.rpss < 0
                              ? 'text-[var(--accent-red)]'
                              : 'text-[var(--ink-secondary)]'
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

      {/* SECTION 4: SYNTHESIS */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-3">
        <div className="text-sm font-semibold text-[var(--ink-primary)]">
          Scientific Takeaway: Calendar Alignment vs. Physical Causality
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[var(--ink-body)] leading-relaxed">
          <div className="space-y-1">
            <div className="font-semibold text-[var(--accent-teal)]">
              1. Precession Fixes Classical Solar Calendars
            </div>
            <p>
              Reversing the 20.9-day drift since ~550 CE restores <em>Ārdrā</em> ingress from June 23
              directly onto <strong>June 1</strong> (climatological Kerala onset), raising JJAS
              window overlap from <strong>73.4% to 88.1%</strong> and matching official JJAS rainfall
              at <em>r</em> = 0.989 (Tropical: 0.993).
            </p>
          </div>
          <div className="space-y-1">
            <div className="font-semibold text-[var(--accent-blue)]">
              2. Modest Physical Gain in Atmospheric ITK
            </div>
            <p>
              De-precessing pre-monsoon ERA5/IMD atmospheric precursors modestly improves Model D
              out-of-sample 2021–2026 tracking (<em>r</em> = +0.647 Sidereal → +0.831 Tropical; RPSS
              +0.022 → +0.202), though frame-invariant ocean–atmosphere drivers (Model C: RMSE 5.00%,
              RPSS +0.280) still outperform it.
            </p>
          </div>
          <div className="space-y-1">
            <div className="font-semibold text-[var(--accent-red)]">
              3. Planetary Rules Remain Null in All Frames
            </div>
            <p>
              Correcting planetary longitudes and <em>Meṣa Saṅkrānti</em> to ~550 CE or 0° Tropical
              yields <strong>0 / 21</strong> BH-FDR survivors (all <em>q</em> ≥ 0.85) and near-zero
              holdout correlation (<em>r</em> = −0.208 to +0.029 on 2017–2026), confirming that
              non-predictive planetary skill is physical, not an ayanāṃśa artifact.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
