import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import type {
  AstroFeatureRecord,
  HoldoutPrediction,
  ImdLrfAnnualRow,
  ImdLrfBenchmarkRow,
  ImdOnsetVerificationRow,
  ImdResidualCorrectionRow,
  RegionModelScore,
} from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import type { Language } from '../data/translations';
import { KpiCard, NoticeBox, SectionHeading } from './UiPrimitives';

interface ClassicalRuleSpec {
  id: string;
  label: string;
  source: string;
  claimedEffect: string;
  /** Returns +1 (Wet signal), -1 (Dry signal), or 0 (Neutral/inactive) */
  signal: (a: AstroFeatureRecord) => -1 | 0 | 1;
}

const CLASSICAL_RULE_SPECS: readonly ClassicalRuleSpec[] = [
  {
    id: 'CAITRA-BENEFIC',
    label: 'Caitra Śukla Pratipadā Benefic Lord',
    source: 'KP 14–16 · BS 19',
    claimedEffect: '+1 Wet (benefic lord) / −1 Dry (malefic)',
    signal: (a) =>
      a.caitra_benefic_score > 0 ? 1 : a.caitra_benefic_score < 0 ? -1 : 0,
  },
  {
    id: 'MESA-WEEKDAY',
    label: 'Meṣa Saṅkrānti Weekday Ruler',
    source: 'KP 19–22 · BS 21',
    claimedEffect: '+1 Wet (benefic weekday) / −1 Dry (malefic)',
    signal: (a) =>
      a.mesa_weekday_benefic > 0 ? 1 : a.mesa_weekday_benefic < 0 ? -1 : 0,
  },
  {
    id: 'MESA-TIME',
    label: 'Meṣa Saṅkrānti Time-of-Day',
    source: 'KP 22–24 · MM',
    claimedEffect: '+1 Wet (favorable muhūrta) / −1 Dry',
    signal: (a) =>
      a.mesa_time_score > 0 ? 1 : a.mesa_time_score < 0 ? -1 : 0,
  },
  {
    id: 'SAPTANADI',
    label: 'Saptanāḍī Water Balance (31 May)',
    source: 'NJ · BS 27',
    claimedEffect: '+1 Watery nāḍīs dominate / −1 Fiery/Windy',
    signal: (a) =>
      a.saptanadi_water_balance > 0.05
        ? 1
        : a.saptanadi_water_balance < -0.05
          ? -1
          : 0,
  },
  {
    id: 'SAMUDRA-CAKRA',
    label: 'Samudra Cakra Lunar-Solar Score',
    source: 'MM · NJ',
    claimedEffect: '+1 Wet / −1 Dry',
    signal: (a) =>
      a.samudra_cakra_score > 0 ? 1 : a.samudra_cakra_score < 0 ? -1 : 0,
  },
  {
    id: 'MAKARA-WEEKDAY',
    label: 'Makara Saṅkrānti Weekday Ruler',
    source: 'BS 21 · KP',
    claimedEffect: '+1 Wet (benefic) / −1 Dry (malefic)',
    signal: (a) =>
      a.makara_weekday_benefic > 0 ? 1 : a.makara_weekday_benefic < 0 ? -1 : 0,
  },
  {
    id: 'MARS-AHEAD-SUN',
    label: 'Mars Ahead of Sun (Pre-Monsoon)',
    source: 'KP 75–78',
    claimedEffect: '−1 Dry flag when Mars leads Sun',
    signal: (a) => (a.mars_ahead_of_sun > 0 ? -1 : 0),
  },
  {
    id: 'SATURN-MARS-DRY',
    label: 'Saturn / Mars in Dry Nakṣatras',
    source: 'BS 21 · KP',
    claimedEffect: '−1 Dry flag when malefic occupies dry nakṣatra',
    signal: (a) => (a.saturn_mars_dry_naks > 0 ? -1 : 0),
  },
  {
    id: 'PHALGUNA-ROHINI',
    label: 'Phālguna Rohiṇī Yoga',
    source: 'BS 24 · KP',
    claimedEffect: '+1 Wet when Rohiṇī yoga activates',
    signal: (a) => (a.phalguna_rohini_yoga > 0 ? 1 : 0),
  },
  {
    id: 'GS-KARTTIKA',
    label: 'Gārgī Saṃhitā Kārttika Pūrṇimā',
    source: 'Gārgī Saṃhitā',
    claimedEffect: '+1 Wet / −1 Dry',
    signal: (a) =>
      a.gs_karttika_purnima_score > 0
        ? 1
        : a.gs_karttika_purnima_score < 0
          ? -1
          : 0,
  },
];

function pearsonCorr(xs: number[], ys: number[]): number | null {
  if (xs.length < 3 || xs.length !== ys.length) return null;
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const vx = xs[i] - mx;
    const vy = ys[i] - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  const denom = Math.sqrt(dx * dy);
  return denom > 1e-12 ? num / denom : 0;
}

