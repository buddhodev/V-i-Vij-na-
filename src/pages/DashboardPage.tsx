import React, { useMemo } from 'react';
import { Download } from 'lucide-react';
import { RainfallTrendChart, RegionalAnomalyBars } from '../components/Charts';
import {
  anomalyTextClass,
  Footnote,
  KpiCard,
  NoticeBox,
  PageHeader,
  RiskIndicator,
  SectionHeading,
} from '../components/UiPrimitives';
import type {
  AstroRuleAuditRow,
  RainfallRecord,
  RegionModelScore,
  TraditionalRule,
} from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import {
  regionName,
  t,
  type Language,
  type RegionName,
} from '../data/translations';

export function DashboardPage({
  rainfall,
  rules,
  scores,
  ruleAudit,
  year,
  region,
  lang,
  onChangeRegion,
}: {
  rainfall: RainfallRecord[];
  rules: TraditionalRule[];
  scores: RegionModelScore[];
  ruleAudit: AstroRuleAuditRow[];
  year: number;
  region: RegionName;
  lang: Language;
  onChangeRegion: (r: RegionName) => void;
}) {
  const observation = useMemo(
    () => rainfall.find((r) => r.year === year && r.region === region),
    [rainfall, year, region],
  );

  const regionSeries = useMemo(
    () => rainfall.filter((r) => r.region === region),
    [rainfall, region],
  );

  const allIndiaRow = useMemo(
    () => rainfall.find((r) => r.year === year && r.region === 'All India'),
    [rainfall, year],
  );

  const northwestRow = useMemo(
    () =>
      rainfall.find((r) => r.year === year && r.region === 'Northwest India'),
    [rainfall, year],
  );

  const regionTableRows = useMemo(
    () =>
      rainfall
        .filter((r) => r.year === year && r.region !== 'All India')
        .sort((a, b) => a.anomaly_pct - b.anomaly_pct),
    [rainfall, year],
  );

  const regionAblation = useMemo(() => {
    const rScores = scores.filter((s) => s.region === region);
    const byName = new Map(rScores.map((s) => [s.model, s]));
    return {
      clim: byName.get('Climatology'),
      ridge: byName.get('Ridge ML'),
      ridgeAstro: byName.get('Ridge + Astro Hybrid'),
      rfAstro: byName.get('RF + Astro Hybrid'),
      randCtrl: byName.get('Ridge + Random Control'),
    };
  }, [scores, region]);

  const fdrSigCount = useMemo(
    () => ruleAudit.filter((r) => r.fdr_q_value < 0.05).length,
    [ruleAudit],
  );

  const handleDownloadDashboardCsv = () => {
    const headers = [
      'region',
      'year',
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
      'JJAS',
      'ANN',
      'reference_mm',
      'anomaly_pct',
      'rainfall_class',
    ];
    const rowsToExport = rainfall
      .filter((r) => r.year === year)
      .sort((a, b) => a.region.localeCompare(b.region));
    const csv = toCsvString(
      headers,
      rowsToExport.map((r) => ({
        region: r.region,
        year: r.year,
        JAN: r.JAN.toFixed(1),
        FEB: r.FEB.toFixed(1),
        MAR: r.MAR.toFixed(1),
        APR: r.APR.toFixed(1),
        MAY: r.MAY.toFixed(1),
        JUN: r.JUN.toFixed(1),
        JUL: r.JUL.toFixed(1),
        AUG: r.AUG.toFixed(1),
        SEP: r.SEP.toFixed(1),
        OCT: r.OCT.toFixed(1),
        NOV: r.NOV.toFixed(1),
        DEC: r.DEC.toFixed(1),
        JJAS: r.JJAS.toFixed(1),
        ANN: r.ANN.toFixed(1),
        reference_mm: r.reference_mm.toFixed(2),
        anomaly_pct: r.anomaly_pct.toFixed(2),
        rainfall_class: r.rainfall_class,
      })),
    );
    downloadTextFile(
      csv,
      `vrsti_dashboard_snapshot_${year}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const anomTone = !observation
    ? 'default'
    : observation.anomaly_pct < -10
      ? 'red'
      : observation.anomaly_pct > 10
        ? 'blue'
        : 'teal';

  return (
    <div>
      <PageHeader
        eyebrow={t(lang, 'hero_eyebrow')}
        title={t(lang, 'hero_title')}
        description={t(lang, 'hero_desc')}
        metaItems={[t(lang, 'since'), t(lang, 'hackathon')]}
      />

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 mb-6">
        <KpiCard
          label={t(lang, 'records')}
          value={rainfall.length.toLocaleString('en-US')}
          footnote={t(lang, 'since')}
        />
        <KpiCard
          label={t(lang, 'regions')}
          value="6"
          footnote="5 + All-India"
        />
        <KpiCard
          label={t(lang, 'rules')}
          value={String(rules.length)}
          footnote="5 texts · Astronomical only"
          tone="amber"
        />
        <KpiCard
          label={t(lang, 'anomaly')}
          value={
            observation
              ? `${observation.anomaly_pct >= 0 ? '+' : ''}${observation.anomaly_pct.toFixed(1)}%`
              : '—'
          }
          footnote={`${regionName(lang, region)} · ${year}`}
          tone={anomTone}
        />
      </div>

      {/* Astronomical Hybrid & Rule-Audit Re-Run Summary */}
      {regionAblation.clim && regionAblation.ridgeAstro && (
        <section className="mb-6 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                {t(lang, 'ablation_summary_title')} · {regionName(lang, region)}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                574 astronomical rules (KP 18 · BS 200 · NM 205 · NJ 56 · GS 95)
                → 16 pre-31-May features evaluated on 1996–2016 holdout
              </p>
            </div>
            <span className="text-xs font-mono text-[var(--accent-amber)]">
              Rule audit: {fdrSigCount}/{ruleAudit.length} FDR-significant
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
            <div className="p-2.5 rounded-md bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]">
              <div className="text-[10.5px] text-[var(--ink-muted)]">
                Climatology
              </div>
              <div className="text-sm font-semibold text-[var(--accent-teal)] mt-0.5">
                {regionAblation.clim.mae_mm.toFixed(2)} mm
              </div>
            </div>
            <div className="p-2.5 rounded-md bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]">
              <div className="text-[10.5px] text-[var(--ink-muted)]">
                Ridge ML
              </div>
              <div className="text-sm font-semibold text-[var(--ink-primary)] mt-0.5">
                {regionAblation.ridge?.mae_mm.toFixed(2) ?? '—'} mm
              </div>
            </div>
            <div className="p-2.5 rounded-md bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]">
              <div className="text-[10.5px] text-[var(--ink-muted)]">
                Ridge + Astro
              </div>
              <div className="text-sm font-semibold text-[var(--ink-primary)] mt-0.5">
                {regionAblation.ridgeAstro.mae_mm.toFixed(2)} mm
              </div>
            </div>
            <div className="p-2.5 rounded-md bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]">
              <div className="text-[10.5px] text-[var(--ink-muted)]">
                RF + Astro
              </div>
              <div className="text-sm font-semibold text-[var(--ink-primary)] mt-0.5">
                {regionAblation.rfAstro?.mae_mm.toFixed(2) ?? '—'} mm
              </div>
            </div>
            <div className="p-2.5 rounded-md bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]">
              <div className="text-[10.5px] text-[var(--ink-muted)]">
                Random Ctrl (30x)
              </div>
              <div className="text-sm font-semibold text-[var(--accent-red)] mt-0.5">
                {regionAblation.randCtrl?.mae_mm.toFixed(2) ?? '—'} mm
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Primary Two-Column Analytical Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 mb-6">
        <section className="xl:col-span-6">
          <SectionHeading
            title={`${t(lang, 'snapshot')} · ${year}`}
            subtitle={t(lang, 'regional_difference')}
          />
          <RegionalAnomalyBars
            rainfall={rainfall}
            year={year}
            lang={lang}
            onSelectRegion={onChangeRegion}
          />
        </section>

        <section className="xl:col-span-6">
          <SectionHeading
            title={`${regionName(lang, region)} · ${t(lang, 'trend')}`}
            subtitle={t(lang, 'rain_2002_tip')}
          />
          <RainfallTrendChart
            rows={regionSeries}
            lang={lang}
            highlightYear={year}
          />
        </section>
      </div>

      {/* Key Historical Fact Callout */}
      {allIndiaRow && northwestRow && (
        <div className="mb-6">
          <NoticeBox variant="info">
            <span className="font-semibold text-[var(--ink-primary)]">
              {t(lang, 'fact')}:
            </span>{' '}
            <span className="font-mono tabular-nums">{year}</span> ·{' '}
            {regionName(lang, 'All India')}{' '}
            <span
              className={`font-mono font-semibold tabular-nums ${anomalyTextClass(allIndiaRow.anomaly_pct)}`}
            >
              {allIndiaRow.anomaly_pct >= 0 ? '+' : ''}
              {allIndiaRow.anomaly_pct.toFixed(1)}%
            </span>{' '}
            | {regionName(lang, 'Northwest India')}:{' '}
            <span
              className={`font-mono font-semibold tabular-nums ${anomalyTextClass(northwestRow.anomaly_pct)}`}
            >
              {northwestRow.anomaly_pct >= 0 ? '+' : ''}
              {northwestRow.anomaly_pct.toFixed(1)}%
            </span>
            . {t(lang, 'historical')}.
          </NoticeBox>
        </div>
      )}

      {/* Regional Comparison Data Table */}
      <section>
        <SectionHeading
          title={t(lang, 'compare_regions')}
          subtitle={`${t(lang, 'last_year')}: ${year} · ${t(lang, 'rain_2002_tip')}`}
          action={
            <button
              type="button"
              onClick={handleDownloadDashboardCsv}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
              <span>Download CSV</span>
            </button>
          }
        />
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-4 font-medium">
                    {t(lang, 'region')}
                  </th>
                  <th className="py-2.5 px-4 font-medium text-right">
                    {t(lang, 'observed')}
                  </th>
                  <th className="py-2.5 px-4 font-medium text-right">
                    {t(lang, 'reference')}
                  </th>
                  <th className="py-2.5 px-4 font-medium text-right">
                    {t(lang, 'anomaly')}
                  </th>
                  <th className="py-2.5 px-4 font-medium">
                    {t(lang, 'category')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {regionTableRows.map((row) => {
                  const isCurrent = row.region === region;
                  return (
                    <tr
                      key={row.region}
                      onClick={() => onChangeRegion(row.region)}
                      className={`cursor-pointer transition-colors ${
                        isCurrent
                          ? 'bg-[var(--bg-surface-active)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-medium text-[var(--ink-primary)]">
                        {regionName(lang, row.region)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[var(--ink-body)]">
                        {row.JJAS.toFixed(1)} mm
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                        {row.reference_mm.toFixed(1)} mm
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${anomalyTextClass(row.anomaly_pct)}`}
                      >
                        {row.anomaly_pct >= 0 ? '+' : ''}
                        {row.anomaly_pct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        <RiskIndicator
                          rainfallClass={row.rainfall_class}
                          lang={lang}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <Footnote lang={lang} extra={t(lang, 'classification_notice')} />
    </div>
  );
}
