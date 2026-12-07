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
import type {
  IitmExtendedRecord,
  IitmStationRecord,
  IndoreAnnualSummaryRow,
  IndoreDailyCompositeRow,
  IndoreStationAuditRow,
  RainfallRecord,
  WholeIndiaArchiveRecord,
} from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import {
  MONTHS,
  regionName,
  t,
  type Language,
  type RegionName,
} from '../data/translations';

export function HistoricalAnalysisPage({
  rainfall,
  wholeIndiaArchive,
  iitmExtended,
  iitmStations,
  indoreStationAudit = [],
  indoreAnnualSummary = [],
  indoreDailyComposite = [],
  region,
  lang,
}: {
  rainfall: RainfallRecord[];
  wholeIndiaArchive: WholeIndiaArchiveRecord[];
  iitmExtended: IitmExtendedRecord[];
  iitmStations: IitmStationRecord[];
  indoreStationAudit?: IndoreStationAuditRow[];
  indoreAnnualSummary?: IndoreAnnualSummaryRow[];
  indoreDailyComposite?: IndoreDailyCompositeRow[];
  region: RegionName;
  lang: Language;
}) {
  const [activeTab, setActiveTab] = useState<
    'primary' | 'extended' | 'indore' | 'archive'
  >('primary');
  const [startYear, setStartYear] = useState<number>(1950);
  const [endYear, setEndYear] = useState<number>(2016);
  const [archiveYearFilter, setArchiveYearFilter] = useState<string>('');
  const [extRegionCode, setExtRegionCode] = useState<string>('AI');
  const [stationFilter, setStationFilter] = useState<string>('');
  const [indoreYearFilter, setIndoreYearFilter] = useState<string>('2023');
  const [indoreJjasOnly, setIndoreJjasOnly] = useState<boolean>(true);
  const [indoreSearch, setIndoreSearch] = useState<string>('');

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

  const extRegionOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of iitmExtended) {
      if (!map.has(r.region_code)) map.set(r.region_code, r.region);
    }
    return ['AI', 'SPI', 'WPI', 'NWI', 'NEI', 'NCI', 'NMI', 'EPI']
      .filter((c) => map.has(c))
      .map((code) => ({ code, label: map.get(code)! }));
  }, [iitmExtended]);

  const extRegionRows = useMemo(
    () =>
      iitmExtended
        .filter((r) => r.region_code === extRegionCode)
        .sort((a, b) => a.year - b.year),
    [iitmExtended, extRegionCode],
  );

  const extStats = useMemo(() => {
    if (extRegionRows.length === 0) return null;
    let low = extRegionRows[0];
    let high = extRegionRows[0];
    for (const r of extRegionRows) {
      if (r.JJAS < low.JJAS) low = r;
      if (r.JJAS > high.JJAS) high = r;
    }
    return {
      firstYear: extRegionRows[0].year,
      lastYear: extRegionRows[extRegionRows.length - 1].year,
      count: extRegionRows.length,
      refMean: extRegionRows[0].reference_mm,
      low,
      high,
    };
  }, [extRegionRows]);

  const filteredStations = useMemo(() => {
    const q = stationFilter.trim().toLowerCase();
    if (!q) return iitmStations;
    return iitmStations.filter(
      (s) =>
        s.district.toLowerCase().includes(q) ||
        s.subdivision.toLowerCase().includes(q) ||
        s.wmo_no.toLowerCase().includes(q),
    );
  }, [iitmStations, stationFilter]);

  const handleDownloadExtendedCsv = () => {
    if (extRegionRows.length === 0) return;
    const headers = [
      'region_code',
      'region',
      'year',
      'JJAS',
      'ANN',
      'reference_mm_pre1941',
      'anomaly_pct',
      'rainfall_class',
    ];
    const csv = toCsvString(
      headers,
      extRegionRows.map((r) => ({
        region_code: r.region_code,
        region: r.region,
        year: r.year,
        JJAS: r.JJAS,
        ANN: r.ANN ?? '',
        reference_mm_pre1941: r.reference_mm.toFixed(1),
        anomaly_pct: r.anomaly_pct.toFixed(2),
        rainfall_class: r.rainfall_class,
      })),
    );
    downloadTextFile(
      csv,
      `iitm_extended_1813_2006_${extRegionCode.toLowerCase()}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadStationsCsv = () => {
    if (iitmStations.length === 0) return;
    const csv = toCsvString(
      ['district', 'subdivision', 'wmo_no', 'lat_deg', 'lon_deg', 'alt_m'],
      iitmStations.map((s) => ({
        district: s.district,
        subdivision: s.subdivision,
        wmo_no: s.wmo_no,
        lat_deg: s.lat_deg,
        lon_deg: s.lon_deg,
        alt_m: s.alt_m ?? '',
      })),
    );
    downloadTextFile(
      csv,
      'iitm_306_rain_gauge_stations.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const indoreStats = useMemo(() => {
    const activeStations = indoreStationAudit.filter((s) => s.n_days > 0).length;
    const emptyStations = indoreStationAudit.filter((s) => s.n_days === 0).length;
    const fullJjas = indoreAnnualSummary.filter((y) => y.jjas_mm !== null);
    const meanJjas =
      fullJjas.length > 0
        ? fullJjas.reduce((s, y) => s + (y.jjas_mm ?? 0), 0) / fullJjas.length
        : 0;
    let peakStation: IndoreStationAuditRow | null = null;
    for (const st of indoreStationAudit) {
      if (
        st.peak_day_mm !== null &&
        (!peakStation ||
          (peakStation.peak_day_mm ?? 0) < st.peak_day_mm)
      ) {
        peakStation = st;
      }
    }
    return {
      activeStations,
      emptyStations,
      totalFiles: indoreStationAudit.length,
      meanJjas,
      fullSeasons: fullJjas.length,
      peakStation,
    };
  }, [indoreStationAudit, indoreAnnualSummary]);

  const filteredIndoreDaily = useMemo(() => {
    const q = indoreSearch.trim().toLowerCase();
    return indoreDailyComposite
      .filter((r) => {
        if (indoreYearFilter !== 'ALL' && String(r.year) !== indoreYearFilter) {
          return false;
        }
        if (indoreJjasOnly && (r.month < 6 || r.month > 9)) {
          return false;
        }
        if (!q) return true;
        return (
          r.date.includes(q) ||
          r.sun_naks.toLowerCase().includes(q) ||
          r.moon_naks.toLowerCase().includes(q) ||
          r.paksa.toLowerCase().includes(q)
        );
      })
      .slice()
      .reverse();
  }, [indoreDailyComposite, indoreYearFilter, indoreJjasOnly, indoreSearch]);

  const handleDownloadIndoreCompositeCsv = () => {
    if (filteredIndoreDaily.length === 0) return;
    const headers = Object.keys(filteredIndoreDaily[0]);
    const csv = toCsvString(
      headers,
      filteredIndoreDaily.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      `imd_indore_daily_composite_${indoreYearFilter.toLowerCase()}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  return (
    <div>
      <PageHeader
        title={t(lang, 'history')}
        description={
          activeTab === 'primary'
            ? `${regionName(lang, region)} · ${t(lang, 'since')}`
            : activeTab === 'archive'
              ? `Whole India · 1901–2024 · ${wholeIndiaArchive.length} ${t(lang, 'years')}`
              : activeTab === 'indore'
                ? `IMD NDCQ-2026-08-096 · Indore District Daily Station Archive (2020–2025 · ${indoreStats.activeStations} active / ${indoreStats.totalFiles} files)`
                : `IITM Longest Instrumental Series · 1813–2006 · 8 Regions (${iitmExtended.length.toLocaleString()} region-years) & ${iitmStations.length} Stations`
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
          onClick={() => setActiveTab('extended')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap ${
            activeTab === 'extended'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
          <span>IITM Extended 1813–2006 (8 Regions &amp; 306 Stations)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('indore')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap ${
            activeTab === 'indore'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
          <span>IMD Daily · Indore (2020–2025)</span>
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
                <RainfallTrendChart rows={filtered} lang={lang} />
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
      ) : activeTab === 'extended' ? (
        /* Uploaded IITM Longest Instrumental 1813–2006 (8 Regions) + 306-Station Network */
        <div className="space-y-6">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[var(--ink-primary)]">
                IITM Longest Instrumental Rainfall Series (1813–2006 · 8 Macro-Regions)
              </div>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                Direct empirical series used for the 160-test regional Jyotiṣa falsification suite (Calibration ≤ 1940 → Locked Held-Out 1941–2006).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label="Select IITM 1813–2006 region"
                value={extRegionCode}
                onChange={(e) => setExtRegionCode(e.target.value)}
                className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
              >
                {extRegionOptions.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleDownloadExtendedCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download {extRegionCode} CSV</span>
              </button>
            </div>
          </div>

          {extStats && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <KpiCard
                label="Valid JJAS Years"
                value={String(extStats.count)}
                unit="yrs"
                footnote={`${extStats.firstYear}–${extStats.lastYear} · ${extRegionCode}`}
              />
              <KpiCard
                label="Calibration Mean (≤ 1940)"
                value={extStats.refMean.toFixed(1)}
                unit="mm"
                footnote="Baseline for locked Held-Out"
                tone="teal"
              />
              <KpiCard
                label="Driest JJAS Monsoon"
                value={`${extStats.low.JJAS.toFixed(1)} mm`}
                footnote={`${extStats.low.year} (${extStats.low.anomaly_pct.toFixed(1)}%)`}
                tone="red"
              />
              <KpiCard
                label="Wettest JJAS Monsoon"
                value={`${extStats.high.JJAS.toFixed(1)} mm`}
                footnote={`${extStats.high.year} (+${extStats.high.anomaly_pct.toFixed(1)}%)`}
                tone="blue"
              />
            </div>
          )}

          <section>
            <SectionHeading
              title={`JJAS Monsoon Rainfall Trend (${extRegionCode} · ${extStats?.firstYear ?? 1813}–${extStats?.lastYear ?? 2006})`}
              subtitle="Annual JJAS total (mm) with 10-year rolling mean across the full longest instrumental record"
            />
            <RainfallTrendChart rows={extRegionRows} lang={lang} />
          </section>

          {/* IITM 306-Station Rain-Gauge Network Metadata */}
          <section>
            <SectionHeading
              title={`IITM Homogeneous Rain-Gauge Network (${iitmStations.length} Stations · ${new Set(iitmStations.map((s) => s.subdivision)).size} Subdivisions)`}
              subtitle="Uploaded station catalog (`iitm-imr-stn.txt`) providing district coordinates and altitudes behind IITM rainfall series"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--ink-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={stationFilter}
                      onChange={(e) => setStationFilter(e.target.value)}
                      placeholder="Filter district, subdivision, WMO…"
                      className="w-56 rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent-teal)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadStationsCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                    <span>Stations CSV</span>
                  </button>
                </div>
              }
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">District</th>
                      <th className="py-2.5 px-3 font-medium">Sub-Division</th>
                      <th className="py-2.5 px-3 font-medium text-right">WMO No</th>
                      <th className="py-2.5 px-3 font-medium text-right">Lat (°N)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Lon (°E)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Alt (m)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredStations.map((st, idx) => (
                      <tr
                        key={`${st.district}-${st.wmo_no}-${idx}`}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-1.5 px-3 font-sans font-medium text-[var(--ink-primary)]">
                          {st.district}
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[var(--ink-secondary)]">
                          {st.subdivision}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-muted)]">
                          {st.wmo_no || '—'}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-body)]">
                          {st.lat_deg.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-body)]">
                          {st.lon_deg.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-muted)]">
                          {st.alt_m !== null ? `${st.alt_m} m` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      ) : activeTab === 'indore' ? (
        /* IMD NDCQ-2026-08-096 Daily Station Rainfall Archive — Indore District (2020–2025) */
        <div className="space-y-6">
          <NoticeBox variant="info">
            <span className="font-semibold text-[var(--ink-primary)]">
              IMD NDCQ-2026-08-096 Indore District Daily Rain-Gauge Audit:
            </span>{' '}
            All 8 uploaded station CSVs were parsed verbatim. <strong>7 stations</strong> supply
            daily rainfall records spanning <span className="font-mono">2020-01-01</span> to{' '}
            <span className="font-mono">2025-05-31</span> (5 complete JJAS monsoons 2020–2024 + Jan–May 2025).
            Source-integrity audit: <span className="font-mono">MANPUR(TAPPA)</span> contains{' '}
            <strong>0 data rows (empty file)</strong> and <span className="font-mono">HATOD</span> covers
            only <span className="font-mono">Jul–Dec 2023</span> (June missing). No missing values were fabricated.
          </NoticeBox>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <KpiCard
              label="Uploaded Stations"
              value={`${indoreStats.activeStations} / ${indoreStats.totalFiles}`}
              footnote={`${indoreStats.emptyStations} empty file (MANPUR) · 1 partial (HATOD)`}
              tone="amber"
            />
            <KpiCard
              label="Composite Daily Series"
              value={indoreDailyComposite.length.toLocaleString()}
              unit="days"
              footnote="2020-01-01 to 2025-05-31 (610 JJAS d)"
              tone="teal"
            />
            <KpiCard
              label="Mean JJAS (2020–2024)"
              value={indoreStats.meanJjas.toFixed(1)}
              unit="mm"
              footnote={`District composite across ${indoreStats.fullSeasons} full monsoons`}
              tone="blue"
            />
            <KpiCard
              label="Peak Station Day"
              value={
                indoreStats.peakStation?.peak_day_mm !== null &&
                indoreStats.peakStation?.peak_day_mm !== undefined
                  ? `${indoreStats.peakStation.peak_day_mm.toFixed(1)} mm`
                  : '—'
              }
              footnote={
                indoreStats.peakStation
                  ? `${indoreStats.peakStation.station} · ${indoreStats.peakStation.peak_day_date}`
                  : '—'
              }
              tone="red"
            />
          </div>

          {/* 8-Station Quality & Completeness Audit */}
          <section>
            <SectionHeading
              title="8-Station Completeness & Quality Audit (Indore District · Madhya Pradesh)"
              subtitle="Exact date spans, valid daily record counts, full JJAS seasons, rainy days (≥2.5 mm), heavy days (≥64.5 mm), and single-day extremes"
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">Station (ID)</th>
                      <th className="py-2.5 px-3 font-medium">Coords (°N, °E)</th>
                      <th className="py-2.5 px-3 font-medium">Audit Status</th>
                      <th className="py-2.5 px-3 font-medium">Date Span</th>
                      <th className="py-2.5 px-3 font-medium text-right">Days</th>
                      <th className="py-2.5 px-3 font-medium text-right">Mean JJAS</th>
                      <th className="py-2.5 px-3 font-medium text-right">Rainy / Heavy</th>
                      <th className="py-2.5 px-3 font-medium text-right">Peak Day</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {indoreStationAudit.map((st) => {
                      const isEmpty = st.n_days === 0;
                      const isPartial = st.status.includes('PARTIAL');
                      return (
                        <tr
                          key={st.station}
                          className={`hover:bg-[var(--bg-surface-hover)] ${
                            isEmpty ? 'bg-[var(--bg-warning)]/40' : ''
                          }`}
                        >
                          <td className="py-2 px-3 whitespace-nowrap">
                            <div className="font-sans font-semibold text-[var(--ink-primary)]">
                              {st.station}
                            </div>
                            <div className="text-[10.5px] text-[var(--ink-muted)]">
                              ID: {st.station_id}
                            </div>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-[var(--ink-secondary)]">
                            {st.lat_deg.toFixed(4)}, {st.lon_deg.toFixed(4)}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 text-[10.5px] ${
                                isEmpty
                                  ? 'bg-[var(--bg-error)] text-[var(--ink-error)] border-[var(--border-error)] font-semibold'
                                  : isPartial
                                    ? 'bg-[var(--bg-warning)] text-[var(--ink-warning)] border-[var(--border-warning)] font-medium'
                                    : 'bg-[#DBEAFE] text-[#005A96] border-[#93C5FD]'
                              }`}
                            >
                              {st.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-[var(--ink-body)]">
                            {st.start_date} → {st.end_date}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-[var(--ink-primary)]">
                            {st.n_days.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--accent-teal)] font-semibold">
                            {st.mean_jjas_mm !== null ? `${st.mean_jjas_mm.toFixed(1)} mm` : '—'}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--ink-secondary)]">
                            {st.rainy_days_ge2_5mm} / {st.heavy_days_ge64_5mm}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-body)]">
                            {st.peak_day_mm !== null
                              ? `${st.peak_day_mm.toFixed(1)} mm (${st.peak_day_date})`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Indore District Composite Annual Summary (2020–2025) */}
          <section>
            <SectionHeading
              title="Indore District Composite Seasonal Summary (2020–2025)"
              subtitle="District daily mean across reporting stations · Local Indore Onset Proxy = first June/July day ≥ 2.5 mm with 3-day cumulative ≥ 15 mm (distinct from official Kerala onset)"
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">Year</th>
                      <th className="py-2.5 px-3 font-medium">Coverage</th>
                      <th className="py-2.5 px-3 font-medium text-right">Max Stns</th>
                      <th className="py-2.5 px-3 font-medium text-right">MAM (mm)</th>
                      <th className="py-2.5 px-3 font-medium text-right text-[var(--accent-teal)]">
                        JJAS (mm)
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">Annual (mm)</th>
                      <th className="py-2.5 px-3 font-medium text-right">JJAS Rainy / Heavy</th>
                      <th className="py-2.5 px-3 font-medium">Local Indore Onset Proxy</th>
                      <th className="py-2.5 px-3 font-medium text-right">Peak JJAS Composite Day</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {indoreAnnualSummary.map((yr) => (
                      <tr
                        key={yr.year}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-2 px-3 font-semibold text-[var(--ink-primary)]">
                          {yr.year}
                        </td>
                        <td className="py-2 px-3 font-sans text-[var(--ink-secondary)]">
                          {yr.coverage}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                          {yr.active_stations_max}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                          {yr.mam_mm.toFixed(1)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[var(--accent-teal)]">
                          {yr.jjas_mm !== null ? yr.jjas_mm.toFixed(1) : '—'}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                          {yr.annual_mm !== null ? yr.annual_mm.toFixed(1) : '—'}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--ink-secondary)]">
                          {yr.jjas_rainy_days !== null
                            ? `${yr.jjas_rainy_days}d / ${yr.jjas_heavy_days ?? 0}d`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap text-[var(--ink-primary)]">
                          {yr.local_indore_onset_date !== '—'
                            ? `${yr.local_indore_onset_date} (DOY ${yr.local_indore_onset_doy})`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap text-[var(--ink-body)]">
                          {yr.peak_jjas_day_mm !== null
                            ? `${yr.peak_jjas_day_mm.toFixed(1)} mm (${yr.peak_jjas_day_date})`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Searchable Daily Composite & Sidereal Ephemeris Explorer */}
          <section>
            <SectionHeading
              title="Indore Daily Composite & Sidereal Ephemeris Log (2020–2025)"
              subtitle={`Showing ${filteredIndoreDaily.length.toLocaleString()} daily records paired with Lahiri solar/lunar nakṣatras and tithi`}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter Indore daily year"
                    value={indoreYearFilter}
                    onChange={(e) => setIndoreYearFilter(e.target.value)}
                    className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-2.5 py-1.5 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
                  >
                    <option value="ALL">All Years (2020–2025)</option>
                    {['2025', '2024', '2023', '2022', '2021', '2020'].map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setIndoreJjasOnly((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      indoreJjasOnly
                        ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    {indoreJjasOnly ? 'JJAS Monsoon Only' : 'All 12 Months'}
                  </button>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--ink-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={indoreSearch}
                      onChange={(e) => setIndoreSearch(e.target.value)}
                      placeholder="Date or nakṣatra…"
                      className="w-44 rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent-teal)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadIndoreCompositeCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Composite CSV</span>
                  </button>
                </div>
              }
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">Date</th>
                      <th className="py-2.5 px-3 font-medium text-right">Stns</th>
                      <th className="py-2.5 px-3 font-medium text-right text-[var(--accent-teal)]">
                        Mean (mm)
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">Max Stn (mm)</th>
                      <th className="py-2.5 px-3 font-medium">Sun Nakṣatra</th>
                      <th className="py-2.5 px-3 font-medium">Moon Nakṣatra</th>
                      <th className="py-2.5 px-3 font-medium">Pakṣa / Tithi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredIndoreDaily.map((d) => (
                      <tr
                        key={d.date}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-1.5 px-3 font-semibold text-[var(--ink-primary)]">
                          {d.date}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-muted)]">
                          {d.n_stations}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right font-semibold ${
                            d.district_mean_mm >= 64.5
                              ? 'text-[var(--accent-blue)]'
                              : d.district_mean_mm >= 2.5
                                ? 'text-[var(--accent-teal)]'
                                : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {d.district_mean_mm.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-secondary)]">
                          {d.district_max_mm.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[var(--ink-body)]">
                          {d.sun_naks}
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[var(--ink-primary)]">
                          {d.moon_naks}
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[var(--ink-secondary)] whitespace-nowrap">
                          {d.paksa} · T{d.tithi}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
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
