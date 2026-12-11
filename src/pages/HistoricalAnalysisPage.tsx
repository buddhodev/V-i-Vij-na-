import React, { useMemo, useState } from 'react';
import { Database, Download, Search } from 'lucide-react';
import {
  AnomalyHeatmap,
  ArchiveOverlapChart,
  ImdKeralaOnsetChart,
  ImdLrfComparisonChart,
  MonthlyProfileChart,
  PaleoProxyChart,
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
  ImdKeralaOnsetRow,
  ImdLrfAnnualRow,
  ImdLrfBenchmarkRow,
  ImdOnsetVerificationRow,
  ImdRegionalTargetRow,
  ImdResidualCorrectionRow,
  IndoreAnnualSummaryRow,
  IndoreDailyCompositeRow,
  IndoreStationAuditRow,
  PaleoCalibrationRow,
  PaleoFileAuditRow,
  PaleoFormulaGEpochRow,
  PaleoSeriesPointRow,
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
  paleoFileAudit = [],
  paleoSahiyaSeries = [],
  paleoMawmluhSeries = [],
  paleoCalibration = [],
  paleoFormulaGEpochs = [],
  imdKeralaOnset = [],
  imdLrfAnnual = [],
  imdLrfBenchmark = [],
  imdRegionalTargets = [],
  imdOnsetVerification = [],
  imdResidualCorrection = [],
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
  paleoFileAudit?: PaleoFileAuditRow[];
  paleoSahiyaSeries?: PaleoSeriesPointRow[];
  paleoMawmluhSeries?: PaleoSeriesPointRow[];
  paleoCalibration?: PaleoCalibrationRow[];
  paleoFormulaGEpochs?: PaleoFormulaGEpochRow[];
  imdKeralaOnset?: ImdKeralaOnsetRow[];
  imdLrfAnnual?: ImdLrfAnnualRow[];
  imdLrfBenchmark?: ImdLrfBenchmarkRow[];
  imdRegionalTargets?: ImdRegionalTargetRow[];
  imdOnsetVerification?: ImdOnsetVerificationRow[];
  imdResidualCorrection?: ImdResidualCorrectionRow[];
  region: RegionName;
  lang: Language;
}) {
  const [activeTab, setActiveTab] = useState<
    'primary' | 'extended' | 'indore' | 'paleo' | 'imd_official' | 'archive'
  >('primary');
  const [startYear, setStartYear] = useState<number>(1950);
  const [endYear, setEndYear] = useState<number>(2016);
  const [archiveYearFilter, setArchiveYearFilter] = useState<string>('');
  const [extRegionCode, setExtRegionCode] = useState<string>('AI');
  const [stationFilter, setStationFilter] = useState<string>('');
  const [indoreYearFilter, setIndoreYearFilter] = useState<string>('2023');
  const [indoreJjasOnly, setIndoreJjasOnly] = useState<boolean>(true);
  const [indoreSearch, setIndoreSearch] = useState<string>('');
  const [paleoCaveTab, setPaleoCaveTab] = useState<
    'sahiya_recent' | 'sahiya_full' | 'mawmluh'
  >('sahiya_recent');
  const [onsetSearch, setOnsetSearch] = useState<string>('');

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

  const paleoChartPoints = useMemo(() => {
    if (paleoCaveTab === 'mawmluh') {
      return paleoMawmluhSeries.map((p) => ({
        year: p.year_ce,
        value: p.d18o ?? p.moisture_z,
        z: p.moisture_z,
      }));
    }
    const base =
      paleoCaveTab === 'sahiya_recent'
        ? paleoSahiyaSeries.filter((p) => p.year_ce >= -920)
        : paleoSahiyaSeries;
    const stride = base.length > 1400 ? 2 : 1;
    const out: Array<{ year: number; value: number; z: number }> = [];
    for (let i = 0; i < base.length; i += stride) {
      const p = base[i];
      out.push({
        year: p.year_ce,
        value: p.d18o ?? p.moisture_z,
        z: p.moisture_z,
      });
    }
    return out;
  }, [paleoCaveTab, paleoSahiyaSeries, paleoMawmluhSeries]);

  const paleoSummaryStats = useMemo(() => {
    const chronOnly = paleoFileAudit.filter((f) => f.n_isotopes === 0).length;
    const superseded = paleoFileAudit.filter((f) =>
      f.entity_status.toLowerCase().includes('superseded'),
    ).length;
    const sahNwi10 = paleoCalibration.find(
      (c) =>
        c.cave.includes('Sahiya') &&
        c.region_code === 'NWI' &&
        c.smoothing_yr === 10,
    );
    const mawNci10 = paleoCalibration.find(
      (c) =>
        c.cave.includes('Mawmluh') &&
        c.region_code === 'NCI' &&
        c.smoothing_yr === 10,
    );
    return {
      totalFiles: paleoFileAudit.length,
      chronOnly,
      superseded,
      epochCount: paleoFormulaGEpochs.length,
      sahNwiR: sahNwi10?.pearson_r_moisture ?? 0.494,
      mawNciR: mawNci10?.pearson_r_moisture ?? 0.47,
    };
  }, [paleoFileAudit, paleoCalibration, paleoFormulaGEpochs]);

  const handleDownloadPaleoAuditCsv = () => {
    if (paleoFileAudit.length === 0) return;
    const headers = Object.keys(paleoFileAudit[0]);
    const csv = toCsvString(
      headers,
      paleoFileAudit.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'noaa_sisalv3_paleo_13file_audit.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadPaleoSeriesCsv = () => {
    const src =
      paleoCaveTab === 'mawmluh' ? paleoMawmluhSeries : paleoSahiyaSeries;
    if (src.length === 0) return;
    const headers = Object.keys(src[0]);
    const csv = toCsvString(
      headers,
      src.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      paleoCaveTab === 'mawmluh'
        ? 'mawmluh_cave_master_1081_1906ce.csv'
        : 'sahiya_cave_master_3756bce_2006ce.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const filteredImdOnset = useMemo(() => {
    const q = onsetSearch.trim().toLowerCase();
    const list = [...imdKeralaOnset].reverse();
    if (!q) return list;
    return list.filter(
      (r) =>
        String(r.year).includes(q) ||
        r.actual_date.toLowerCase().includes(q) ||
        r.onset_category.toLowerCase().includes(q) ||
        r.provenance.toLowerCase().includes(q),
    );
  }, [imdKeralaOnset, onsetSearch]);

  const imdMmeBench = useMemo(
    () =>
      imdLrfBenchmark.find(
        (b) =>
          b.subset_id === 'ERA_2021_2026' && b.class_scheme.includes('±4%'),
      ),
    [imdLrfBenchmark],
  );
  const imdMmeStage1Bench = useMemo(
    () =>
      imdLrfBenchmark.find(
        (b) =>
          b.subset_id === 'ERA_2021_2026_STAGE1' && b.class_scheme.includes('±4%'),
      ),
    [imdLrfBenchmark],
  );
  const imdEra1988Bench = useMemo(
    () =>
      imdLrfBenchmark.find(
        (b) =>
          b.subset_id === 'ERA_1988_2002' && b.class_scheme.includes('±4%'),
      ),
    [imdLrfBenchmark],
  );
  const imdEra2003Bench = useMemo(
    () =>
      imdLrfBenchmark.find(
        (b) =>
          b.subset_id === 'ERA_2003_2020' && b.class_scheme.includes('±4%'),
      ),
    [imdLrfBenchmark],
  );
  const imdOnsetOpBench = useMemo(
    () => imdOnsetVerification.find((r) => r.rule_id === 'IMD-OP-ONSET'),
    [imdOnsetVerification],
  );
  const onsetOfficialStats = useMemo(() => {
    const off = imdKeralaOnset.filter((r) => r.year >= 1901);
    const n = off.length;
    const meanD = n ? off.reduce((s, r) => s + r.days_from_june1, 0) / n : 0;
    const sdD = n
      ? Math.sqrt(
          off.reduce((s, r) => s + (r.days_from_june1 - meanD) ** 2, 0) / n,
        )
      : 0;
    const fc = imdKeralaOnset.filter((r) => r.imd_abs_error_days !== null);
    const within4 = fc.filter((r) => (r.imd_abs_error_days ?? 99) <= 4).length;
    return { n, meanD, sdD, fcN: fc.length, within4 };
  }, [imdKeralaOnset]);
  const residSigCount = useMemo(
    () =>
      imdResidualCorrection.filter((r) =>
        r.verdict.toLowerCase().includes('improves'),
      ).length,
    [imdResidualCorrection],
  );
  const residRainBounds = useMemo(() => {
    const rainRows = imdResidualCorrection.filter(
      (r) => r.target_id === 'IMD_RAINFALL_RESIDUAL',
    );
    if (!rainRows.length) return null;
    const base = rainRows[0].imd_raw_rmse_oos;
    const minH = Math.min(...rainRows.map((r) => r.hybrid_rmse_oos));
    const maxH = Math.max(...rainRows.map((r) => r.hybrid_rmse_oos));
    return { base, minH, maxH };
  }, [imdResidualCorrection]);

  const handleDownloadRegionalTargetsCsv = () => {
    if (imdRegionalTargets.length === 0) return;
    const headers = Object.keys(imdRegionalTargets[0]);
    const csv = toCsvString(
      headers,
      imdRegionalTargets.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'IMD_Regional_Seasonal_Targets_2025_2026.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadImdOnsetCsv = () => {
    if (imdKeralaOnset.length === 0) return;
    const headers = Object.keys(imdKeralaOnset[0]);
    const csv = toCsvString(
      headers,
      imdKeralaOnset.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'imd_kerala_onset_1870_2026.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadImdLrfCsv = () => {
    if (imdLrfAnnual.length === 0) return;
    const headers = Object.keys(imdLrfAnnual[0]);
    const csv = toCsvString(
      headers,
      imdLrfAnnual.map((r) => ({ ...r })),
    );
    downloadTextFile(
      csv,
      'imd_lrf_all_india_1988_2026.csv',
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
                : activeTab === 'paleo'
                  ? `NOAA WDS-Paleo / SISALv3 Speleothem δ¹⁸O Archives · ${paleoSummaryStats.totalFiles} Files (Sahiya Cave 3756 BCE–2006 CE & Mawmluh Cave 1081–1906 CE)`
                  : activeTab === 'imd_official'
                    ? `Official IMD Kerala Monsoon Onset (1870–2026 · ${imdKeralaOnset.length} yrs) & Quantitative All-India LRF Benchmarks (1988–2026 · ${imdLrfAnnual.length} yrs)`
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
          onClick={() => setActiveTab('paleo')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap ${
            activeTab === 'paleo'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
          <span>Paleoclimate · Speleothems (3756 BCE–2006 CE)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('imd_official')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap ${
            activeTab === 'imd_official'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
          <span>IMD Onset &amp; LRF (1870–2026)</span>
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
      ) : activeTab === 'paleo' ? (
        /* NOAA WDS-Paleo / SISALv3 Speleothem δ¹⁸O Paleoclimate Archive Tab */
        <div className="space-y-6">
          <NoticeBox variant="info">
            <span className="font-semibold text-[var(--ink-primary)]">
              NOAA WDS-Paleo / SISALv3 Speleothem δ¹⁸O Sign Convention &amp; Audit Summary:
            </span>{' '}
            All <strong>{paleoSummaryStats.totalFiles} uploaded paleoclimate files</strong> from Sahiya Cave
            (Uttarakhand, 30.60°N 77.87°E) and Mawmluh Cave (Meghalaya, 25.26°N 91.71°E) were parsed verbatim.
            In Indian Summer Monsoon cave carbonates, more <strong>negative δ¹⁸O = wetter monsoon</strong>; plots
            display the inverted <strong>Monsoon Moisture Index M_z = −z(δ¹⁸O)</strong> (
            <span className="font-mono">+M_z = Wetter</span>,{' '}
            <span className="font-mono">−M_z = Drier / Megadrought</span>). Strict audit flagged{' '}
            <strong>{paleoSummaryStats.chronOnly} chronology-only files</strong> (
            <span className="font-mono">SAH-A</span>, <span className="font-mono">SAH-B</span>: 0 isotope rows),
            superseded <span className="font-mono">SAH-AB</span> (excluded in favor of{' '}
            <span className="font-mono">SAH-AB_2023</span>), and 2 growth hiatuses in{' '}
            <span className="font-mono">SAH-6</span>. Full Formula G &amp; pre-instrumental astronomical tests
            appear in the <strong>Results → Step 3</strong> report.
          </NoticeBox>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <KpiCard
              label="NOAA / SISALv3 Files"
              value={String(paleoSummaryStats.totalFiles)}
              unit="files"
              footnote={`${paleoSummaryStats.chronOnly} chronology-only · ${paleoSummaryStats.superseded} superseded`}
              tone="teal"
            />
            <KpiCard
              label="Sahiya Cave Master"
              value="3756 BCE–2006 CE"
              footnote={`${paleoSahiyaSeries.length.toLocaleString()} pts · SAH-AB_2023 + SAH-2`}
              tone="blue"
            />
            <KpiCard
              label="Mawmluh Cave Annual"
              value="1081–1906 CE"
              footnote={`${paleoMawmluhSeries.length.toLocaleString()} annual yrs · MAW-Comp-Z (detrended)`}
              tone="teal"
            />
            <KpiCard
              label="10-yr IITM Calibration"
              value={`+${paleoSummaryStats.sahNwiR.toFixed(2)} / +${paleoSummaryStats.mawNciR.toFixed(2)}`}
              footnote="Sahiya↔NWI & Mawmluh↔NCI Pearson r"
              tone="amber"
            />
          </div>

          {/* Interactive Cave Moisture Index Curve */}
          <section className="space-y-3">
            <SectionHeading
              title="Speleothem Monsoon Moisture Index M_z = −z(δ¹⁸O)"
              subtitle="Positive values = stronger/wetter monsoon; negative values = drier/megadrought · Dashed vertical markers at 500 CE (Bṛhat Saṃhitā) & 1100 CE (Narapati)"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] p-0.5 text-xs">
                    {(
                      [
                        ['sahiya_recent', 'Sahiya (920 BCE–2006 CE)'],
                        ['sahiya_full', 'Sahiya Full (3756 BCE–2006 CE)'],
                        ['mawmluh', 'Mawmluh (1081–1906 CE)'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPaleoCaveTab(key)}
                        className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                          paleoCaveTab === key
                            ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadPaleoSeriesCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Master CSV</span>
                  </button>
                </div>
              }
            />
            <PaleoProxyChart points={paleoChartPoints} />
          </section>

          {/* 13-File Source-Integrity & Chronology Audit Table */}
          <section className="space-y-3">
            <SectionHeading
              title={`13-File NOAA WDS-Paleo / SISALv3 Source-Integrity & Chronology Audit`}
              subtitle="Verbatim metadata, DOIs, U/Th dating densities, hiatus flags, isotope counts, and master-curve inclusion status"
              action={
                <button
                  type="button"
                  onClick={handleDownloadPaleoAuditCsv}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                  <span>13-File Audit CSV</span>
                </button>
              }
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">Entity / Cave</th>
                      <th className="py-2.5 px-3 font-medium">Publication &amp; DOI</th>
                      <th className="py-2.5 px-3 font-medium">Status / Flags</th>
                      <th className="py-2.5 px-3 font-medium text-right">U/Th / Hiatus</th>
                      <th className="py-2.5 px-3 font-medium text-right">Isotope n</th>
                      <th className="py-2.5 px-3 font-medium">Span (CE)</th>
                      <th className="py-2.5 px-3 font-medium text-right">σ₁ (yr)</th>
                      <th className="py-2.5 px-3 font-medium">Master Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                    {paleoFileAudit.map((f) => {
                      const isChronOnly = f.n_isotopes === 0;
                      const isSuperseded = f.entity_status
                        .toLowerCase()
                        .includes('superseded');
                      const hasHiatus = f.n_hiatuses > 0;
                      const isUsed =
                        f.used_in_master.toUpperCase().includes('PRIMARY') ||
                        f.used_in_master.toLowerCase().includes('holocene') ||
                        f.used_in_master.toLowerCase().includes('component');
                      return (
                        <tr
                          key={f.filename}
                          className={`hover:bg-[var(--bg-surface-hover)] align-top ${
                            isChronOnly ? 'bg-[var(--bg-warning)]/40' : ''
                          }`}
                        >
                          <td className="py-2 px-3 whitespace-nowrap">
                            <div className="font-semibold text-[var(--ink-primary)]">
                              {f.entity_id}
                            </div>
                            <div className="font-sans text-[11px] text-[var(--ink-muted)]">
                              {f.site_name} ({f.lat.toFixed(2)}°N, {f.lon.toFixed(2)}°E)
                            </div>
                          </td>
                          <td className="py-2 px-3 font-sans text-[11.5px] max-w-[240px]">
                            <div className="text-[var(--ink-body)]">{f.publication}</div>
                            <div className="font-mono text-[10.5px] text-[var(--accent-teal)]">
                              {f.pub_doi} · {f.study_id}
                            </div>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 text-[10.5px] ${
                                isChronOnly
                                  ? 'bg-[var(--bg-error)] text-[var(--ink-error)] border-[var(--border-error)] font-semibold'
                                  : isSuperseded || hasHiatus
                                    ? 'bg-[var(--bg-warning)] text-[var(--ink-warning)] border-[var(--border-warning)] font-medium'
                                    : 'bg-[#DBEAFE] text-[#005A96] border-[#93C5FD]'
                              }`}
                            >
                              {isChronOnly
                                ? 'CHRONOLOGY-ONLY'
                                : hasHiatus
                                  ? `${f.entity_status} · ${f.n_hiatuses} hiatuses`
                                  : f.entity_status}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--ink-secondary)]">
                            {f.n_uth_dates} / {f.n_hiatuses}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-[var(--ink-primary)]">
                            {f.n_isotopes.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-[var(--ink-body)]">
                            {f.n_isotopes > 0
                              ? `${f.year_start_ce} → ${f.year_end_ce}`
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                            {f.mean_age_err_1s_yr}
                          </td>
                          <td className="py-2 px-3 font-sans text-[11px] max-w-[220px]">
                            <div
                              className={
                                isUsed
                                  ? 'font-semibold text-[var(--accent-teal)]'
                                  : 'text-[var(--ink-muted)]'
                              }
                            >
                              {f.used_in_master}
                            </div>
                            <div className="text-[10.5px] text-[var(--ink-muted)]">
                              {f.audit_notes}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      ) : activeTab === 'imd_official' ? (
        /* Official IMD Kerala Monsoon Onset (1870–2026) & All-India Operational LRF (1988–2026) */
        <div className="space-y-6">
          <NoticeBox variant="info">
            <span className="font-semibold text-[var(--ink-primary)]">
              Official IMD Operational Archives &amp; Pre-1901 Reconstructed Onset Provenance:
            </span>{' '}
            Combines <strong>1870–1900 Reconstructed Kerala Onset</strong> (Ananthakrishnan &amp; Soman, 1989:
            North Kerala 1870–1900, South Kerala 1891–1900), <strong>1901–2026 Official IMD Kerala Onset</strong>{' '}
            (n = {onsetOfficialStats.n}, mean June 1 {onsetOfficialStats.meanD >= 0 ? '+' : ''}
            {onsetOfficialStats.meanD.toFixed(2)} d, SD {onsetOfficialStats.sdD.toFixed(2)} d),{' '}
            <strong>2005–2026 IMD 6-Predictor Operational Onset Forecasts</strong>{' '}
            ({onsetOfficialStats.within4}/{onsetOfficialStats.fcN} ={' '}
            {imdOnsetOpBench ? `${imdOnsetOpBench.within_4d_pct.toFixed(1)}%` : '86.4%'} within ±4 d),{' '}
            <strong>1988–2026 Official IMD All-India JJAS Stage 1 (Apr) &amp; Stage 2 (May/Jun) LRF Forecasts</strong>{' '}
            (n = {imdLrfAnnual.length}), and{' '}
            <strong>2025–2026 Official IMD Regional &amp; Monthly Targets</strong>. See the{' '}
            <strong>Results</strong> tab for the full 5-Stage Publication Verification &amp; Ablation report.
          </NoticeBox>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <KpiCard
              label="Kerala Onset Archive"
              value={String(imdKeralaOnset.length)}
              unit="yrs"
              footnote={`31 pre-1901 recon. + ${onsetOfficialStats.n} official IMD`}
              tone="teal"
            />
            <KpiCard
              label="IMD Onset ±4d Accuracy"
              value={
                imdOnsetOpBench
                  ? `${imdOnsetOpBench.within_4d_pct.toFixed(1)}%`
                  : `${((onsetOfficialStats.within4 / Math.max(1, onsetOfficialStats.fcN)) * 100).toFixed(1)}%`
              }
              footnote={`${onsetOfficialStats.within4} / ${onsetOfficialStats.fcN} seasons (2005–2026) · MAE ${imdOnsetOpBench ? imdOnsetOpBench.mae_days.toFixed(2) : '2.86'} d`}
              tone="blue"
            />
            <KpiCard
              label="IMD MME Era MAE (Stage 2)"
              value={imdMmeBench ? `${imdMmeBench.mae_pct_lpa.toFixed(2)}%` : '2.90%'}
              unit="LPA"
              footnote={
                imdMmeBench
                  ? `2021–2026 · r = +${imdMmeBench.pearson_r.toFixed(3)} · St1 MAE ${imdMmeStage1Bench ? imdMmeStage1Bench.mae_pct_lpa.toFixed(2) : '4.00'}%`
                  : '2021–2026 Hybrid Dynamical'
              }
              tone="teal"
            />
            <KpiCard
              label="Residual Correction (Astro)"
              value={`${residSigCount} / ${imdResidualCorrection.length || 18}`}
              footnote={
                residRainBounds
                  ? `Significant · Rain OOS ${residRainBounds.base.toFixed(2)}→${residRainBounds.minH.toFixed(2)}–${residRainBounds.maxH.toFixed(2)}%`
                  : 'Significant · Overfits IMD residuals'
              }
              tone="red"
            />
          </div>

          {/* 4 Historical IMD Forecasting Eras Evolution Table */}
          <section>
            <SectionHeading
              title="Evolution of Official IMD Monsoon Forecasting Accuracy (1901–2026)"
              subtitle="Five historical forecasting regimes from Sir John Eliot & Gilbert Walker to the 2021–2026 Hybrid Dynamical Multi-Model Ensemble (MME)"
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">Era</th>
                      <th className="py-2.5 px-3 font-medium">Operational System &amp; Scope</th>
                      <th className="py-2.5 px-3 font-medium">Official &amp; Computed Verification Metrics</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    <tr className="hover:bg-[var(--bg-surface-hover)]">
                      <td className="py-2 px-3 font-mono font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                        1901–1923
                      </td>
                      <td className="py-2 px-3 text-[var(--ink-body)]">
                        Qualitative / Narrative Outlooks (Sir John Eliot &amp; early Gilbert Walker regressions)
                      </td>
                      <td className="py-2 px-3 text-[var(--ink-secondary)]">
                        Descriptive regional outlooks; formal quantitative % LPA skill scores not tabulated.
                      </td>
                    </tr>
                    <tr className="hover:bg-[var(--bg-surface-hover)]">
                      <td className="py-2 px-3 font-mono font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                        1924–1987
                      </td>
                      <td className="py-2 px-3 text-[var(--ink-body)]">
                        Regional Multiple Regression (Walker &amp; Thapliyal models for NW &amp; Peninsular India; All-India suspended)
                      </td>
                      <td className="py-2 px-3 text-[var(--ink-secondary)]">
                        64% categorical success rate over 64 years (verified by IMD / Rajeevan, 2001).
                      </td>
                    </tr>
                    <tr className="hover:bg-[var(--bg-surface-hover)]">
                      <td className="py-2 px-3 font-mono font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                        1988–2002
                      </td>
                      <td className="py-2 px-3 text-[var(--ink-body)]">
                        16-Parameter Power Regression &amp; Parametric Models (Gowariker et al.; resumed All-India % LPA)
                      </td>
                      <td className="py-2 px-3 font-mono text-[var(--ink-body)]">
                        {imdEra1988Bench
                          ? `n = ${imdEra1988Bench.n_years} · MAE ${imdEra1988Bench.mae_pct_lpa.toFixed(2)}% LPA · RMSE ${imdEra1988Bench.rmse_pct_lpa.toFixed(2)}% · r = +${imdEra1988Bench.pearson_r.toFixed(3)} · Major misses: 1994 (−18%), 2002 (+20%).`
                          : 'n = 15 · MAE 7.20% LPA · RMSE 9.05% · r = +0.286'}
                      </td>
                    </tr>
                    <tr className="hover:bg-[var(--bg-surface-hover)]">
                      <td className="py-2 px-3 font-mono font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                        2003–2020
                      </td>
                      <td className="py-2 px-3 text-[var(--ink-body)]">
                        8/10-Parameter Models (2003) &amp; Statistical Ensemble Forecasting System / SEFS (2007)
                      </td>
                      <td className="py-2 px-3 font-mono text-[var(--ink-body)]">
                        {imdEra2003Bench
                          ? `n = ${imdEra2003Bench.n_years} · MAE ${imdEra2003Bench.mae_pct_lpa.toFixed(2)}% LPA · RMSE ${imdEra2003Bench.rmse_pct_lpa.toFixed(2)}% · r = +${imdEra2003Bench.pearson_r.toFixed(3)} · Major misses: 2009 (+15%), 2019 (−14%).`
                          : 'n = 18 · MAE 6.61% LPA · RMSE 8.01% · r = +0.345'}
                      </td>
                    </tr>
                    <tr className="bg-[#DBEAFE]/40 hover:bg-[#DBEAFE]/60">
                      <td className="py-2 px-3 font-mono font-semibold text-[var(--accent-teal)] whitespace-nowrap">
                        2021–2026
                      </td>
                      <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                        Multi-Model Ensemble (MME · Hybrid Dynamical Coupled GCMs + Statistical System)
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-[var(--accent-teal)]">
                        {imdMmeBench
                          ? `n = ${imdMmeBench.n_years} · Stage 2 MAE ${imdMmeBench.mae_pct_lpa.toFixed(2)}% (RMSE ${imdMmeBench.rmse_pct_lpa.toFixed(2)}%, MSESS +${imdMmeBench.msess_vs_lpa100.toFixed(3)}, r = +${imdMmeBench.pearson_r.toFixed(3)}, ${(imdMmeBench.within_4pct_rate * 100).toFixed(1)}% ±4%) · Stage 1 Apr MAE ${imdMmeStage1Bench ? imdMmeStage1Bench.mae_pct_lpa.toFixed(2) : '4.00'}%.`
                          : 'n = 6 · Stage 2 MAE 2.90% LPA · r = +0.973'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Dual Charts: IMD LRF Forecast vs Actual + Kerala Onset 1870–2026 */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <section>
              <SectionHeading
                title="Official IMD All-India JJAS Forecast vs. Actual (1988–2026)"
                subtitle="Stage 1 (April) & Stage 2 (May/June) forecasts vs. actual % LPA highlighting the 2021–2026 MME precision jump"
              />
              <ImdLrfComparisonChart rows={imdLrfAnnual} />
            </section>
            <section>
              <SectionHeading
                title="Kerala Monsoon Onset Date Timeline (1870–2026)"
                subtitle="Days relative to 1 June (negative = May early onset) with 2005–2026 IMD operational forecasts"
              />
              <ImdKeralaOnsetChart rows={imdKeralaOnset} />
            </section>
          </div>

          {/* 2025–2026 Official IMD Regional & Monthly Monsoon Targets */}
          {imdRegionalTargets.length > 0 && (
            <section>
              <SectionHeading
                title="Official IMD Regional & Monthly Monsoon Verification (2025–2026 · Jun–Sep & JJAS % LPA)"
                subtitle="All-India and 4 homogeneous regions contrasting the wet 2025 season (108.0% LPA) against the El Niño-driven 2026 deficient season (87.0% LPA, June 65.0%)"
                action={
                  <button
                    type="button"
                    onClick={handleDownloadRegionalTargetsCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>2025–2026 Targets CSV</span>
                  </button>
                }
              />
              <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                        <th className="py-2.5 px-3 font-medium">Year</th>
                        <th className="py-2.5 px-3 font-medium">Homogeneous Region</th>
                        <th className="py-2.5 px-3 font-medium text-right">Jun % LPA</th>
                        <th className="py-2.5 px-3 font-medium text-right">Jul % LPA</th>
                        <th className="py-2.5 px-3 font-medium text-right">Aug % LPA</th>
                        <th className="py-2.5 px-3 font-medium text-right">Sep % LPA</th>
                        <th className="py-2.5 px-3 font-medium text-right">JJAS % LPA</th>
                        <th className="py-2.5 px-3 font-medium">IMD Category</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {imdRegionalTargets.map((row) => (
                        <tr
                          key={`${row.year}-${row.region}`}
                          className={
                            row.region === 'All_India'
                              ? 'bg-[var(--bg-surface-alt)]/50 hover:bg-[var(--bg-surface-hover)] font-semibold'
                              : 'hover:bg-[var(--bg-surface-hover)]'
                          }
                        >
                          <td className="py-2 px-3 text-[var(--ink-primary)]">{row.year}</td>
                          <td className="py-2 px-3 font-sans text-[12px] text-[var(--ink-primary)]">
                            {row.region.replace(/_/g, ' ').replace('East Northeast', 'East & Northeast')}
                          </td>
                          <td
                            className={`py-2 px-3 text-right ${
                              row.jun_pct_lpa < 80
                                ? 'text-[var(--accent-red)] font-semibold'
                                : row.jun_pct_lpa > 110
                                  ? 'text-[var(--accent-teal)]'
                                  : 'text-[var(--ink-body)]'
                            }`}
                          >
                            {row.jun_pct_lpa.toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                            {row.jul_pct_lpa.toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                            {row.aug_pct_lpa.toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--ink-body)]">
                            {row.sep_pct_lpa.toFixed(1)}%
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-semibold ${
                              row.jjas_pct_lpa < 90
                                ? 'text-[var(--accent-red)]'
                                : row.jjas_pct_lpa > 110
                                  ? 'text-[var(--accent-teal)]'
                                  : 'text-[var(--ink-primary)]'
                            }`}
                          >
                            {row.jjas_pct_lpa.toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 font-sans text-[11.5px] text-[var(--ink-secondary)]">
                            {row.category.replace(/_/g, ' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* Official IMD Quantitative LRF Table (1988–2026) */}
          <section>
            <SectionHeading
              title={`Official IMD All-India JJAS Forecast vs. Actual Table (1988–2026 · n = ${imdLrfAnnual.length})`}
              subtitle="Stage 1 (April) & Stage 2 (May/June) quantitative forecasts (% LPA); signed error = Forecast − Actual"
              action={
                <button
                  type="button"
                  onClick={handleDownloadImdLrfCsv}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>IMD LRF CSV</span>
                </button>
              }
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">Year</th>
                      <th className="py-2.5 px-3 font-medium">IMD Era</th>
                      <th className="py-2.5 px-3 font-medium text-right">Stage 1 (Apr)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Stage 2 (May/Jun)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Actual</th>
                      <th className="py-2.5 px-3 font-medium text-right">St1 Err</th>
                      <th className="py-2.5 px-3 font-medium text-right">St2 Err</th>
                      <th className="py-2.5 px-3 font-medium">IMD ±4% Cat (F → A)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {[...imdLrfAnnual].reverse().map((row) => (
                      <tr
                        key={row.year}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-1.5 px-3 font-semibold text-[var(--ink-primary)]">
                          {row.year}
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[11.5px] text-[var(--ink-secondary)] whitespace-nowrap">
                          {row.era}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-secondary)] whitespace-nowrap">
                          {row.stage1_apr_forecast_pct_lpa.toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-body)] whitespace-nowrap">
                          {row.forecast_pct_lpa.toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-3 text-right font-semibold text-[var(--ink-primary)]">
                          {row.actual_pct_lpa.toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-muted)]">
                          {row.stage1_error_pct_lpa >= 0 ? '+' : ''}
                          {row.stage1_error_pct_lpa.toFixed(1)}%
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right font-semibold ${
                            row.abs_error_pct_lpa <= 4
                              ? 'text-[var(--accent-teal)]'
                              : row.abs_error_pct_lpa >= 12
                                ? 'text-[var(--accent-red)]'
                                : 'text-[var(--accent-amber)]'
                          }`}
                        >
                          {row.error_pct_lpa >= 0 ? '+' : ''}
                          {row.error_pct_lpa.toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
                          {row.forecast_class_imd4} → {row.actual_class_imd4}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Searchable 1870–2026 Kerala Monsoon Onset Archive */}
          <section>
            <SectionHeading
              title={`Kerala Monsoon Onset Date Archive (1870–2026 · ${filteredImdOnset.length} / ${imdKeralaOnset.length} yrs)`}
              subtitle="Pre-1901 Ananthakrishnan & Soman (1989) + 1901–2026 Official IMD + 2005–2026 IMD operational forecasts & ±4d verification"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--ink-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={onsetSearch}
                      onChange={(e) => setOnsetSearch(e.target.value)}
                      placeholder="Filter year, date, Early/Late…"
                      className="w-56 rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent-teal)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadImdOnsetCsv}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
                    <span>Kerala Onset CSV</span>
                  </button>
                </div>
              }
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] uppercase text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3 font-medium">Year</th>
                      <th className="py-2.5 px-3 font-medium">Actual Onset</th>
                      <th className="py-2.5 px-3 font-medium text-right">vs 1 Jun</th>
                      <th className="py-2.5 px-3 font-medium">Category</th>
                      <th className="py-2.5 px-3 font-medium">IMD Forecast</th>
                      <th className="py-2.5 px-3 font-medium text-right">Error (d)</th>
                      <th className="py-2.5 px-3 font-medium">±4d</th>
                      <th className="py-2.5 px-3 font-medium">Provenance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredImdOnset.map((row) => (
                      <tr
                        key={row.year}
                        className="hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="py-1.5 px-3 font-semibold text-[var(--ink-primary)]">
                          {row.year}
                        </td>
                        <td className="py-1.5 px-3 font-sans font-medium text-[var(--ink-primary)] whitespace-nowrap">
                          {row.actual_date}
                          {row.south_kerala_date !== '—' && (
                            <span className="text-[10.5px] text-[var(--ink-muted)] ml-1">
                              (S: {row.south_kerala_date})
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-body)]">
                          {row.days_from_june1 >= 0 ? `+${row.days_from_june1}` : row.days_from_june1} d
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
                          {row.onset_category}
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[11.5px] text-[var(--ink-body)] whitespace-nowrap">
                          {row.imd_forecast_date}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[var(--ink-body)]">
                          {row.imd_error_days !== null
                            ? `${row.imd_error_days >= 0 ? '+' : ''}${row.imd_error_days} d`
                            : '—'}
                        </td>
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          {row.imd_within_4d === 'Yes' ? (
                            <span className="inline-block rounded border px-1.5 py-0.5 text-[10.5px] bg-[#DBEAFE] text-[#005A96] border-[#93C5FD]">
                              Hit (±4d)
                            </span>
                          ) : row.imd_within_4d === 'No' ? (
                            <span className="inline-block rounded border px-1.5 py-0.5 text-[10.5px] bg-[var(--bg-error)] text-[var(--ink-error)] border-[var(--border-error)]">
                              Miss
                            </span>
                          ) : (
                            <span className="text-[var(--ink-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 font-sans text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                          {row.provenance}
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
