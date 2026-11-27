import React, { useMemo, useState } from 'react';
import { Database, Download, Search } from 'lucide-react';
import {
  AnomalyHeatmap,
  ArchiveOverlapChart,
  MonthlyProfileChart,
  RainfallTrendChart,
} from '../components/Charts';
import {
  anomalyTextClass,
  Footnote,
  KpiCard,
  NoticeBox,
  PageHeader,
  RiskIndicator,
  SectionHeading,
} from '../components/UiPrimitives';
import type { RainfallRecord, WholeIndiaArchiveRecord } from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import {
  MONTHS,
  regionName,
  t,
  type Language,
  type RegionName,
  type ThemeMode,
} from '../data/translations';

export function HistoricalAnalysisPage({
  rainfall,
  wholeIndiaArchive,
  region,
  lang,
  theme,
}: {
  rainfall: RainfallRecord[];
  wholeIndiaArchive: WholeIndiaArchiveRecord[];
  region: RegionName;
  lang: Language;
  theme: ThemeMode;
}) {
  const [activeTab, setActiveTab] = useState<'primary' | 'archive'>('primary');
  const [startYear, setStartYear] = useState<number>(1950);
  const [endYear, setEndYear] = useState<number>(2016);
  const [archiveYearFilter, setArchiveYearFilter] = useState<string>('');

  const validRange = startYear < endYear;

  const filtered = useMemo(() => {
    if (!validRange) return [];
    return rainfall
      .filter(
        (r) => r.region === region && r.year >= startYear && r.year <= endYear,
      )
      .sort((a, b) => a.year - b.year);
  }, [rainfall, region, startYear, endYear, validRange]);

  const refMean = useMemo(() => {
    const first = rainfall.find((r) => r.region === region);
    return first?.reference_mm ?? 0;
  }, [rainfall, region]);

  const extremes = useMemo(() => {
    if (filtered.length === 0) return null;
    let low = filtered[0];
    let high = filtered[0];
    for (const r of filtered) {
      if (r.anomaly_pct < low.anomaly_pct) low = r;
      if (r.anomaly_pct > high.anomaly_pct) high = r;
    }
    const topDry = [...filtered]
      .sort((a, b) => a.anomaly_pct - b.anomaly_pct)
      .slice(0, 6);
    const topWet = [...filtered]
      .sort((a, b) => b.anomaly_pct - a.anomaly_pct)
      .slice(0, 4);
    return { low, high, topDry, topWet };
  }, [filtered]);

  const primaryAllIndia = useMemo(
    () => rainfall.filter((r) => r.region === 'All India'),
    [rainfall],
  );

  const archiveStats = useMemo(() => {
    if (wholeIndiaArchive.length === 0) return null;
    const recentRows = wholeIndiaArchive.filter((r) => r.year >= 2017);
    const recentMean =
      recentRows.length > 0
        ? recentRows.reduce((acc, r) => acc + r.JJAS, 0) / recentRows.length
        : 0;

    const primaryMap = new Map<number, number>();
    for (const r of primaryAllIndia) primaryMap.set(r.year, r.JJAS);

    let absDiffSum = 0;
    let overlapCount = 0;
    for (const r of wholeIndiaArchive) {
      const pVal = primaryMap.get(r.year);
      if (pVal !== undefined) {
        absDiffSum += Math.abs(r.JJAS - pVal);
        overlapCount += 1;
      }
    }
    const meanAbsDiff = overlapCount > 0 ? absDiffSum / overlapCount : 0;

    let minRow = wholeIndiaArchive[0];
    let maxRow = wholeIndiaArchive[0];
    for (const r of wholeIndiaArchive) {
      if (r.JJAS < minRow.JJAS) minRow = r;
      if (r.JJAS > maxRow.JJAS) maxRow = r;
    }

    return {
      refMean: wholeIndiaArchive[0].reference_mm,
      recentMean,
      meanAbsDiff,
      overlapCount,
      minRow,
      maxRow,
    };
  }, [wholeIndiaArchive, primaryAllIndia]);

  const filteredArchiveRows = useMemo(() => {
    const q = archiveYearFilter.trim();
    const list = [...wholeIndiaArchive].reverse(); // newest first for fast examination
    if (!q) return list;
    return list.filter((r) => String(r.year).includes(q));
  }, [wholeIndiaArchive, archiveYearFilter]);

  const handleDownloadPrimaryCsv = () => {
    if (filtered.length === 0) return;
    const headers = [
      'region',
      'year',
      ...MONTHS,
      'JF',
      'MAM',
      'JJAS',
      'OND',
      'ANN',
      'reference_mm',
      'anomaly_pct',
      'rainfall_class',
    ];
    const csv = toCsvString(
      headers,
      filtered.map((r) => ({
        ...r,
        reference_mm: r.reference_mm.toFixed(2),
        anomaly_pct: r.anomaly_pct.toFixed(2),
      })),
    );
    const slug = region.toLowerCase().replace(/\s+/g, '_');
    downloadTextFile(
      csv,
      `historical_${slug}_${startYear}_${endYear}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadArchiveCsv = () => {
    if (wholeIndiaArchive.length === 0) return;
    const headers = [
      'Year',
      ...MONTHS,
      'Annual',
      'Winter_JF',
      'PreMonsoon_MAM',
      'Monsoon_JJAS',
      'PostMonsoon_OND',
      'Anomaly_Pct_vs_1901_1995',
    ];
    const csv = toCsvString(
      headers,
      wholeIndiaArchive.map((r) => ({
        Year: r.year,
        JAN: r.JAN,
        FEB: r.FEB,
        MAR: r.MAR,
        APR: r.APR,
        MAY: r.MAY,
        JUN: r.JUN,
        JUL: r.JUL,
        AUG: r.AUG,
        SEP: r.SEP,
        OCT: r.OCT,
        NOV: r.NOV,
        DEC: r.DEC,
        Annual: r.ANN,
        Winter_JF: r.JF,
        PreMonsoon_MAM: r.MAM,
        Monsoon_JJAS: r.JJAS,
        PostMonsoon_OND: r.OND,
        Anomaly_Pct_vs_1901_1995: r.anomaly_pct.toFixed(2),
      })),
    );
    downloadTextFile(
      csv,
      'whole_india_rainfall_archive_1901_2024.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const rangeWarning =
    lang === 'hi'
      ? 'शुरू वर्ष अंतिम वर्ष से पहले होना चाहिए।'
      : lang === 'sa'
        ? 'आरम्भ-वर्षम् अन्तिम-वर्षात् पूर्वं भवेत्।'
        : 'Start year must be earlier than end year.';

  return (
    <div>
      <PageHeader
        title={t(lang, 'history')}
        description={
          activeTab === 'primary'
            ? `${regionName(lang, region)} · ${t(lang, 'since')}`
            : `Whole India · 1901–2024 · ${wholeIndiaArchive.length} ${t(lang, 'years')}`
        }
      />

      {/* Series Switcher Tabs */}
      <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('primary')}
          className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap ${
            activeTab === 'primary'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {t(lang, 'tab_primary_series')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('archive')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap ${
            activeTab === 'archive'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
          <span>{t(lang, 'tab_archive_1901_2024')}</span>
        </button>
      </div>

      {activeTab === 'primary' ? (
        <>
          {/* Year Window Filter Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg px-4 py-3 flex items-center justify-between gap-3">
              <label
                htmlFor="hist-start-year"
                className="text-xs font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)]"
              >
                {t(lang, 'from_year')}
              </label>
              <input
                id="hist-start-year"
                type="number"
                min={1871}
                max={2015}
                step={1}
                value={startYear}
                onChange={(e) => setStartYear(Number(e.target.value))}
                className="w-28 rounded bg-[var(--bg-inset)] border border-[var(--border-card)] px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
              />
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg px-4 py-3 flex items-center justify-between gap-3">
              <label
                htmlFor="hist-end-year"
                className="text-xs font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)]"
              >
                {t(lang, 'to_year')}
              </label>
              <input
                id="hist-end-year"
                type="number"
                min={1872}
                max={2016}
                step={1}
                value={endYear}
                onChange={(e) => setEndYear(Number(e.target.value))}
                className="w-28 rounded bg-[var(--bg-inset)] border border-[var(--border-card)] px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
              />
            </div>
          </div>

          {!validRange || !extremes ? (
            <NoticeBox variant="warning">{rangeWarning}</NoticeBox>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mb-6">
                <KpiCard
                  label={t(lang, 'mean')}
                  value={refMean.toFixed(1)}
                  unit="mm"
                  footnote="1871–1995"
                />
                <KpiCard
                  label={t(lang, 'minimum')}
                  value={`${extremes.low.anomaly_pct >= 0 ? '+' : ''}${extremes.low.anomaly_pct.toFixed(1)}%`}
                  footnote={String(extremes.low.year)}
                  tone="red"
                />
                <KpiCard
                  label={t(lang, 'maximum')}
                  value={`${extremes.high.anomaly_pct >= 0 ? '+' : ''}${extremes.high.anomaly_pct.toFixed(1)}%`}
                  footnote={String(extremes.high.year)}
                  tone="blue"
                />
              </div>

              <section className="mb-6">
                <SectionHeading
                  title={t(lang, 'trend')}
                  subtitle={`${regionName(lang, region)} · ${startYear}–${endYear}`}
                />
                <RainfallTrendChart rows={filtered} lang={lang} theme={theme} />
              </section>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
                <section className="xl:col-span-6">
                  <SectionHeading
                    title={t(lang, 'monthly_pattern')}
                    subtitle={`${regionName(lang, region)} · ${startYear}–${endYear}`}
                  />
                  <MonthlyProfileChart
                    rows={filtered}
                    lang={lang}
                    theme={theme}
                  />
                </section>

                <section className="xl:col-span-6 space-y-5">
                  <div>
                    <SectionHeading title={t(lang, 'top_dry')} />
                    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                          <thead>
                            <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase text-[var(--ink-muted)]">
                              <th className="py-2 px-3">{t(lang, 'year')}</th>
                              <th className="py-2 px-3 text-right">
                                {t(lang, 'observed')}
                              </th>
                              <th className="py-2 px-3 text-right">
                                {t(lang, 'anomaly')}
                              </th>
                              <th className="py-2 px-3">
                                {t(lang, 'category')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)]">
                            {extremes.topDry.map((r) => (
                              <tr
                                key={r.year}
                                className="hover:bg-[var(--bg-surface-hover)]"
                              >
                                <td className="py-2 px-3 font-mono tabular-nums text-[var(--ink-primary)]">
                                  {r.year}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                                  {r.JJAS.toFixed(1)} mm
                                </td>
                                <td
                                  className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${anomalyTextClass(r.anomaly_pct)}`}
                                >
                                  {r.anomaly_pct >= 0 ? '+' : ''}
                                  {r.anomaly_pct.toFixed(1)}%
                                </td>
                                <td className="py-2 px-3">
                                  <RiskIndicator
                                    rainfallClass={r.rainfall_class}
                                    lang={lang}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  <div>
                    <SectionHeading title={t(lang, 'top_wet')} />
                    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                          <thead>
                            <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase text-[var(--ink-muted)]">
                              <th className="py-2 px-3">{t(lang, 'year')}</th>
                              <th className="py-2 px-3 text-right">
                                {t(lang, 'observed')}
                              </th>
                              <th className="py-2 px-3 text-right">
                                {t(lang, 'anomaly')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)]">
                            {extremes.topWet.map((r) => (
                              <tr
                                key={r.year}
                                className="hover:bg-[var(--bg-surface-hover)]"
                              >
                                <td className="py-2 px-3 font-mono tabular-nums text-[var(--ink-primary)]">
                                  {r.year}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--ink-body)]">
                                  {r.JJAS.toFixed(1)} mm
                                </td>
                                <td
                                  className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${anomalyTextClass(r.anomaly_pct)}`}
                                >
                                  {r.anomaly_pct >= 0 ? '+' : ''}
                                  {r.anomaly_pct.toFixed(1)}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              <section className="mb-6">
                <SectionHeading
                  title={t(lang, 'heatmap')}
                  subtitle={`${startYear}–${endYear} · 5 ${t(lang, 'regions').toLowerCase()}`}
                />
                <AnomalyHeatmap
                  rainfall={rainfall}
                  startYear={startYear}
                  endYear={endYear}
                  lang={lang}
                  theme={theme}
                />
              </section>

              <div>
                <button
                  type="button"
                  onClick={handleDownloadPrimaryCsv}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>{t(lang, 'download_data')}</span>
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        /* Stored Whole-India 1901–2024 Examination Archive Tab */
        <div className="space-y-6">
          <NoticeBox variant="info">{t(lang, 'archive_notice')}</NoticeBox>

          {archiveStats && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <KpiCard
                label={t(lang, 'records')}
                value={String(wholeIndiaArchive.length)}
                unit={t(lang, 'years')}
                footnote="1901–2024 · Whole India"
              />
              <KpiCard
                label={t(lang, 'archive_monsoon')}
                value={archiveStats.refMean.toFixed(1)}
                unit="mm"
                footnote="1901–1995 ref mean"
                tone="teal"
              />
              <KpiCard
                label={t(lang, 'archive_recent')}
                value={archiveStats.recentMean.toFixed(1)}
                unit="mm"
                footnote="2017–2024 JJAS (n = 8)"
                tone="blue"
              />
              <KpiCard
                label={t(lang, 'archive_mean_diff')}
                value={archiveStats.meanAbsDiff.toFixed(1)}
                unit="mm"
                footnote={`n = ${archiveStats.overlapCount} (1901–2016)`}
                tone="amber"
              />
            </div>
          )}

          {/* 1901–2024 JJAS Trend & Monthly Distribution */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="xl:col-span-7">
              <SectionHeading
                title={`${t(lang, 'archive_monsoon')} · 1901–2024`}
                subtitle={t(lang, 'rolling')}
              />
              <RainfallTrendChart
                rows={wholeIndiaArchive}
                lang={lang}
                theme={theme}
              />
            </section>
            <section className="xl:col-span-5">
              <SectionHeading
                title={t(lang, 'monthly_pattern')}
                subtitle="1901–2024 · Whole India"
              />
              <MonthlyProfileChart
                rows={wholeIndiaArchive}
                lang={lang}
                theme={theme}
              />
            </section>
          </div>

          {/* Cross-Series Overlap Examination */}
          <section>
            <SectionHeading
              title={t(lang, 'archive_overlap_title')}
              subtitle={t(lang, 'archive_overlap_desc')}
            />
            <ArchiveOverlapChart
              archive={wholeIndiaArchive}
              primaryAllIndia={primaryAllIndia}
              lang={lang}
              theme={theme}
            />
          </section>

          {/* Searchable 1901–2024 Full Examination Table */}
          <section>
            <SectionHeading
              title={t(lang, 'archive_table_title')}
              subtitle={`${filteredArchiveRows.length} / ${wholeIndiaArchive.length}`}
              action={
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--ink-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={archiveYearFilter}
                      onChange={(e) => setArchiveYearFilter(e.target.value)}
                      placeholder={t(lang, 'archive_search_year')}
                      className="w-48 rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent-teal)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadArchiveCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t(lang, 'archive_download')}</span>
                  </button>
                </div>
              }
            />

            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">
                        {t(lang, 'year')}
                      </th>
                      <th className="py-2.5 px-2.5 text-right font-medium">
                        JF
                      </th>
                      <th className="py-2.5 px-2.5 text-right font-medium">
                        MAM
                      </th>
                      <th className="py-2.5 px-2.5 text-right font-medium text-[var(--accent-teal)]">
                        JJAS
                      </th>
                      <th className="py-2.5 px-2.5 text-right font-medium">
                        OND
                      </th>
                      <th className="py-2.5 px-2.5 text-right font-medium">
                        Annual
                      </th>
                      <th className="py-2.5 px-3 text-right font-medium">
                        {t(lang, 'anomaly')}
                      </th>
                      {MONTHS.map((m) => (
                        <th
                          key={m}
                          className="py-2.5 px-2 text-right font-medium"
                        >
                          {m}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredArchiveRows.map((row) => (
                      <tr
                        key={row.year}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-2 px-3 font-semibold text-[var(--ink-primary)]">
                          {row.year}
                        </td>
                        <td className="py-2 px-2.5 text-right text-[var(--ink-secondary)]">
                          {row.JF.toFixed(1)}
                        </td>
                        <td className="py-2 px-2.5 text-right text-[var(--ink-secondary)]">
                          {row.MAM.toFixed(1)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-semibold text-[var(--ink-primary)]">
                          {row.JJAS.toFixed(1)}
                        </td>
                        <td className="py-2 px-2.5 text-right text-[var(--ink-secondary)]">
                          {row.OND.toFixed(1)}
                        </td>
                        <td className="py-2 px-2.5 text-right text-[var(--ink-body)]">
                          {row.ANN.toFixed(1)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${anomalyTextClass(row.anomaly_pct)}`}
                        >
                          {row.anomaly_pct >= 0 ? '+' : ''}
                          {row.anomaly_pct.toFixed(1)}%
                        </td>
                        {MONTHS.map((m) => (
                          <td
                            key={m}
                            className="py-2 px-2 text-right text-[var(--ink-muted)]"
                          >
                            {row[m].toFixed(1)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      <Footnote lang={lang} extra={t(lang, 'classification_notice')} />
    </div>
  );
}