function computeSeriesMetrics(actuals: number[], preds: number[]) {
  const n = actuals.length;
  if (n === 0) {
    return { n: 0, mae: 0, rmse: 0, bias: 0, r: 0, msess: 0, within4Pct: 0 };
  }
  let absSum = 0;
  let sqSum = 0;
  let biasSum = 0;
  let climSqSum = 0;
  let within4 = 0;
  for (let i = 0; i < n; i++) {
    const err = preds[i] - actuals[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    biasSum += err;
    climSqSum += (actuals[i] - 100) * (actuals[i] - 100);
    if (Math.abs(err) <= 4) within4 += 1;
  }
  const mse = sqSum / n;
  const climMse = climSqSum / n;
  return {
    n,
    mae: absSum / n,
    rmse: Math.sqrt(mse),
    bias: biasSum / n,
    r: pearsonCorr(actuals, preds) ?? 0,
    msess: climMse > 1e-12 ? 1 - mse / climMse : 0,
    within4Pct: (within4 / n) * 100,
  };
}

function fmtSigned(v: number, decimals = 1, suffix = ''): string {
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(decimals)}${suffix}`;
}

export function ResidualAnalysisSection({
  imdLrfAnnual,
  imdLrfBenchmark,
  imdOnsetVerification,
  imdResidualCorrection,
  astroFeatures,
  predictions,
  scores,
  lang,
}: {
  imdLrfAnnual: ImdLrfAnnualRow[];
  imdLrfBenchmark: ImdLrfBenchmarkRow[];
  imdOnsetVerification: ImdOnsetVerificationRow[];
  imdResidualCorrection: ImdResidualCorrectionRow[];
  astroFeatures: AstroFeatureRecord[];
  predictions: HoldoutPrediction[];
  scores: RegionModelScore[];
  lang: Language;
}) {
  const [eraFilter, setEraFilter] = useState<string>('ALL');
  const [tableFilter, setTableFilter] = useState<
    'all' | 'outside4' | 'major10' | 'tk_overlap'
  >('all');
  const [selectedYear, setSelectedYear] = useState<number>(2002);
  const [selectedRuleId, setSelectedRuleId] = useState<string>('ALL');
  const [residTarget, setResidTarget] = useState<
    'IMD_RAINFALL_RESIDUAL' | 'IMD_ONSET_RESIDUAL'
  >('IMD_RAINFALL_RESIDUAL');
  const [showOverlaySeries, setShowOverlaySeries] = useState<{
    imd: boolean;
    astro: boolean;
    hybrid: boolean;
    ridge: boolean;
  }>({
    imd: true,
    astro: true,
    hybrid: true,
    ridge: false,
  });

  const astroByYear = useMemo(() => {
    const map = new Map<number, AstroFeatureRecord>();
    for (const row of astroFeatures) {
      map.set(row.year, row);
    }
    return map;
  }, [astroFeatures]);

  const allIndiaPredsByYearModel = useMemo(() => {
    const map = new Map<string, HoldoutPrediction>();
    for (const p of predictions) {
      if (p.region === 'All India') {
        map.set(`${p.year}|${p.model}`, p);
      }
    }
    return map;
  }, [predictions]);

  /** Enriched 1988–2026 annual IMD rows with residual e(t) = Actual − Forecast & TK rule signals */
  const enrichedRows = useMemo(() => {
    return [...imdLrfAnnual]
      .sort((a, b) => a.year - b.year)
      .map((row) => {
        const residual = Number(
          (row.actual_pct_lpa - row.forecast_pct_lpa).toFixed(2),
        );
        const absResid = Math.abs(residual);
        const astro = astroByYear.get(row.year) ?? null;

        let wetCount = 0;
        let dryCount = 0;
        const ruleSignals: Record<string, -1 | 0 | 1> = {};
        const activeWetLabels: string[] = [];
        const activeDryLabels: string[] = [];

        if (astro) {
          for (const spec of CLASSICAL_RULE_SPECS) {
            const sig = spec.signal(astro);
            ruleSignals[spec.id] = sig;
            if (sig === 1) {
              wetCount += 1;
              activeWetLabels.push(spec.id);
            } else if (sig === -1) {
              dryCount += 1;
              activeDryLabels.push(spec.id);
            }
          }
        }

        const tkNetScore = astro ? wetCount - dryCount : null;
        const tkDirection: 'Wet' | 'Dry' | 'Neutral' | 'N/A' = !astro
          ? 'N/A'
          : tkNetScore !== null && tkNetScore > 0
            ? 'Wet'
            : tkNetScore !== null && tkNetScore < 0
              ? 'Dry'
              : 'Neutral';

        // Does the Traditional consensus direction match the sign of the IMD residual (Actual − Forecast)?
        let alignmentStatus:
          | 'Aligned'
          | 'Opposite'
          | 'Neutral'
          | 'Within ±4%'
          | 'Post-2016' = 'Post-2016';
        if (astro) {
          if (absResid <= 4) {
            alignmentStatus = 'Within ±4%';
          } else if (tkDirection === 'Neutral') {
            alignmentStatus = 'Neutral';
          } else if (
            (residual > 4 && tkDirection === 'Wet') ||
            (residual < -4 && tkDirection === 'Dry')
          ) {
            alignmentStatus = 'Aligned';
          } else {
            alignmentStatus = 'Opposite';
          }
        }

        const astroPredRow = allIndiaPredsByYearModel.get(
          `${row.year}|Astro-Only Ridge`,
        );
        const hybridPredRow = allIndiaPredsByYearModel.get(
          `${row.year}|Ridge + Astro Hybrid`,
        );
        const ridgePredRow = allIndiaPredsByYearModel.get(
          `${row.year}|Ridge ML`,
        );

        const astroPredPct = astroPredRow
          ? Number((100 + astroPredRow.predicted_anomaly_pct).toFixed(1))
          : null;
        const hybridPredPct = hybridPredRow
          ? Number((100 + hybridPredRow.predicted_anomaly_pct).toFixed(1))
          : null;
        const ridgePredPct = ridgePredRow
          ? Number((100 + ridgePredRow.predicted_anomaly_pct).toFixed(1))
          : null;

        return {
          ...row,
          residual,
          absResid,
          astro,
          wetCount,
          dryCount,
          tkNetScore,
          tkDirection,
          ruleSignals,
          activeWetLabels,
          activeDryLabels,
          alignmentStatus,
          astroPredPct,
          hybridPredPct,
          ridgePredPct,
        };
      });
  }, [imdLrfAnnual, astroByYear, allIndiaPredsByYearModel]);

  const distinctEras = useMemo(() => {
    const set = new Set<string>();
    for (const r of enrichedRows) set.add(r.era);
    return Array.from(set);
  }, [enrichedRows]);

  const chartRows = useMemo(() => {
    if (eraFilter === 'ALL') return enrichedRows;
    return enrichedRows.filter((r) => r.era === eraFilter);
  }, [enrichedRows, eraFilter]);

  const filteredTableRows = useMemo(() => {
    return enrichedRows.filter((r) => {
      if (tableFilter === 'outside4' && r.absResid <= 4) return false;
      if (tableFilter === 'major10' && r.absResid < 10) return false;
      if (tableFilter === 'tk_overlap' && !r.astro) return false;
      if (selectedRuleId !== 'ALL') {
        if (!r.astro || r.ruleSignals[selectedRuleId] === 0) return false;
      }
      return true;
    });
  }, [enrichedRows, tableFilter, selectedRuleId]);

  const selectedYearRow = useMemo(
    () =>
      enrichedRows.find((r) => r.year === selectedYear) ??
      enrichedRows[0] ??
      null,
    [enrichedRows, selectedYear],
  );

  /** Live rule-by-rule cross-reference statistics over 1988–2016 overlap (n = 29) */
  const ruleCrossRefStats = useMemo(() => {
    const overlap = enrichedRows.filter((r) => r.astro !== null);
    const missOverlap = overlap.filter((r) => r.absResid > 4);
    const majorOverlap = overlap.filter((r) => r.absResid >= 10);

    return CLASSICAL_RULE_SPECS.map((spec) => {
      const wetResids: number[] = [];
      const dryResids: number[] = [];
      const sigVec: number[] = [];
      const resVec: number[] = [];

      for (const r of overlap) {
        const s = r.ruleSignals[spec.id] ?? 0;
        sigVec.push(s);
        resVec.push(r.residual);
        if (s === 1) wetResids.push(r.residual);
        if (s === -1) dryResids.push(r.residual);
      }

      const meanWet =
        wetResids.length > 0
          ? wetResids.reduce((a, b) => a + b, 0) / wetResids.length
          : null;
      const meanDry =
        dryResids.length > 0
          ? dryResids.reduce((a, b) => a + b, 0) / dryResids.length
          : null;
      const deltaMean =
        meanWet !== null && meanDry !== null ? meanWet - meanDry : null;

      // Directional hit rate on IMD miss years where the rule actually fired (!= 0)
      let missActive = 0;
      let missHits = 0;
      for (const r of missOverlap) {
        const s = r.ruleSignals[spec.id] ?? 0;
        if (s !== 0) {
          missActive += 1;
          if ((s === 1 && r.residual > 0) || (s === -1 && r.residual < 0)) {
            missHits += 1;
          }
        }
      }

      let majorActive = 0;
      let majorHits = 0;
      for (const r of majorOverlap) {
        const s = r.ruleSignals[spec.id] ?? 0;
        if (s !== 0) {
          majorActive += 1;
          if ((s === 1 && r.residual > 0) || (s === -1 && r.residual < 0)) {
            majorHits += 1;
          }
        }
      }

      const corrR = pearsonCorr(sigVec, resVec);

      return {
        ...spec,
        nOverlap: overlap.length,
        nWet: wetResids.length,
        nDry: dryResids.length,
        meanWet,
        meanDry,
        deltaMean,
        corrR,
        missActive,
        missHits,
        missHitRate: missActive > 0 ? (missHits / missActive) * 100 : null,
        majorActive,
        majorHits,
        majorHitRate: majorActive > 0 ? (majorHits / majorActive) * 100 : null,
      };
    });
  }, [enrichedRows]);

  /** 1996–2016 exact Tradition vs. IMD Forecast overlay data (n = 21) */
  const overlapTraditionVsImd = useMemo(() => {
    return enrichedRows.filter(
      (r) => r.year >= 1996 && r.year <= 2016 && r.astroPredPct !== null,
    );
  }, [enrichedRows]);

  const headToHeadMetrics = useMemo(() => {
    const actuals = overlapTraditionVsImd.map((r) => r.actual_pct_lpa);
    const imdPreds = overlapTraditionVsImd.map((r) => r.forecast_pct_lpa);
    const astroPreds = overlapTraditionVsImd.map(
      (r) => r.astroPredPct as number,
    );
    const hybridPreds = overlapTraditionVsImd.map(
      (r) => r.hybridPredPct as number,
    );
    const ridgePreds = overlapTraditionVsImd.map(
      (r) => r.ridgePredPct as number,
    );
    const climPreds = actuals.map(() => 100);

    return {
      imdOverlap: computeSeriesMetrics(actuals, imdPreds),
      astroOverlap: computeSeriesMetrics(actuals, astroPreds),
      hybridOverlap: computeSeriesMetrics(actuals, hybridPreds),
      ridgeOverlap: computeSeriesMetrics(actuals, ridgePreds),
      climOverlap: computeSeriesMetrics(actuals, climPreds),
    };
  }, [overlapTraditionVsImd]);

  /** Summary KPIs */
  const kpiSummary = useMemo(() => {
    const nAll = enrichedRows.length;
    const meanAbsAll =
      nAll > 0
        ? enrichedRows.reduce((a, b) => a + b.absResid, 0) / nAll
        : 0;
    const mmeRows = enrichedRows.filter((r) => r.year >= 2021);
    const meanAbsMme =
      mmeRows.length > 0
        ? mmeRows.reduce((a, b) => a + b.absResid, 0) / mmeRows.length
        : 0;
    const majorMisses = enrichedRows.filter((r) => r.absResid >= 10);
    const worstDry = [...enrichedRows].sort(
      (a, b) => a.residual - b.residual,
    )[0];
    const worstWet = [...enrichedRows].sort(
      (a, b) => b.residual - a.residual,
    )[0];

    const sigCorrections = imdResidualCorrection.filter(
      (r) => r.bh_fdr_q < 0.05 && r.rss_oos > 0,
    ).length;
    const rainCorrRows = imdResidualCorrection.filter(
      (r) => r.target_id === 'IMD_RAINFALL_RESIDUAL',
    );
    const rawRainRmse = rainCorrRows[0]?.imd_raw_rmse_oos ?? null;
    const bestHybridRainRmse =
      rainCorrRows.length > 0
        ? Math.min(...rainCorrRows.map((r) => r.hybrid_rmse_oos))
        : null;

    const overlapMissRows = enrichedRows.filter(
      (r) => r.astro !== null && r.absResid > 4 && r.tkDirection !== 'Neutral',
    );
    const overlapAligned = overlapMissRows.filter(
      (r) => r.alignmentStatus === 'Aligned',
    ).length;

    const mmeBench = imdLrfBenchmark.find(
      (b) => b.subset_id === 'MME_2021_2026' && b.class_scheme === '±4% IMD',
    );

    return {
      nAll,
      meanAbsAll,
      meanAbsMme,
      majorMissCount: majorMisses.length,
      worstDry,
      worstWet,
      sigCorrections,
      totalCorrections: imdResidualCorrection.length,
      rawRainRmse,
      bestHybridRainRmse,
      overlapAligned,
      overlapMissTotal: overlapMissRows.length,
      mmeBench,
    };
  }, [enrichedRows, imdResidualCorrection, imdLrfBenchmark]);

  const filteredResidCorr = useMemo(
    () => imdResidualCorrection.filter((r) => r.target_id === residTarget),
    [imdResidualCorrection, residTarget],
  );

  const imdBenchmarkRows = useMemo(
    () => imdLrfBenchmark.filter((b) => b.class_scheme === '±10% Drought/Normal/Excess'),
    [imdLrfBenchmark],
  );

  const allIndiaHoldoutAstro = useMemo(
    () =>
      scores.find(
        (s) => s.region === 'All India' && s.model === 'Astro-Only Ridge',
      ),
    [scores],
  );

  const onsetImdRow = useMemo(
    () => imdOnsetVerification.find((r) => r.rule_id === 'IMD-OP-ONSET'),
    [imdOnsetVerification],
  );
  const onsetClimRow = useMemo(
    () => imdOnsetVerification.find((r) => r.rule_id === 'CLIM-JUNE1'),
    [imdOnsetVerification],
  );
  const onsetClassicalRows = useMemo(
    () =>
      imdOnsetVerification.filter(
        (r) => r.rule_id !== 'IMD-OP-ONSET' && r.rule_id !== 'CLIM-JUNE1',
      ),
    [imdOnsetVerification],
  );

  const handleDownloadCrossRefCsv = () => {
    const headers = [
      'year',
      'era',
      'imd_forecast_pct_lpa',
      'actual_pct_lpa',
      'residual_actual_minus_forecast_pct_lpa',
      'abs_residual_pct_lpa',
      'astro_only_ridge_pct_lpa',
      'ridge_astro_hybrid_pct_lpa',
      'tk_wet_rules_count',
      'tk_dry_rules_count',
      'tk_net_consensus',
      'tk_direction',
      'alignment_vs_imd_residual',
      'active_wet_rules',
      'active_dry_rules',
    ];
    const rows = enrichedRows.map((r) => ({
      year: r.year,
      era: r.era,
      imd_forecast_pct_lpa: r.forecast_pct_lpa,
      actual_pct_lpa: r.actual_pct_lpa,
      residual_actual_minus_forecast_pct_lpa: r.residual,
      abs_residual_pct_lpa: r.absResid,
      astro_only_ridge_pct_lpa: r.astroPredPct ?? '',
      ridge_astro_hybrid_pct_lpa: r.hybridPredPct ?? '',
      tk_wet_rules_count: r.astro ? r.wetCount : '',
      tk_dry_rules_count: r.astro ? r.dryCount : '',
      tk_net_consensus: r.tkNetScore ?? '',
      tk_direction: r.tkDirection,
      alignment_vs_imd_residual: r.alignmentStatus,
      active_wet_rules: r.activeWetLabels.join('; '),
      active_dry_rules: r.activeDryLabels.join('; '),
    }));
    downloadTextFile(
      toCsvString(headers, rows),
      'imd_1988_2026_residual_traditional_knowledge_crossref.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const spotlightYears = [1994, 2002, 2004, 2009, 2014, 2019, 2026];

  return (
    <div className="space-y-8">
      {/* Top 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="IMD Mean |Residual| (1988–2026)"
          value={kpiSummary.meanAbsAll.toFixed(2)}
          unit="% LPA"
          footnote={`n = ${kpiSummary.nAll} yrs · MME (2021–26): ${kpiSummary.meanAbsMme.toFixed(2)}%`}
          tone="teal"
        />
        <KpiCard
          label="Major IMD Misses (|e| ≥ 10%)"
          value={String(kpiSummary.majorMissCount)}
          unit="years"
          footnote={
            kpiSummary.worstDry && kpiSummary.worstWet
              ? `${kpiSummary.worstDry.year}: ${fmtSigned(kpiSummary.worstDry.residual, 0, '%')} · ${kpiSummary.worstWet.year}: ${fmtSigned(kpiSummary.worstWet.residual, 0, '%')}`
              : '—'
          }
          tone="red"
        />
        <KpiCard
          label="Causal Residual Correction (IMD + TK)"
          value={`${kpiSummary.sigCorrections} / ${kpiSummary.totalCorrections}`}
          unit="BH-FDR sig."
          footnote={
            kpiSummary.rawRainRmse !== null &&
            kpiSummary.bestHybridRainRmse !== null
              ? `Rain OOS RMSE: ${kpiSummary.rawRainRmse.toFixed(2)}% → ${kpiSummary.bestHybridRainRmse.toFixed(2)}%`
              : '0 / 18 survive FDR'
          }
          tone="amber"
        />
        <KpiCard
          label="TK Consensus on IMD Misses"
          value={
            kpiSummary.overlapMissTotal > 0
              ? `${kpiSummary.overlapAligned}/${kpiSummary.overlapMissTotal}`
              : '—'
          }
          unit={
            kpiSummary.overlapMissTotal > 0
              ? `(${((kpiSummary.overlapAligned / kpiSummary.overlapMissTotal) * 100).toFixed(0)}%)`
              : ''
          }
          footnote="1988–2016 misses (|e| > 4%) · Chance = 50%"
          tone="blue"
        />
      </div>

      {/* Section 1: Historical IMD All-India Forecast Residuals (1988–2026) */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-3">
          <SectionHeading
            title={
              lang === 'hi'
                ? '1. ऐतिहासिक आईएमडी अखिल भारतीय पूर्वानुमान अवशेष (1988–2026)'
                : lang === 'sa'
                  ? '1. ऐतिहासिक-IMD अखिलभारतीय-पूर्वानुमान-अवशेषाः (1988–2026)'
                  : '1. Historical IMD All-India Forecast Residuals (1988–2026)'
            }
            subtitle="Annual Residual e(t) = Actual − IMD Forecast (% LPA) · Positive = Actual Wetter Than IMD · Negative = Actual Drier (Drought Miss)"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEraFilter('ALL')}
              className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                eraFilter === 'ALL'
                  ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
              }`}
            >
              All 1988–2026 ({enrichedRows.length})
            </button>
            {distinctEras.map((era) => (
              <button
                key={era}
                type="button"
                onClick={() => setEraFilter(era)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                  eraFilter === era
                    ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {era}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Residual Bar Chart */}
          <div className="xl:col-span-8 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px] font-mono text-[var(--ink-muted)]">
              <span>Click any bar to inspect Traditional Knowledge rules for that year</span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#0072BC]" />
                  Within ±4%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" />
                  4–10% gap
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" />
                  Major ≥10%
                </span>
              </div>
            </div>

            <div className="h-[310px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartRows}
                  margin={{ top: 12, right: 12, left: -6, bottom: 4 }}
                  onClick={(state) => {
                    const yr = Number(state?.activeLabel);
                    if (Number.isFinite(yr) && yr >= 1988) {
                      setSelectedYear(yr);
                    }
                  }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--border-subtle)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="year"
                    tick={{ fontSize: 10.5, fill: 'var(--ink-muted)' }}
                    interval={eraFilter === 'ALL' ? 2 : 0}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--ink-muted)' }}
                    domain={[-24, 22]}
                    tickFormatter={(v: number) => `${v > 0 ? '+' : ''}${v}%`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                    formatter={(value, name) => {
                      const num = Number(value ?? 0);
                      return [
                        `${num > 0 ? '+' : ''}${num.toFixed(1)}% LPA`,
                        name === 'residual'
                          ? 'Residual (Actual − IMD)'
                          : String(name ?? ''),
                      ];
                    }}
                    labelFormatter={(label) => {
                      const row = enrichedRows.find(
                        (r) => r.year === Number(label),
                      );
                      if (!row) return `Year ${label}`;
                      return `${row.year} · ${row.era} (IMD ${row.forecast_pct_lpa}% vs Actual ${row.actual_pct_lpa}%)`;
                    }}
                  />
                  <ReferenceLine y={0} stroke="var(--ink-secondary)" strokeWidth={1.2} />
                  <ReferenceLine
                    y={4}
                    stroke="#0072BC"
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                  <ReferenceLine
                    y={-4}
                    stroke="#0072BC"
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                  <Bar dataKey="residual" radius={[3, 3, 0, 0]} cursor="pointer">
                    {chartRows.map((entry) => {
                      const fill =
                        entry.absResid >= 10
                          ? '#DC2626'
                          : entry.absResid > 4
                            ? '#D97706'
                            : '#0072BC';
                      const isSel = entry.year === selectedYear;
                      return (
                        <Cell
                          key={entry.year}
                          fill={fill}
                          fillOpacity={isSel ? 1 : 0.82}
                          stroke={isSel ? '#0C2340' : 'none'}
                          strokeWidth={isSel ? 2 : 0}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Major Miss Quick-Jump Strip */}
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)] mr-1">
                Spotlight Years:
              </span>
              {spotlightYears.map((yr) => {
                const row = enrichedRows.find((r) => r.year === yr);
                if (!row) return null;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setSelectedYear(yr)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                      selectedYear === yr
                        ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                        : 'bg-[var(--bg-inset)] text-[var(--ink-secondary)] border-[var(--border-card)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {yr} ({fmtSigned(row.residual, 0, '%')})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Year Residual & Traditional Knowledge Inspector */}
          <div className="xl:col-span-4 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 flex flex-col justify-between">
            {selectedYearRow ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Year Residual Inspector
                    </div>
                    <h4 className="text-lg font-semibold text-[var(--ink-primary)] font-mono">
                      {selectedYearRow.year}{' '}
                      <span className="text-xs font-normal text-[var(--ink-muted)]">
                        · {selectedYearRow.era}
                      </span>
                    </h4>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                      selectedYearRow.absResid >= 10
                        ? 'bg-red-50 text-[#B91C1C] border-red-200'
                        : selectedYearRow.absResid > 4
                          ? 'bg-amber-50 text-[#B45309] border-amber-200'
                          : 'bg-sky-50 text-[#0072BC] border-sky-200'
                    }`}
                  >
                    {selectedYearRow.absResid <= 4
                      ? 'Within ±4%'
                      : selectedYearRow.residual < 0
                        ? 'Drier Than IMD'
                        : 'Wetter Than IMD'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-[var(--bg-inset)] rounded p-2 border border-[var(--border-subtle)]">
                    <div className="text-[10px] font-mono text-[var(--ink-muted)] uppercase">
                      IMD Forecast
                    </div>
                    <div className="text-base font-mono font-semibold text-[var(--ink-primary)]">
                      {selectedYearRow.forecast_pct_lpa.toFixed(0)}%
                    </div>
                  </div>
                  <div className="bg-[var(--bg-inset)] rounded p-2 border border-[var(--border-subtle)]">
                    <div className="text-[10px] font-mono text-[var(--ink-muted)] uppercase">
                      Actual JJAS
                    </div>
                    <div className="text-base font-mono font-semibold text-[#0072BC]">
                      {selectedYearRow.actual_pct_lpa.toFixed(0)}%
                    </div>
                  </div>
                  <div className="bg-[var(--bg-inset)] rounded p-2 border border-[var(--border-subtle)]">
                    <div className="text-[10px] font-mono text-[var(--ink-muted)] uppercase">
                      Residual e(t)
                    </div>
                    <div
                      className={`text-base font-mono font-semibold ${
                        selectedYearRow.absResid >= 10
                          ? 'text-[#DC2626]'
                          : selectedYearRow.absResid > 4
                            ? 'text-[#D97706]'
                            : 'text-[#0072BC]'
                      }`}
                    >
                      {fmtSigned(selectedYearRow.residual, 1, '%')}
                    </div>
                  </div>
                </div>

                {selectedYearRow.astroPredPct !== null && (
                  <div className="bg-[var(--bg-inset)] rounded p-2.5 border border-[var(--border-subtle)] text-xs font-mono space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">
                        Traditional Astro-Only Ridge:
                      </span>
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {selectedYearRow.astroPredPct.toFixed(1)}% LPA
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">
                        Ridge + Astro Hybrid:
                      </span>
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {selectedYearRow.hybridPredPct?.toFixed(1)}% LPA
                      </span>
                    </div>
                  </div>
                )}

                {selectedYearRow.astro ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-[var(--ink-muted)]">
                        10-Rule Classical Consensus:
                      </span>
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {selectedYearRow.wetCount} Wet / {selectedYearRow.dryCount}{' '}
                        Dry (Net {fmtSigned(selectedYearRow.tkNetScore ?? 0, 0)})
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[var(--ink-secondary)] bg-[var(--bg-inset)] rounded p-2.5 border border-[var(--border-subtle)] space-y-1">
                      <div>
                        <span className="text-[var(--ink-muted)]">
                          Meṣa Saṅkrānti:
                        </span>{' '}
                        {selectedYearRow.astro.mesa_date_ist}
                      </div>
                      <div>
                        <span className="text-[var(--ink-muted)]">
                          Caitra Pratipadā:
                        </span>{' '}
                        {selectedYearRow.astro.caitra_date_ist} (
                        {fmtSigned(
                          selectedYearRow.astro.caitra_benefic_score,
                          0,
                        )}
                        )
                      </div>
                      <div>
                        <span className="text-[var(--ink-muted)]">
                          Saptanāḍī Balance:
                        </span>{' '}
                        {fmtSigned(
                          selectedYearRow.astro.saptanadi_water_balance,
                          2,
                        )}{' '}
                        · Mars&gt;Sun:{' '}
                        {selectedYearRow.astro.mars_ahead_of_sun
                          ? 'Dry Flag'
                          : 'No'}
                      </div>
                      <div className="pt-1 border-t border-[var(--border-subtle)]">
                        <span className="text-[var(--ink-muted)]">
                          Residual Alignment:
                        </span>{' '}
                        <strong className="text-[var(--ink-primary)]">
                          {selectedYearRow.alignmentStatus}
                        </strong>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-[var(--ink-muted)] bg-[var(--bg-inset)] rounded p-3 border border-[var(--border-subtle)] leading-relaxed">
                    Detailed 10-rule feature snapshot spans 1871–2016. For{' '}
                    <strong>{selectedYearRow.year}</strong> (MME era), full
                    ephemeris rules were causally tested in the 1988–2026
                    Expanding-Origin &amp; LOO residual-correction suite below
                    (0/9 significant).
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Section 2: Cross-Reference IMD Residuals Against Traditional Knowledge Rules */}
      <section className="space-y-5">
        <SectionHeading
          title={
            lang === 'hi'
              ? '2. पारंपरिक ज्ञान नियमों के विरुद्ध आईएमडी अवशेष क्रॉस-रेफ़रेंस'
              : lang === 'sa'
                ? '2. पारम्परिक-ज्ञान-नियमेषु IMD-अवशेष-परीक्षणम्'
                : '2. Traditional Knowledge Rule Cross-Reference vs. IMD Residuals'
          }
          subtitle="Tests whether pre-31-May classical indicators systematically predict the sign or magnitude of IMD forecast errors"
        />

        {/* Panel A: Live Rule-by-Rule Diagnostic over 1988–2016 Overlap */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-inset)]">
            <div>
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                A. Classical Rule Signal vs. IMD Residual Gap (1988–2016 Feature
                Overlap, n = 29 yrs)
              </h4>
              <p className="text-xs text-[var(--ink-muted)]">
                Click any rule row to filter the year-by-year table below. A
                useful residual corrector would show large positive Δe (Wet −
                Dry) and &gt;70% directional hit rate on IMD misses.
              </p>
            </div>
            {selectedRuleId !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedRuleId('ALL')}
                className="px-2.5 py-1 rounded text-xs font-mono bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[#0072BC] hover:bg-sky-50"
              >
                Clear Rule Filter ({selectedRuleId})
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)] bg-[var(--bg-inset)]/60">
                  <th className="text-left py-2.5 px-3">Classical Rule</th>
                  <th className="text-left py-2.5 px-2.5">Source</th>
                  <th className="text-right py-2.5 px-2.5">Wet / Dry Yrs</th>
                  <th className="text-right py-2.5 px-2.5">
                    Mean e(t) if Wet
                  </th>
                  <th className="text-right py-2.5 px-2.5">
                    Mean e(t) if Dry
                  </th>
                  <th className="text-right py-2.5 px-2.5">Δe (Wet−Dry)</th>
                  <th className="text-right py-2.5 px-2.5">Corr r w/ e(t)</th>
                  <th className="text-right py-2.5 px-2.5">
                    Hit Rate (|e|&gt;4%)
                  </th>
                  <th className="text-right py-2.5 px-3">
                    Hit Rate (|e|≥10%)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                {ruleCrossRefStats.map((r) => {
                  const isSelected = selectedRuleId === r.id;
                  return (
                    <tr
                      key={r.id}
                      onClick={() =>
                        setSelectedRuleId((prev) =>
                          prev === r.id ? 'ALL' : r.id,
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-sky-50/90'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-medium text-[var(--ink-primary)]">
                          {r.label}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-muted)]">
                          {r.claimedEffect}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 text-[var(--ink-muted)] whitespace-nowrap">
                        {r.source}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap text-[var(--ink-secondary)]">
                        {r.nWet} / {r.nDry}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {r.meanWet !== null
                          ? fmtSigned(r.meanWet, 1, '%')
                          : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {r.meanDry !== null
                          ? fmtSigned(r.meanDry, 1, '%')
                          : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right whitespace-nowrap font-semibold ${
                          r.deltaMean !== null && r.deltaMean > 0
                            ? 'text-[#0072BC]'
                            : r.deltaMean !== null && r.deltaMean < 0
                              ? 'text-[#B45309]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {r.deltaMean !== null
                          ? fmtSigned(r.deltaMean, 1, '%')
                          : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {r.corrR !== null ? fmtSigned(r.corrR, 3) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {r.missHitRate !== null
                          ? `${r.missHits}/${r.missActive} (${r.missHitRate.toFixed(0)}%)`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {r.majorHitRate !== null
                          ? `${r.majorHits}/${r.majorActive} (${r.majorHitRate.toFixed(0)}%)`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Panel B: Causal Out-of-Sample Residual Correction Benchmark (Full 1988–2026 & 2005–2026) */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-inset)]">
            <div>
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                B. Causal Out-of-Sample Residual Correction Test (Full 1988–2026
                Ephemeris)
              </h4>
              <p className="text-xs text-[var(--ink-muted)]">
                Expanding-origin regression predicts IMD residual e(t) strictly
                from past years (1988..t−1) to build Hybrid = IMD + ê_TK(t).
                Negative RSS_oos means Traditional Knowledge degrades IMD
                accuracy.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setResidTarget('IMD_RAINFALL_RESIDUAL')}
                className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                  residTarget === 'IMD_RAINFALL_RESIDUAL'
                    ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)]'
                }`}
              >
                All-India Rainfall Residual (1988–2026)
              </button>
              <button
                type="button"
                onClick={() => setResidTarget('IMD_ONSET_RESIDUAL')}
                className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                  residTarget === 'IMD_ONSET_RESIDUAL'
                    ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)]'
                }`}
              >
                Kerala Onset Residual (2005–2026)
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)] bg-[var(--bg-inset)]/60">
                  <th className="text-left py-2.5 px-3">
                    Traditional Corrector
                  </th>
                  <th className="text-right py-2.5 px-2.5">Resid r</th>
                  <th className="text-right py-2.5 px-2.5">OOS IMD RMSE</th>
                  <th className="text-right py-2.5 px-2.5">
                    OOS Hybrid RMSE
                  </th>
                  <th className="text-right py-2.5 px-2.5">ΔRMSE</th>
                  <th className="text-right py-2.5 px-2.5">RSS_oos</th>
                  <th className="text-right py-2.5 px-2.5">LOO RSS</th>
                  <th className="text-right py-2.5 px-2.5">BH-FDR q</th>
                  <th className="text-left py-2.5 px-3">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                {filteredResidCorr.map((row) => (
                  <tr
                    key={`${row.target_id}-${row.rule_id}`}
                    className="hover:bg-[var(--bg-surface-hover)]"
                  >
                    <td className="py-2 px-3 font-sans">
                      <span className="font-medium text-[var(--ink-primary)]">
                        {row.rule_label}
                      </span>
                      <span className="ml-1.5 text-[10.5px] font-mono text-[var(--ink-muted)]">
                        ({row.rule_id})
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      {fmtSigned(row.resid_pearson_r, 3)}
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap text-[#0072BC] font-medium">
                      {row.imd_raw_rmse_oos.toFixed(2)} {row.units}
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      {row.hybrid_rmse_oos.toFixed(2)} {row.units}
                    </td>
                    <td
                      className={`py-2 px-2.5 text-right whitespace-nowrap font-semibold ${
                        row.delta_rmse_oos > 0
                          ? 'text-[#DC2626]'
                          : 'text-[#0072BC]'
                      }`}
                    >
                      {fmtSigned(row.delta_rmse_oos, 2)}
                    </td>
                    <td
                      className={`py-2 px-2.5 text-right whitespace-nowrap font-semibold ${
                        row.rss_oos < 0 ? 'text-[#DC2626]' : 'text-[#0072BC]'
                      }`}
                    >
                      {fmtSigned(row.rss_oos, 3)}
                    </td>
                    <td
                      className={`py-2 px-2.5 text-right whitespace-nowrap ${
                        row.loo_rss < 0 ? 'text-[#B45309]' : 'text-[#0072BC]'
                      }`}
                    >
                      {fmtSigned(row.loo_rss, 3)}
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap text-[var(--ink-muted)]">
                      {row.bh_fdr_q.toFixed(4)}
                    </td>
                    <td className="py-2 px-3">
                      <span className="inline-block px-2 py-0.5 rounded text-[10.5px] bg-amber-50 text-[#B45309] border border-amber-200 whitespace-nowrap">
                        {row.verdict}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Panel C: Year-by-Year Cross-Reference Table (1988–2026) */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-inset)]">
            <div>
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                C. Year-by-Year IMD Residual × Traditional Knowledge Outcomes
                (1988–2026)
              </h4>
              <p className="text-xs text-[var(--ink-muted)]">
                Showing {filteredTableRows.length} of {enrichedRows.length}{' '}
                years · Filter major IMD misses to verify individual-year
                alignments vs. chance misses
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `All (${enrichedRows.length})`],
                  ['outside4', 'Outside ±4%'],
                  ['major10', 'Major Misses ≥10%'],
                  ['tk_overlap', '1988–2016 TK Overlap'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTableFilter(id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                    tableFilter === id
                      ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)]'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleDownloadCrossRefCsv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] text-white transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-[var(--bg-inset)]">
                <tr className="border-b border-[var(--border-subtle)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="text-left py-2.5 px-3">Year</th>
                  <th className="text-left py-2.5 px-2">IMD Era</th>
                  <th className="text-right py-2.5 px-2">IMD Fcst</th>
                  <th className="text-right py-2.5 px-2">Actual</th>
                  <th className="text-right py-2.5 px-2">Residual e(t)</th>
                  <th className="text-right py-2.5 px-2">Astro-Only</th>
                  <th className="text-center py-2.5 px-2">TK Consensus</th>
                  <th className="text-left py-2.5 px-2">
                    Active Classical Flags (1988–2016)
                  </th>
                  <th className="text-left py-2.5 px-3">vs. Residual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                {filteredTableRows.map((r) => (
                  <tr
                    key={r.year}
                    onClick={() => setSelectedYear(r.year)}
                    className={`cursor-pointer transition-colors ${
                      selectedYear === r.year
                        ? 'bg-sky-50'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <td className="py-2 px-3 font-semibold text-[var(--ink-primary)]">
                      {r.year}
                    </td>
                    <td className="py-2 px-2 text-[11px] font-sans text-[var(--ink-muted)] whitespace-nowrap">
                      {r.era}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {r.forecast_pct_lpa.toFixed(0)}%
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap font-medium text-[#0072BC]">
                      {r.actual_pct_lpa.toFixed(0)}%
                    </td>
                    <td
                      className={`py-2 px-2 text-right whitespace-nowrap font-semibold ${
                        r.absResid >= 10
                          ? 'text-[#DC2626]'
                          : r.absResid > 4
                            ? 'text-[#D97706]'
                            : 'text-[#0072BC]'
                      }`}
                    >
                      {fmtSigned(r.residual, 1, '%')}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap text-[var(--ink-secondary)]">
                      {r.astroPredPct !== null
                        ? `${r.astroPredPct.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-2 px-2 text-center whitespace-nowrap">
                      {r.astro ? (
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-semibold ${
                            r.tkDirection === 'Wet'
                              ? 'bg-sky-50 text-[#0072BC] border border-sky-200'
                              : r.tkDirection === 'Dry'
                                ? 'bg-amber-50 text-[#B45309] border border-amber-200'
                                : 'bg-[var(--bg-inset)] text-[var(--ink-muted)] border border-[var(--border-card)]'
                          }`}
                        >
                          {r.tkDirection} ({r.wetCount}W/{r.dryCount}D)
                        </span>
                      ) : (
                        <span className="text-[10.5px] text-[var(--ink-muted)]">
                          Ephemeris only
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-[10.5px] font-sans text-[var(--ink-secondary)] max-w-[260px] truncate">
                      {r.astro
                        ? [
                            r.activeWetLabels.length > 0
                              ? `Wet: ${r.activeWetLabels.slice(0, 3).join(', ')}`
                              : '',
                            r.activeDryLabels.length > 0
                              ? `Dry: ${r.activeDryLabels.slice(0, 3).join(', ')}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : 'Tested in Panel B (full 1988–2026 causal suite)'}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10.5px] border ${
                          r.alignmentStatus === 'Aligned'
                            ? 'bg-sky-50 text-[#0072BC] border-sky-200 font-semibold'
                            : r.alignmentStatus === 'Opposite'
                              ? 'bg-red-50 text-[#B91C1C] border-red-200'
                              : 'bg-[var(--bg-inset)] text-[var(--ink-muted)] border-[var(--border-card)]'
                        }`}
                      >
                        {r.alignmentStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 3: Tradition vs. Modern Forecast Head-to-Head */}
      <section className="space-y-5">
        <SectionHeading
          title={
            lang === 'hi'
              ? '3. परंपरा बनाम आधुनिक पूर्वानुमान तुलना (Tradition vs. Forecast)'
              : lang === 'sa'
                ? '3. परम्परा बनाम आधुनिक-पूर्वानुमान-तुलना'
                : '3. Tradition vs. Modern Forecast Comparison'
          }
          subtitle="Head-to-head verification of Traditional Astronomical models against Official IMD Forecasts and Modern Dynamical MME"
        />

        {/* Overlay Chart: 1996–2016 Exact Overlap */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                All-India JJAS Rainfall: Actual vs. IMD Official Forecast vs.
                Traditional Models (1996–2016 Overlap, n = 21)
              </h4>
              <p className="text-xs text-[var(--ink-muted)]">
                Exact 21-year intersection where IMD official operational
                forecasts and our out-of-sample Traditional Astro-Only &amp;
                Hybrid models coexist (% of LPA)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
              {(
                [
                  ['imd', 'IMD Official Forecast', '#0072BC'],
                  ['astro', 'Traditional Astro-Only', '#D97706'],
                  ['hybrid', 'Ridge + Astro Hybrid', '#6366F1'],
                  ['ridge', 'Ridge ML (Rain Only)', '#64748B'],
                ] as const
              ).map(([key, label, color]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    setShowOverlaySeries((prev) => ({
                      ...prev,
                      [key]: !prev[key],
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors ${
                    showOverlaySeries[key]
                      ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-muted)] opacity-60'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={overlapTraditionVsImd}
                margin={{ top: 10, right: 16, left: -4, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border-subtle)"
                  vertical={false}
                />
                <XAxis
                  dataKey="year"
                  tick={{ fontSize: 11, fill: 'var(--ink-muted)' }}
                />
                <YAxis
                  domain={[75, 118]}
                  tick={{ fontSize: 11, fill: 'var(--ink-muted)' }}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                  formatter={(value, name) => [
                    `${Number(value ?? 0).toFixed(1)}% LPA`,
                    String(name ?? ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11.5px' }} />
                <ReferenceLine
                  y={100}
                  stroke="var(--ink-muted)"
                  strokeDasharray="3 3"
                />
                <Line
                  type="monotone"
                  dataKey="actual_pct_lpa"
                  name="Actual All-India Rainfall"
                  stroke="#0C2340"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#0C2340' }}
                />
                {showOverlaySeries.imd && (
                  <Line
                    type="monotone"
                    dataKey="forecast_pct_lpa"
                    name="IMD Official LRF"
                    stroke="#0072BC"
                    strokeWidth={2.2}
                    dot={{ r: 3, fill: '#0072BC' }}
                  />
                )}
                {showOverlaySeries.astro && (
                  <Line
                    type="monotone"
                    dataKey="astroPredPct"
                    name="Traditional Astro-Only Ridge"
                    stroke="#D97706"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    dot={{ r: 2.5, fill: '#D97706' }}
                  />
                )}
                {showOverlaySeries.hybrid && (
                  <Line
                    type="monotone"
                    dataKey="hybridPredPct"
                    name="Ridge + Astro Hybrid"
                    stroke="#6366F1"
                    strokeWidth={1.8}
                    dot={false}
                  />
                )}
                {showOverlaySeries.ridge && (
                  <Line
                    type="monotone"
                    dataKey="ridgePredPct"
                    name="Ridge ML (Rain Only)"
                    stroke="#64748B"
                    strokeWidth={1.6}
                    strokeDasharray="2 2"
                    dot={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Head-to-Head Metrics Table: Tradition vs. IMD Official Eras */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)]">
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                All-India JJAS Rainfall Skill: Traditional Models vs. IMD
                Operational Eras
              </h4>
              <p className="text-xs text-[var(--ink-muted)]">
                All figures in % of Long-Period Average (LPA) · MSESS &gt; 0
                beats 100% LPA climatology
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)] bg-[var(--bg-inset)]/60">
                    <th className="text-left py-2.5 px-3">Model / Era</th>
                    <th className="text-left py-2.5 px-2">Span (n)</th>
                    <th className="text-right py-2.5 px-2">MAE</th>
                    <th className="text-right py-2.5 px-2">RMSE</th>
                    <th className="text-right py-2.5 px-2">Pearson r</th>
                    <th className="text-right py-2.5 px-2">MSESS</th>
                    <th className="text-right py-2.5 px-3">Within ±4%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                  <tr className="bg-amber-50/40">
                    <td className="py-2 px-3 font-sans font-semibold text-[var(--ink-primary)]">
                      Traditional Astro-Only Ridge
                    </td>
                    <td className="py-2 px-2 text-[var(--ink-muted)]">
                      1996–2016 ({headToHeadMetrics.astroOverlap.n})
                    </td>
                    <td className="py-2 px-2 text-right">
                      {headToHeadMetrics.astroOverlap.mae.toFixed(2)}%
                    </td>
                    <td className="py-2 px-2 text-right">
                      {headToHeadMetrics.astroOverlap.rmse.toFixed(2)}%
                    </td>
                    <td className="py-2 px-2 text-right">
                      {fmtSigned(headToHeadMetrics.astroOverlap.r, 3)}
                    </td>
                    <td className="py-2 px-2 text-right text-[#DC2626]">
                      {fmtSigned(headToHeadMetrics.astroOverlap.msess, 3)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {headToHeadMetrics.astroOverlap.within4Pct.toFixed(0)}%
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-medium text-[var(--ink-primary)]">
                      Ridge + Astro Hybrid (ML + TK)
                    </td>
                    <td className="py-2 px-2 text-[var(--ink-muted)]">
                      1996–2016 ({headToHeadMetrics.hybridOverlap.n})
                    </td>
                    <td className="py-2 px-2 text-right">
                      {headToHeadMetrics.hybridOverlap.mae.toFixed(2)}%
                    </td>
                    <td className="py-2 px-2 text-right">
                      {headToHeadMetrics.hybridOverlap.rmse.toFixed(2)}%
                    </td>
                    <td className="py-2 px-2 text-right">
                      {fmtSigned(headToHeadMetrics.hybridOverlap.r, 3)}
                    </td>
                    <td className="py-2 px-2 text-right text-[#B45309]">
                      {fmtSigned(headToHeadMetrics.hybridOverlap.msess, 3)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {headToHeadMetrics.hybridOverlap.within4Pct.toFixed(0)}%
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-medium text-[var(--ink-primary)]">
                      Climatology Baseline (100% LPA)
                    </td>
                    <td className="py-2 px-2 text-[var(--ink-muted)]">
                      1996–2016 ({headToHeadMetrics.climOverlap.n})
                    </td>
                    <td className="py-2 px-2 text-right">
                      {headToHeadMetrics.climOverlap.mae.toFixed(2)}%
                    </td>
                    <td className="py-2 px-2 text-right">
                      {headToHeadMetrics.climOverlap.rmse.toFixed(2)}%
                    </td>
                    <td className="py-2 px-2 text-right">0.000</td>
                    <td className="py-2 px-2 text-right">0.000</td>
                    <td className="py-2 px-3 text-right">
                      {headToHeadMetrics.climOverlap.within4Pct.toFixed(0)}%
                    </td>
                  </tr>
                  <tr className="bg-sky-50/50">
                    <td className="py-2 px-3 font-sans font-semibold text-[#0072BC]">
                      IMD Official LRF (Exact Overlap)
                    </td>
                    <td className="py-2 px-2 text-[var(--ink-muted)]">
                      1996–2016 ({headToHeadMetrics.imdOverlap.n})
                    </td>
                    <td className="py-2 px-2 text-right font-semibold">
                      {headToHeadMetrics.imdOverlap.mae.toFixed(2)}%
                    </td>
                    <td className="py-2 px-2 text-right">
                      {headToHeadMetrics.imdOverlap.rmse.toFixed(2)}%
                    </td>
                    <td className="py-2 px-2 text-right">
                      {fmtSigned(headToHeadMetrics.imdOverlap.r, 3)}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {fmtSigned(headToHeadMetrics.imdOverlap.msess, 3)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {headToHeadMetrics.imdOverlap.within4Pct.toFixed(0)}%
                    </td>
                  </tr>
                  {imdBenchmarkRows.map((b) => (
                    <tr
                      key={b.subset_id}
                      className={
                        b.subset_id === 'MME_2021_2026'
                          ? 'bg-sky-50 font-semibold'
                          : ''
                      }
                    >
                      <td className="py-2 px-3 font-sans text-[var(--ink-primary)]">
                        {b.model_label}
                      </td>
                      <td className="py-2 px-2 text-[var(--ink-muted)] whitespace-nowrap">
                        {b.span} ({b.n_years})
                      </td>
                      <td className="py-2 px-2 text-right">
                        {b.mae_pct_lpa.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2 text-right">
                        {b.rmse_pct_lpa.toFixed(2)}%
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${
                          b.pearson_r > 0.5 ? 'text-[#0072BC] font-bold' : ''
                        }`}
                      >
                        {fmtSigned(b.pearson_r, 3)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${
                          b.msess_vs_lpa100 > 0.2
                            ? 'text-[#0072BC] font-bold'
                            : b.msess_vs_lpa100 < 0
                              ? 'text-[#B45309]'
                              : ''
                        }`}
                      >
                        {fmtSigned(b.msess_vs_lpa100, 3)}
                      </td>
                      <td className="py-2 px-3 text-right">
                        {(b.within_4pct_rate * 100).toFixed(0)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {allIndiaHoldoutAstro && (
              <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] bg-[var(--bg-inset)]/40">
                Note: All-India 1996–2016 holdout Astro-Only Ridge MAE ={' '}
                {allIndiaHoldoutAstro.mae_mm.toFixed(1)} mm (Macro-F1{' '}
                {allIndiaHoldoutAstro.macro_f1.toFixed(3)}). Across all 20
                formal classical rules (1871–2016), 0 / 20 survive BH-FDR.
              </div>
            )}
          </div>

          {/* Companion Panel: Kerala Monsoon Onset Tradition vs. IMD Official */}
          <div className="xl:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)]">
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                Kerala Monsoon Onset: IMD Official vs. Traditional Rules
              </h4>
              <p className="text-xs text-[var(--ink-muted)]">
                Operational era 2005–2026 (n = 22 yrs) · ±4-day verification
                margin
              </p>
            </div>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)] bg-[var(--bg-inset)]/60">
                    <th className="text-left py-2 px-3">System / Rule</th>
                    <th className="text-right py-2 px-2">MAE</th>
                    <th className="text-right py-2 px-2">±4d</th>
                    <th className="text-right py-2 px-2">HSS</th>
                    <th className="text-right py-2 px-3">FDR q</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                  {onsetImdRow && (
                    <tr className="bg-sky-50 font-semibold">
                      <td className="py-2 px-3 font-sans text-[#0072BC]">
                        IMD 6-Predictor Operational
                      </td>
                      <td className="py-2 px-2 text-right text-[#0072BC]">
                        {onsetImdRow.mae_days.toFixed(2)} d
                      </td>
                      <td className="py-2 px-2 text-right text-[#0072BC]">
                        {onsetImdRow.within_4d_pct.toFixed(1)}%
                      </td>
                      <td className="py-2 px-2 text-right text-[#0072BC]">
                        {fmtSigned(onsetImdRow.early_hss, 3)}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0072BC]">
                        {onsetImdRow.bh_fdr_q.toFixed(4)}
                      </td>
                    </tr>
                  )}
                  {onsetClimRow && (
                    <tr>
                      <td className="py-2 px-3 font-sans text-[var(--ink-secondary)]">
                        Climatology (1 June Fixed)
                      </td>
                      <td className="py-2 px-2 text-right">
                        {onsetClimRow.mae_days.toFixed(2)} d
                      </td>
                      <td className="py-2 px-2 text-right">
                        {onsetClimRow.within_4d_pct.toFixed(1)}%
                      </td>
                      <td className="py-2 px-2 text-right">
                        {fmtSigned(onsetClimRow.early_hss, 3)}
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                        {onsetClimRow.bh_fdr_q.toFixed(4)}
                      </td>
                    </tr>
                  )}
                  {onsetClassicalRows.map((row) => (
                    <tr
                      key={row.rule_id}
                      className="hover:bg-[var(--bg-surface-hover)]"
                    >
                      <td className="py-2 px-3 font-sans text-[var(--ink-primary)]">
                        {row.model_name}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {row.mae_days.toFixed(2)} d
                      </td>
                      <td className="py-2 px-2 text-right">
                        {row.within_4d_pct.toFixed(1)}%
                      </td>
                      <td className="py-2 px-2 text-right text-[var(--ink-muted)]">
                        {fmtSigned(row.early_hss, 3)}
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--ink-muted)]">
                        {row.bh_fdr_q.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Scientific Synthesis Notice */}
        <NoticeBox variant="warning">
          <strong>Key Residual &amp; Tradition-vs-Forecast Finding:</strong>{' '}
          Historical statistical IMD models (1988–2020) experienced major
          drought/excess residuals (notably 2002 −20%, 1994 +18%, 2009 −15%,
          2019 +14%) before IMD&apos;s hybrid dynamical Multi-Model Ensemble
          (2021–2026) reduced mean absolute error to 2.27% LPA (r = +0.987,
          MSESS = +0.911). Cross-referencing these residuals against pre-31-May
          Traditional Knowledge rules shows occasional single-year directional
          matches consistent with ~50% random chance, but{' '}
          <strong>0 of 18</strong> causal out-of-sample residual-correction
          tests (All-India Rainfall &amp; Kerala Onset) survive BH-FDR
          correction, and adding classical rules increases IMD All-India
          out-of-sample RMSE from 8.05% to 8.85%–9.50% LPA. Traditional
          ephemeris indicators therefore cannot be used as predictive
          corrections for modern meteorological forecast residuals.
        </NoticeBox>
      </section>
    </div>
  );
}
