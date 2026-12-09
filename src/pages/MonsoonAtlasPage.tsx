import React, { useEffect, useMemo, useState } from 'react';
import { RegionalAnomalyBars, YearComparisonChart } from '../components/Charts';
import { ImdGriddedSection } from '../components/ImdGriddedSection';
import { IndiaReferenceMap } from '../components/IndiaReferenceMap';
import {
  Footnote,
  KpiCard,
  PageHeader,
  RiskIndicator,
  SectionHeading,
} from '../components/UiPrimitives';
import type {
  ImdGriddedAstroTestRow,
  ImdGriddedAudit,
  ImdGriddedCellRow,
  ImdGriddedRegionalAnnualRow,
  ImdGriddedSolarNaksRow,
  ImdGriddedTrendRow,
  RainfallRecord,
} from '../data/loaders';
import {
  NON_ALL_INDIA_REGIONS,
  regionName,
  t,
  type Language,
  type RegionName,
} from '../data/translations';

type AnchorRegion = Exclude<RegionName, 'All India'>;

export function MonsoonAtlasPage({
  rainfall,
  imdGriddedAudit,
  imdGriddedRegionalAnnual,
  imdGriddedCells,
  imdGriddedTrends,
  imdGriddedSolarNaksatras,
  imdGriddedAstroTests,
  year,
  region,
  lang,
}: {
  rainfall: RainfallRecord[];
  imdGriddedAudit?: ImdGriddedAudit;
  imdGriddedRegionalAnnual?: ImdGriddedRegionalAnnualRow[];
  imdGriddedCells?: ImdGriddedCellRow[];
  imdGriddedTrends?: ImdGriddedTrendRow[];
  imdGriddedSolarNaksatras?: ImdGriddedSolarNaksRow[];
  imdGriddedAstroTests?: ImdGriddedAstroTestRow[];
  year: number;
  region: RegionName;
  lang: Language;
}) {
  const initialSelected: AnchorRegion =
    region === 'All India' ? 'Northwest India' : region;

  const [selected, setSelected] = useState<AnchorRegion>(initialSelected);
  const [compareYear, setCompareYear] = useState<number>(1999);

  useEffect(() => {
    if (region !== 'All India') {
      setSelected(region);
    }
  }, [region]);

  const selectedRow = useMemo(
    () => rainfall.find((r) => r.region === selected && r.year === year),
    [rainfall, selected, year],
  );

  const selectedSeries = useMemo(
    () => rainfall.filter((r) => r.region === selected),
    [rainfall, selected],
  );

  const anomTone = !selectedRow
    ? 'default'
    : selectedRow.anomaly_pct < -10
      ? 'red'
      : selectedRow.anomaly_pct > 10
        ? 'blue'
        : 'teal';

  return (
    <div>
      <PageHeader
        title={t(lang, 'atlas_title')}
        description={t(lang, 'atlas_desc')}
        metaItems={[`${t(lang, 'year')}: ${year}`, t(lang, 'rain_2002_tip')]}
      />

      {/* Map + Selected Region KPIs */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-7">
        <div className="xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <label
              htmlFor="atlas-region-select"
              className="text-xs font-mono uppercase tracking-[0.11em] text-[var(--ink-muted)]"
            >
              {t(lang, 'map_selected')}
            </label>
            <select
              id="atlas-region-select"
              value={selected}
              onChange={(e) => setSelected(e.target.value as AnchorRegion)}
              className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-1.5 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
            >
              {NON_ALL_INDIA_REGIONS.map((r) => (
                <option
                  key={r}
                  value={r}
                  className="bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                >
                  {regionName(lang, r)}
                </option>
              ))}
            </select>
          </div>

          <IndiaReferenceMap
            rainfall={rainfall}
            year={year}
            selectedRegion={selected}
            onSelectRegion={setSelected}
            lang={lang}
          />
          <p className="mt-2.5 text-xs text-[var(--ink-muted)] leading-relaxed">
            {t(lang, 'outline_notice')}
          </p>
        </div>

        <div className="xl:col-span-4 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <SectionHeading
              title={`${regionName(lang, selected)} · ${year}`}
              subtitle={t(lang, 'historic_only')}
            />
            <KpiCard
              label={t(lang, 'observed')}
              value={selectedRow ? selectedRow.JJAS.toFixed(1) : '—'}
              unit="mm"
              footnote={t(lang, 'historic_only')}
            />
            <KpiCard
              label={t(lang, 'anomaly')}
              value={
                selectedRow
                  ? `${selectedRow.anomaly_pct >= 0 ? '+' : ''}${selectedRow.anomaly_pct.toFixed(1)}%`
                  : '—'
              }
              tone={anomTone}
              footnote={
                selectedRow ? (
                  <RiskIndicator
                    rainfallClass={selectedRow.rainfall_class}
                    lang={lang}
                  />
                ) : null
              }
            />
            <KpiCard
              label={t(lang, 'reference')}
              value={selectedRow ? selectedRow.reference_mm.toFixed(1) : '—'}
              unit="mm"
              footnote="1871–1995"
            />
          </div>

          <p className="text-xs text-[var(--ink-muted)] bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] rounded-lg p-3.5 leading-relaxed">
            {t(lang, 'map_legend')}
          </p>
        </div>
      </div>

      {/* Bottom 2-Column Comparisons */}
      <div className="pt-6 border-t border-[var(--border-subtle)] grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-6">
          <SectionHeading
            title={t(lang, 'compare_regions')}
            subtitle={`${t(lang, 'year')}: ${year}`}
          />
          <RegionalAnomalyBars
            rainfall={rainfall}
            year={year}
            lang={lang}
            onSelectRegion={(r) => {
              if (r !== 'All India') setSelected(r);
            }}
          />
        </section>

        <section className="xl:col-span-6">
          <SectionHeading
            title={t(lang, 'year_compare')}
            subtitle={`${regionName(lang, selected)} · ${year} vs ${compareYear}`}
          />
          <div className="mb-3 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg px-4 py-2.5 flex items-center gap-4">
            <label
              htmlFor="atlas-compare-year"
              className="text-xs font-mono text-[var(--ink-muted)] whitespace-nowrap"
            >
              {t(lang, 'compare_year')}
            </label>
            <input
              id="atlas-compare-year"
              type="range"
              min={1871}
              max={2016}
              step={1}
              value={compareYear}
              onChange={(e) => setCompareYear(Number(e.target.value))}
              className="flex-1 telemetry-slider"
            />
            <span className="font-mono text-sm font-semibold tabular-nums text-[var(--accent-teal)] min-w-[40px] text-right">
              {compareYear}
            </span>
          </div>
          <YearComparisonChart
            rows={selectedSeries}
            yearA={year}
            yearB={compareYear}
            lang={lang}
          />
        </section>
      </div>

      {/* High-Resolution 0.25° IMD Gridded Rainfall Map (4,964 Grid Cells, 1901–2024) */}
      {imdGriddedAudit && imdGriddedCells && imdGriddedCells.length > 0 && (
        <div className="mt-8 pt-7 border-t border-[var(--border-subtle)]">
          <ImdGriddedSection
            audit={imdGriddedAudit}
            regionalAnnual={imdGriddedRegionalAnnual ?? []}
            cells={imdGriddedCells}
            trends={imdGriddedTrends ?? []}
            solarNaksatras={imdGriddedSolarNaksatras ?? []}
            astroTests={imdGriddedAstroTests ?? []}
            mode="atlas"
            lang={lang}
          />
        </div>
      )}

      <Footnote lang={lang} extra={t(lang, 'outline_notice')} />
    </div>
  );
}
