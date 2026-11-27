import React, { useMemo } from 'react';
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
import type { RainfallRecord, TraditionalRule } from '../data/loaders';
import {
  regionName,
  t,
  type Language,
  type RegionName,
  type ThemeMode,
} from '../data/translations';

export function DashboardPage({
  rainfall,
  rules,
  year,
  region,
  lang,
  theme,
  onChangeRegion,
}: {
  rainfall: RainfallRecord[];
  rules: TraditionalRule[];
  year: number;
  region: RegionName;
  lang: Language;
  theme: ThemeMode;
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
          footnote={t(lang, 'not_validated')}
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
            theme={theme}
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
            theme={theme}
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
