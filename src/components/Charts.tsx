import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  HoldoutPrediction,
  JyotisaPrecessionRow,
  JyotisaSensitivityRow,
  RainfallRecord,
  RegionModelScore,
  WholeIndiaArchiveRecord,
} from '../data/loaders';
import type { RidgeCoefficientItem } from '../data/mlMath';
import {
  MONTHS,
  NON_ALL_INDIA_REGIONS,
  regionName,
  t,
  type Language,
  type ModelName,
  type RegionName,
} from '../data/translations';
import { anomalyColor, getPalette } from './UiPrimitives';

function tooltipStyle(): React.CSSProperties {
  const p = getPalette();
  return {
    backgroundColor: p.tooltipBg,
    border: `1px solid ${p.tooltipBorder}`,
    borderRadius: '6px',
    padding: '8px 11px',
    fontSize: '12px',
    color: p.ink,
    fontFamily: 'var(--font-mono)',
  };
}

export function getModelSeriesColors(): Record<ModelName, string> {
  const p = getPalette();
  return {
    Climatology: p.climatologyLine,
    Persistence: p.amber,
    'Ridge ML': p.teal,
    'Random Forest ML': p.blue,
    'Astro-Only Ridge': '#7C3AED',
    'Ridge + Astro Hybrid': '#4F46E5',
    'RF + Astro Hybrid': '#0891B2',
    'Ridge + Random Control': '#DC2626',
  };
}

/** 1. Horizontal bar chart of regional JJAS anomalies for a selected year (excludes All India). */
export function RegionalAnomalyBars({
  rainfall,
  year,
  lang,
  onSelectRegion,
}: {
  rainfall: RainfallRecord[];
  year: number;
  lang: Language;
  onSelectRegion?: (region: RegionName) => void;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const chartData = useMemo(() => {
    return rainfall
      .filter((r) => r.year === year && r.region !== 'All India')
      .map((r) => ({
        region: r.region,
        label: regionName(lang, r.region),
        anomaly: Number(r.anomaly_pct.toFixed(1)),
        observed: r.JJAS,
        reference: r.reference_mm,
      }))
      .sort((a, b) => a.anomaly - b.anomaly);
  }, [rainfall, year, lang]);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 8, right: 24, left: 10, bottom: 8 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              horizontal={false}
            />
            <XAxis
              type="number"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={138}
              tick={{ fill: p.ink, fontSize: 11.5 }}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <ReferenceLine x={0} stroke={p.axisTick} strokeWidth={1.2} />
            <ReferenceLine
              x={-10}
              stroke={p.red}
              strokeOpacity={0.35}
              strokeDasharray="3 3"
            />
            <ReferenceLine
              x={10}
              stroke={p.blue}
              strokeOpacity={0.35}
              strokeDasharray="3 3"
            />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.45 }}
              contentStyle={tooltipStyle()}
              formatter={(_val, _name, item) => {
                const payload = item.payload;
                return [
                  `${payload.anomaly >= 0 ? '+' : ''}${payload.anomaly.toFixed(1)}% (${payload.observed.toFixed(1)} mm vs ${payload.reference.toFixed(1)} mm)`,
                  t(lang, 'anomaly'),
                ];
              }}
            />
            <Bar
              dataKey="anomaly"
              radius={[0, 3, 3, 0]}
              barSize={24}
              onClick={(entry) => {
                const payload = (entry as { payload?: { region?: RegionName } })
                  ?.payload;
                if (onSelectRegion && payload?.region) {
                  onSelectRegion(payload.region);
                }
              }}
              className={onSelectRegion ? 'cursor-pointer' : ''}
            >
              {chartData.map((entry) => (
                <Cell
                  key={entry.region}
                  fill={anomalyColor(entry.anomaly)}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** 2. JJAS rainfall time-series with 11-year centered rolling mean and fixed reference line. */
export function RainfallTrendChart({
  rows,
  lang,
  highlightYear,
}: {
  rows: Pick<RainfallRecord, 'year' | 'JJAS' | 'reference_mm' | 'anomaly_pct'>[];
  lang: Language;
  highlightYear?: number;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const { series, referenceMm } = useMemo(() => {
    const sorted = [...rows].sort((a, b) => a.year - b.year);
    const ref = sorted[0]?.reference_mm ?? 0;

    const data = sorted.map((row, idx) => {
      const lo = Math.max(0, idx - 5);
      const hi = Math.min(sorted.length - 1, idx + 5);
      const count = hi - lo + 1;
      let rolling: number | null = null;
      if (count >= 3) {
        let sum = 0;
        for (let k = lo; k <= hi; k++) sum += sorted[k].JJAS;
        rolling = Number((sum / count).toFixed(1));
      }
      return {
        year: row.year,
        observed: Number(row.JJAS.toFixed(1)),
        rolling,
        anomaly: Number(row.anomaly_pct.toFixed(1)),
      };
    });

    return { series: data, referenceMm: Number(ref.toFixed(1)) };
  }, [rows]);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={series}
            margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
          >
            <CartesianGrid stroke={p.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="year"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={54}
              domain={['auto', 'auto']}
            />
            <Tooltip
              contentStyle={tooltipStyle()}
              labelFormatter={(yr) => `${t(lang, 'year')}: ${yr}`}
              formatter={(value, name) => {
                if (typeof value !== 'number')
                  return [String(value), String(name)];
                return [`${value.toFixed(1)} mm`, String(name)];
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="plainline"
            />
            {referenceMm > 0 && (
              <ReferenceLine
                y={referenceMm}
                stroke={p.blue}
                strokeDasharray="5 4"
                strokeWidth={1.3}
                label={{
                  value: `${t(lang, 'mean')} (${referenceMm.toFixed(0)} mm)`,
                  position: 'insideTopRight',
                  fill: p.blue,
                  fontSize: 10.5,
                  fontFamily: 'var(--font-mono)',
                }}
              />
            )}
            {highlightYear !== undefined && (
              <ReferenceLine
                x={highlightYear}
                stroke={p.ink}
                strokeOpacity={0.45}
                strokeDasharray="3 3"
              />
            )}
            <Line
              type="monotone"
              dataKey="observed"
              name={t(lang, 'observed')}
              stroke={p.teal}
              strokeWidth={1.6}
              dot={false}
              activeDot={{ r: 4, fill: p.teal, stroke: p.surface }}
            />
            <Line
              type="monotone"
              dataKey="rolling"
              name={t(lang, 'rolling')}
              stroke={p.amber}
              strokeWidth={2.2}
              dot={false}
              connectNulls
              activeDot={{ r: 4, fill: p.amber, stroke: p.surface }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** 3. Average monthly rainfall distribution (Jan–Dec), highlighting JJAS monsoon season. */
export function MonthlyProfileChart({
  rows,
  lang,
}: {
  rows: Pick<
    RainfallRecord,
    | 'JAN'
    | 'FEB'
    | 'MAR'
    | 'APR'
    | 'MAY'
    | 'JUN'
    | 'JUL'
    | 'AUG'
    | 'SEP'
    | 'OCT'
    | 'NOV'
    | 'DEC'
  >[];
  lang: Language;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const chartData = useMemo(() => {
    const count = Math.max(1, rows.length);
    return MONTHS.map((m) => {
      const avg = rows.reduce((acc, r) => acc + r[m], 0) / count;
      const isMonsoon = m === 'JUN' || m === 'JUL' || m === 'AUG' || m === 'SEP';
      return {
        month: m,
        mean: Number(avg.toFixed(1)),
        isMonsoon,
      };
    });
  }, [rows]);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[310px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="month"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={48}
            />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.45 }}
              contentStyle={tooltipStyle()}
              formatter={(v) => [
                `${Number(v).toFixed(1)} mm`,
                t(lang, 'monthly_pattern'),
              ]}
            />
            <Bar dataKey="mean" radius={[3, 3, 0, 0]} maxBarSize={32}>
              {chartData.map((entry) => (
                <Cell
                  key={entry.month}
                  fill={entry.isMonsoon ? p.teal : p.nonMonsoonBar}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2.5 flex items-center gap-4 text-[11px] font-mono text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: p.teal }}
          />
          JJAS (Jun–Sep)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: p.nonMonsoonBar }}
          />
          {lang === 'hi'
            ? 'अन्य माह'
            : lang === 'sa'
              ? 'अन्य-मासाः'
              : 'Non-monsoon months'}
        </span>
      </div>
    </div>
  );
}

/** Diverging color interpolation matching -65% crimson → 0% midpoint → +65% blue. */
function heatmapCellColor(anomalyPct: number): string {
  const clamped = Math.max(-65, Math.min(65, anomalyPct));
  const norm = clamped / 65;

  // Midpoint #E2E8F0 (226, 232, 240)
  if (norm < 0) {
    const tVal = -norm;
    const r = Math.round(226 + (220 - 226) * tVal);
    const g = Math.round(232 + (38 - 232) * tVal);
    const b = Math.round(240 + (38 - 240) * tVal);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const tVal = norm;
  const r = Math.round(226 + (37 - 226) * tVal);
  const g = Math.round(232 + (99 - 232) * tVal);
  const b = Math.round(240 + (235 - 240) * tVal);
  return `rgb(${r}, ${g}, ${b})`;
}

/** 4. Regional anomaly heatmap (5 non-All-India regions × selected year window). */
export function AnomalyHeatmap({
  rainfall,
  startYear,
  endYear,
  lang,
}: {
  rainfall: RainfallRecord[];
  startYear: number;
  endYear: number;
  lang: Language;
}) {
  const [hovered, setHovered] = useState<{
    region: RegionName;
    year: number;
    anomaly: number;
    observed: number;
  } | null>(null);

  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = startYear; y <= endYear; y++) list.push(y);
    return list;
  }, [startYear, endYear]);

  const lookup = useMemo(() => {
    const map = new Map<string, RainfallRecord>();
    for (const r of rainfall) {
      if (r.year >= startYear && r.year <= endYear && r.region !== 'All India') {
        map.set(`${r.region}::${r.year}`, r);
      }
    }
    return map;
  }, [rainfall, startYear, endYear]);

  const tickStep =
    years.length > 80 ? 20 : years.length > 40 ? 10 : years.length > 18 ? 5 : 2;

  const hoverPrompt =
    lang === 'hi'
      ? 'विवरण देखने के लिए किसी सेल पर होवर करें'
      : lang === 'sa'
        ? 'विवरणम् अवलोकितुं कोष्ठके सूचकं नयत'
        : 'Hover any cell to inspect exact seasonal anomaly';

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 min-h-[22px] text-xs font-mono">
        {hovered ? (
          <div className="text-[var(--ink-primary)] tabular-nums">
            <span className="text-[var(--ink-secondary)]">
              {regionName(lang, hovered.region)}
            </span>
            {' · '}
            <span>{hovered.year}</span>
            {' · '}
            <span
              className={
                hovered.anomaly < -10
                  ? 'text-[var(--accent-red)]'
                  : hovered.anomaly > 10
                    ? 'text-[var(--accent-blue)]'
                    : 'text-[var(--accent-teal)]'
              }
            >
              {hovered.anomaly >= 0 ? '+' : ''}
              {hovered.anomaly.toFixed(1)}%
            </span>
            {' · '}
            <span className="text-[var(--ink-secondary)]">
              {hovered.observed.toFixed(1)} mm
            </span>
          </div>
        ) : (
          <span className="text-[var(--ink-subtle)]">{hoverPrompt}</span>
        )}

        <div className="flex items-center gap-2 text-[10.5px] text-[var(--ink-muted)]">
          <span>-65%</span>
          <div
            className="w-28 h-2.5 rounded-[2px] border border-[var(--border-card)]"
            style={{
              background:
                'linear-gradient(90deg, rgb(220,38,38) 0%, rgb(226,232,240) 50%, rgb(37,99,235) 100%)',
            }}
          />
          <span>+65%</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[560px] space-y-1">
          {NON_ALL_INDIA_REGIONS.map((region) => (
            <div key={region} className="flex items-center gap-2.5">
              <div className="w-36 shrink-0 text-[11.5px] text-[var(--ink-body)] truncate text-right">
                {regionName(lang, region)}
              </div>
              <div
                className="flex-1 grid gap-[1px] bg-[var(--bg-inset)] p-[1px] rounded-[2px]"
                style={{
                  gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))`,
                }}
              >
                {years.map((yr) => {
                  const rec = lookup.get(`${region}::${yr}`);
                  const anom = rec?.anomaly_pct ?? 0;
                  const isActive =
                    hovered?.region === region && hovered?.year === yr;
                  return (
                    <div
                      key={yr}
                      onMouseEnter={() =>
                        rec &&
                        setHovered({
                          region,
                          year: yr,
                          anomaly: rec.anomaly_pct,
                          observed: rec.JJAS,
                        })
                      }
                      onMouseLeave={() => setHovered(null)}
                      style={{ backgroundColor: heatmapCellColor(anom) }}
                      className={`h-8 cursor-crosshair transition-opacity ${
                        isActive ? 'ring-1 ring-[var(--ink-primary)] z-10' : ''
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          ))}

          <div className="flex items-center gap-2.5 pt-1">
            <div className="w-36 shrink-0" />
            <div className="flex-1 relative h-4 text-[10px] font-mono text-[var(--ink-muted)] tabular-nums">
              {years.map((yr, idx) => {
                const show =
                  idx === 0 || idx === years.length - 1 || yr % tickStep === 0;
                if (!show) return null;
                const pct =
                  years.length <= 1 ? 0 : (idx / (years.length - 1)) * 100;
                return (
                  <span
                    key={yr}
                    style={{ left: `${pct}%` }}
                    className="absolute -translate-x-1/2"
                  >
                    {yr}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 5. Model MAE comparison horizontal bar chart. */
export function ModelMaeChart({
  scores,
}: {
  scores: RegionModelScore[];
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const sorted = useMemo(
    () => [...scores].sort((a, b) => a.mae_mm - b.mae_mm),
    [scores],
  );
  const bestMae = sorted[0]?.mae_mm ?? Infinity;
  const chartHeight = Math.max(260, sorted.length * 36 + 34);

  const barFill = (model: ModelName, mae: number) => {
    if (mae === bestMae) return p.teal;
    if (model === 'Ridge + Random Control') return '#DC2626';
    if (model.includes('Astro')) return '#4F46E5';
    return p.neutralBar;
  };

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div style={{ height: `${chartHeight}px` }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={sorted}
            layout="vertical"
            margin={{ top: 6, right: 24, left: 6, bottom: 6 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              horizontal={false}
            />
            <XAxis
              type="number"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              unit=" mm"
            />
            <YAxis
              type="category"
              dataKey="model"
              width={158}
              tick={{ fill: p.ink, fontSize: 11 }}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.45 }}
              contentStyle={tooltipStyle()}
              formatter={(v) => [`${Number(v).toFixed(2)} mm`, 'MAE']}
            />
            <Bar dataKey="mae_mm" radius={[0, 3, 3, 0]} barSize={20}>
              {sorted.map((s) => (
                <Cell key={s.model} fill={barFill(s.model, s.mae_mm)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] font-mono text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: p.teal }}
          />
          Lowest MAE
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: '#4F46E5' }}
          />
          Astronomical / Hybrid
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: '#DC2626' }}
          />
          Random Control (30 seeds)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: p.neutralBar }}
          />
          Rainfall Baseline
        </span>
      </div>
    </div>
  );
}

/** 6. Observed vs selected holdout hindcasts (1996–2016). */
export function HindcastChart({
  predictions,
  selectedModels,
  lang,
}: {
  predictions: HoldoutPrediction[];
  selectedModels: ModelName[];
  lang: Language;
}) {
  const p = getPalette();
  const seriesColors = getModelSeriesColors();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const chartData = useMemo(() => {
    const byYear = new Map<number, Record<string, number>>();
    for (const pred of predictions) {
      const entry = byYear.get(pred.year) ?? {
        year: pred.year,
        observed: Number(pred.observed_mm.toFixed(1)),
      };
      entry[pred.model] = Number(pred.predicted_mm.toFixed(1));
      byYear.set(pred.year, entry);
    }
    return Array.from(byYear.values()).sort((a, b) => a.year - b.year);
  }, [predictions]);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 10, right: 18, left: 6, bottom: 6 }}
          >
            <CartesianGrid stroke={p.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="year"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={56}
              domain={['auto', 'auto']}
            />
            <Tooltip
              contentStyle={tooltipStyle()}
              formatter={(v, name) => [`${Number(v).toFixed(1)} mm`, String(name)]}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="plainline"
            />
            <Line
              type="monotone"
              dataKey="observed"
              name={t(lang, 'actual')}
              stroke={p.observedLine}
              strokeWidth={2.4}
              dot={{ r: 3, fill: p.observedLine }}
              activeDot={{ r: 5 }}
            />
            {selectedModels.map((model) => (
              <Line
                key={model}
                type="monotone"
                dataKey={model}
                name={model}
                stroke={seriesColors[model]}
                strokeWidth={model === 'Climatology' ? 1.8 : 2}
                strokeDasharray={
                  model === 'Climatology'
                    ? '5 4'
                    : model === 'Ridge + Random Control'
                      ? '3 3'
                      : undefined
                }
                dot={{ r: 2.3 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** 7. Standardized Ridge coefficients horizontal bar chart. */
export function CoefficientBars({
  coefficients,
  lang,
}: {
  coefficients: RidgeCoefficientItem[];
  lang: Language;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const sorted = useMemo(
    () =>
      [...coefficients]
        .map((c) => ({
          feature: c.feature,
          value: Number(c.coefficient.toFixed(2)),
        }))
        .sort((a, b) => a.value - b.value),
    [coefficients],
  );

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[290px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={sorted}
            layout="vertical"
            margin={{ top: 6, right: 24, left: 6, bottom: 6 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              horizontal={false}
            />
            <XAxis
              type="number"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="feature"
              width={66}
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <ReferenceLine x={0} stroke={p.axisTick} strokeWidth={1.2} />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.45 }}
              contentStyle={tooltipStyle()}
              formatter={(v) => [
                `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)} mm`,
                t(lang, 'coef_unit'),
              ]}
            />
            <Bar dataKey="value" radius={[2, 2, 2, 2]} barSize={20}>
              {sorted.map((item) => (
                <Cell
                  key={item.feature}
                  fill={item.value >= 0 ? p.teal : p.red}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** 8. Two-year observed JJAS rainfall comparison bar chart with reference mean line. */
export function YearComparisonChart({
  rows,
  yearA,
  yearB,
  lang,
}: {
  rows: RainfallRecord[];
  yearA: number;
  yearB: number;
  lang: Language;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const { data, referenceMm } = useMemo(() => {
    const recA = rows.find((r) => r.year === yearA);
    const recB = rows.find((r) => r.year === yearB);
    const ref = recA?.reference_mm ?? recB?.reference_mm ?? 0;

    const items: {
      label: string;
      observed: number;
      anomaly: number;
    }[] = [];

    if (recA) {
      items.push({
        label: String(yearA),
        observed: Number(recA.JJAS.toFixed(1)),
        anomaly: Number(recA.anomaly_pct.toFixed(1)),
      });
    }
    if (recB && yearB !== yearA) {
      items.push({
        label: String(yearB),
        observed: Number(recB.JJAS.toFixed(1)),
        anomaly: Number(recB.anomaly_pct.toFixed(1)),
      });
    }

    return { data: items, referenceMm: Number(ref.toFixed(1)) };
  }, [rows, yearA, yearB]);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[268px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 14, right: 16, left: 6, bottom: 6 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="label"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={54}
            />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.45 }}
              contentStyle={tooltipStyle()}
              formatter={(_v, _n, item) => {
                const payload = item.payload;
                return [
                  `${payload.observed.toFixed(1)} mm (${payload.anomaly >= 0 ? '+' : ''}${payload.anomaly.toFixed(1)}%)`,
                  t(lang, 'observed'),
                ];
              }}
            />
            {referenceMm > 0 && (
              <ReferenceLine
                y={referenceMm}
                stroke={p.amber}
                strokeDasharray="5 4"
                strokeWidth={1.5}
                label={{
                  value: `${t(lang, 'mean')} ${referenceMm.toFixed(1)} mm`,
                  position: 'insideTopRight',
                  fill: p.amber,
                  fontSize: 10.5,
                  fontFamily: 'var(--font-mono)',
                }}
              />
            )}
            <Bar dataKey="observed" radius={[3, 3, 0, 0]} maxBarSize={68}>
              {data.map((entry) => (
                <Cell
                  key={entry.label}
                  fill={anomalyColor(entry.anomaly)}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** 9. Cross-series overlap chart comparing stored Whole-India 1901–2024 vs Homogeneous All-India 1871–2016 (JJAS). */
export function ArchiveOverlapChart({
  archive,
  primaryAllIndia,
  lang,
}: {
  archive: WholeIndiaArchiveRecord[];
  primaryAllIndia: RainfallRecord[];
  lang: Language;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const chartData = useMemo(() => {
    const primaryByYear = new Map<number, number>();
    for (const r of primaryAllIndia) {
      primaryByYear.set(r.year, r.JJAS);
    }
    return archive
      .filter((r) => primaryByYear.has(r.year))
      .map((r) => {
        const primary = primaryByYear.get(r.year)!;
        return {
          year: r.year,
          wholeIndiaCsv: Number(r.JJAS.toFixed(1)),
          homogeneousPrimary: Number(primary.toFixed(1)),
          diff: Number((r.JJAS - primary).toFixed(1)),
        };
      });
  }, [archive, primaryAllIndia]);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[290px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 10, right: 16, left: 6, bottom: 6 }}
          >
            <CartesianGrid stroke={p.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="year"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={54}
              domain={['auto', 'auto']}
            />
            <Tooltip
              contentStyle={tooltipStyle()}
              labelFormatter={(yr) => `${t(lang, 'year')}: ${yr}`}
              formatter={(v, name) => [`${Number(v).toFixed(1)} mm`, String(name)]}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="plainline"
            />
            <Line
              type="monotone"
              dataKey="wholeIndiaCsv"
              name="Whole-India CSV (1901–2024)"
              stroke={p.teal}
              strokeWidth={1.8}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="homogeneousPrimary"
              name="Homogeneous All-India (1871–2016)"
              stroke={p.blue}
              strokeWidth={1.6}
              strokeDasharray="4 3"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** 10. Residual ACF Correlogram (lags 1–10) with ±1.96/√n 95% white-noise significance bands. */
export function ResidualAcfChart({
  acfPoints,
  ciBound,
}: {
  acfPoints: { lag: number; acf: number }[];
  ciBound: number;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const chartData = useMemo(
    () =>
      acfPoints.map((pt) => ({
        lagLabel: `L${pt.lag}`,
        lag: pt.lag,
        acf: Number(pt.acf.toFixed(4)),
        exceeds: Math.abs(pt.acf) > ciBound,
      })),
    [acfPoints, ciBound],
  );

  const maxAbs = Math.max(
    0.55,
    ciBound + 0.12,
    ...chartData.map((d) => Math.abs(d.acf) + 0.08),
  );
  const yDomain: [number, number] = [
    Number((-maxAbs).toFixed(2)),
    Number(maxAbs.toFixed(2)),
  ];

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="lagLabel"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={46}
              domain={yDomain}
              tickFormatter={(v) => Number(v).toFixed(2)}
            />
            <ReferenceLine y={0} stroke={p.axisTick} strokeWidth={1.1} />
            <ReferenceLine
              y={ciBound}
              stroke={p.blue}
              strokeDasharray="4 4"
              strokeWidth={1.3}
              label={{
                value: `+${ciBound.toFixed(2)}`,
                position: 'insideTopRight',
                fill: p.blue,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <ReferenceLine
              y={-ciBound}
              stroke={p.blue}
              strokeDasharray="4 4"
              strokeWidth={1.3}
              label={{
                value: `-${ciBound.toFixed(2)}`,
                position: 'insideBottomRight',
                fill: p.blue,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.45 }}
              contentStyle={tooltipStyle()}
              formatter={(v) => [Number(v).toFixed(4), 'Residual ACF']}
              labelFormatter={(lbl) => `Lag ${String(lbl).replace('L', '')}`}
            />
            <Bar dataKey="acf" radius={[2, 2, 0, 0]} maxBarSize={26}>
              {chartData.map((entry) => (
                <Cell
                  key={entry.lag}
                  fill={entry.exceeds ? p.red : p.teal}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] font-mono text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: p.teal }}
          />
          Within 95% white-noise band (±{ciBound.toFixed(2)})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: p.red }}
          />
          Exceeds 95% bound (residual structure)
        </span>
      </div>
    </div>
  );
}

/** 11. Residual time-series chart (Observed − Predicted mm) around 0 mm. */
export function ResidualTimelineChart({
  data,
}: {
  data: { year: number; residual: number; observed: number; predicted: number }[];
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="year"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              minTickGap={18}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={50}
              tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}`}
            />
            <ReferenceLine y={0} stroke={p.axisTick} strokeWidth={1.2} />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.45 }}
              contentStyle={tooltipStyle()}
              labelFormatter={(yr) => `Year ${yr}`}
              formatter={(_v, _n, item) => {
                const d = item.payload;
                return [
                  `${d.residual >= 0 ? '+' : ''}${d.residual.toFixed(1)} mm (obs ${d.observed} vs pred ${d.predicted})`,
                  'Residual (y − ŷ)',
                ];
              }}
            />
            <Bar dataKey="residual" radius={[2, 2, 0, 0]} maxBarSize={14}>
              {data.map((entry) => (
                <Cell
                  key={entry.year}
                  fill={entry.residual >= 0 ? p.blue : p.red}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] font-mono text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: p.blue }}
          />
          Under-predicted (Observed &gt; Forecast)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: p.red }}
          />
          Over-predicted (Observed &lt; Forecast)
        </span>
      </div>
    </div>
  );
}

/** 12. Horizontal bar chart comparing Pearson r and Spearman rho across 16 traditional indicators. */
export function AssociationEffectChart({
  rows,
}: {
  rows: {
    rule_id: string;
    indicator_label: string;
    pearson_r: number;
    spearman_rho: number;
    cramers_v: number;
  }[];
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 10.5,
    fontFamily: 'var(--font-mono)',
  };

  const chartData = useMemo(
    () =>
      [...rows]
        .sort((a, b) => Math.abs(b.spearman_rho) - Math.abs(a.spearman_rho))
        .map((r) => ({
          label: r.rule_id,
          fullLabel: r.indicator_label,
          pearson: Number(r.pearson_r.toFixed(4)),
          spearman: Number(r.spearman_rho.toFixed(4)),
          cramersV: Number(r.cramers_v.toFixed(4)),
        })),
    [rows],
  );

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[420px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 6, right: 20, left: 6, bottom: 6 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              horizontal={false}
            />
            <XAxis
              type="number"
              domain={[-0.35, 0.35]}
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              tickFormatter={(v) => Number(v).toFixed(2)}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={116}
              tick={{ fill: p.ink, fontSize: 10.5, fontFamily: 'var(--font-mono)' }}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <ReferenceLine x={0} stroke={p.axisTick} strokeWidth={1.1} />
            <ReferenceLine
              x={0.162}
              stroke={p.blue}
              strokeDasharray="3 3"
              strokeOpacity={0.55}
            />
            <ReferenceLine
              x={-0.162}
              stroke={p.blue}
              strokeDasharray="3 3"
              strokeOpacity={0.55}
            />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.4 }}
              contentStyle={tooltipStyle()}
              labelFormatter={(_lbl, payload) =>
                payload?.[0]?.payload?.fullLabel ?? ''
              }
              formatter={(v, name) => [Number(v).toFixed(4), String(name)]}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="square"
            />
            <Bar
              dataKey="pearson"
              name="Pearson r (linear)"
              fill={p.teal}
              barSize={8}
              radius={[0, 2, 2, 0]}
            />
            <Bar
              dataKey="spearman"
              name="Spearman ρ (monotonic)"
              fill="#4F46E5"
              barSize={8}
              radius={[0, 2, 2, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 text-[11px] font-mono text-[var(--ink-muted)]">
        Dashed lines show nominal ±1.96/√146 (±0.162) two-sided 95% thresholds (unadjusted for multiple testing).
      </div>
    </div>
  );
}

/** 13. Lagged cross-correlation chart (lags −2 to +2 yrs) for a selected traditional indicator vs JJAS rainfall. */
export function LaggedCorrelationChart({
  points,
}: {
  points: {
    lag_years: number;
    pearson_r: number;
    spearman_rho: number;
    ci_95_bound: number;
  }[];
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const chartData = useMemo(
    () =>
      [...points]
        .sort((a, b) => a.lag_years - b.lag_years)
        .map((pt) => ({
          lagLabel:
            pt.lag_years === 0
              ? 'Lag 0 (Same yr)'
              : pt.lag_years > 0
                ? `Lag +${pt.lag_years} yr`
                : `Lag ${pt.lag_years} yr`,
          pearson: Number(pt.pearson_r.toFixed(4)),
          spearman: Number(pt.spearman_rho.toFixed(4)),
        })),
    [points],
  );

  const bound = points[0]?.ci_95_bound ?? 0.163;

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 12, right: 16, left: 4, bottom: 4 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="lagLabel"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <YAxis
              domain={[-0.35, 0.35]}
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={48}
              tickFormatter={(v) => Number(v).toFixed(2)}
            />
            <ReferenceLine y={0} stroke={p.axisTick} strokeWidth={1.1} />
            <ReferenceLine
              y={bound}
              stroke={p.blue}
              strokeDasharray="4 4"
              strokeWidth={1.3}
              label={{
                value: `+${bound.toFixed(2)}`,
                position: 'insideTopRight',
                fill: p.blue,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <ReferenceLine
              y={-bound}
              stroke={p.blue}
              strokeDasharray="4 4"
              strokeWidth={1.3}
              label={{
                value: `-${bound.toFixed(2)}`,
                position: 'insideBottomRight',
                fill: p.blue,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.4 }}
              contentStyle={tooltipStyle()}
              formatter={(v, name) => [Number(v).toFixed(4), String(name)]}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="square"
            />
            <Bar
              dataKey="pearson"
              name="Pearson r"
              fill={p.teal}
              barSize={20}
              radius={[2, 2, 0, 0]}
            />
            <Bar
              dataKey="spearman"
              name="Spearman ρ"
              fill="#4F46E5"
              barSize={20}
              radius={[2, 2, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 text-[11px] font-mono text-[var(--ink-muted)]">
        Lag k tests indicator(t) against observed JJAS rainfall(t + k). Dashed bounds = ±1.96/√n (±{bound.toFixed(3)}).
      </div>
    </div>
  );
}

/** 13. Precessional Drift & Ayanāṁśa Offset vs. Year (Formula A: 500 BCE – 2026 CE). */
export function PrecessionDriftChart({
  rows,
}: {
  rows: JyotisaPrecessionRow[];
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[310px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={rows}
            margin={{ top: 12, right: 20, left: 6, bottom: 8 }}
          >
            <CartesianGrid stroke={p.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="year"
              type="number"
              domain={[-500, 2026]}
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              tickFormatter={(v) => (v < 0 ? `${-v} BCE` : `${v} CE`)}
            />
            <YAxis
              yAxisId="deg"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={52}
              unit="°"
            />
            <YAxis
              yAxisId="days"
              orientation="right"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={54}
              unit=" d"
            />
            <ReferenceLine
              x={500}
              yAxisId="deg"
              stroke={p.amber}
              strokeDasharray="3 3"
              label={{
                value: 'BS (~500 CE)',
                position: 'insideTopRight',
                fill: p.amber,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <ReferenceLine
              x={1100}
              yAxisId="deg"
              stroke={p.axisTick}
              strokeDasharray="3 3"
              label={{
                value: 'NJ (~1100 CE)',
                position: 'insideTopRight',
                fill: p.axisTick,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <ReferenceLine
              x={1883}
              yAxisId="deg"
              stroke={p.blue}
              strokeDasharray="3 3"
              label={{
                value: 'KD (1883)',
                position: 'insideBottomLeft',
                fill: p.blue,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <Tooltip
              contentStyle={tooltipStyle()}
              labelFormatter={(y) =>
                Number(y) < 0 ? `${-Number(y)} BCE` : `${Number(y)} CE`
              }
              formatter={(v, name) => [
                String(name).includes('days')
                  ? `${Number(v).toFixed(1)} days`
                  : `${Number(v).toFixed(2)}°`,
                String(name),
              ]}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="plainline"
            />
            <Line
              yAxisId="deg"
              type="monotone"
              dataKey="ayanamsa_lahiri_deg"
              name="Lahiri Ayanāṁśa (°)"
              stroke={p.teal}
              strokeWidth={2.2}
              dot={false}
            />
            <Line
              yAxisId="deg"
              type="monotone"
              dataKey="ayanamsa_raman_deg"
              name="Raman Ayanāṁśa (°)"
              stroke={p.blue}
              strokeWidth={1.7}
              strokeDasharray="5 3"
              dot={false}
            />
            <Line
              yAxisId="deg"
              type="monotone"
              dataKey="ayanamsa_kp_deg"
              name="KP Ayanāṁśa (°)"
              stroke="#64748B"
              strokeWidth={1.5}
              strokeDasharray="2 2"
              dot={false}
            />
            <Line
              yAxisId="days"
              type="monotone"
              dataKey="drift_500ce_to_year_days"
              name="Seasonal Shift from 500 CE (days)"
              stroke={p.amber}
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 text-[11px] font-mono text-[var(--ink-muted)]">
        Formula A: IAU 2006 p = 50.28796&quot;/yr (1° per 71.59 yr). Drift from 500 CE to 2000 CE = +20.92° (+21.2 seasonal days).
      </div>
    </div>
  );
}

/** 14. Skill (HSS) vs. Rolling Calibration Window across 4 Ayanāṁśa Conventions. */
export function SkillVsWindowChart({
  rows,
  mode,
}: {
  rows: JyotisaSensitivityRow[];
  mode: 'ho_hss' | 'cal_hss';
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  const chartData = useMemo(() => {
    const byWin = new Map<number, Record<string, number | string>>();
    for (const r of rows) {
      if (r.epoch_point !== 'midpoint') continue;
      const entry = byWin.get(r.window_yrs) ?? { window: `${r.window_yrs} yr` };
      entry[r.ayanamsa] = Number(r[mode].toFixed(3));
      byWin.set(r.window_yrs, entry);
    }
    return [30, 50, 70, 100]
      .map((w) => byWin.get(w))
      .filter((x): x is Record<string, number | string> => Boolean(x));
  }, [rows, mode]);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[290px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 12, right: 16, left: 4, bottom: 6 }}
          >
            <CartesianGrid
              stroke={p.grid}
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="window"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
            />
            <YAxis
              domain={[-0.45, 0.55]}
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={48}
              tickFormatter={(v) => Number(v).toFixed(2)}
            />
            <ReferenceLine y={0} stroke={p.axisTick} strokeWidth={1.2} />
            <Tooltip
              cursor={{ fill: p.cursorFill, fillOpacity: 0.45 }}
              contentStyle={tooltipStyle()}
              formatter={(v, name) => [Number(v).toFixed(3), String(name)]}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="square"
            />
            <Bar dataKey="Lahiri" fill={p.teal} barSize={16} radius={[2, 2, 0, 0]} />
            <Bar dataKey="Raman" fill={p.blue} barSize={16} radius={[2, 2, 0, 0]} />
            <Bar dataKey="Krishnamurti" fill="#475569" barSize={16} radius={[2, 2, 0, 0]} />
            <Bar dataKey="Tropical" fill={p.amber} barSize={16} radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 text-[11px] font-mono text-[var(--ink-muted)]">
        {mode === 'cal_hss'
          ? 'Calibration-period (1871–1960) HSS across rolling windows — peak selection here is locked before Held-Out evaluation.'
          : 'Untouched Held-Out (1961–2016) HSS across the 4 Ayanāṁśas and 4 calibration window choices (0 = random chance).'}
      </div>
    </div>
  );
}

/** 15. Live Paleoclimate Proxy Trend vs. Rule Epoch (activates when user uploads Paleo CSV). */
export function PaleoProxyChart({
  points,
}: {
  points: Array<{ year: number; value: number; z: number }>;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={points}
            margin={{ top: 10, right: 16, left: 6, bottom: 6 }}
          >
            <CartesianGrid stroke={p.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="year"
              type="number"
              domain={['dataMin', 'dataMax']}
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              tickFormatter={(v) => (v < 0 ? `${-v} BCE` : `${v} CE`)}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={46}
              tickFormatter={(v) => `${Number(v).toFixed(1)}σ`}
            />
            <ReferenceLine y={0} stroke={p.axisTick} strokeDasharray="3 3" />
            <ReferenceLine x={500} stroke={p.amber} strokeDasharray="3 3" />
            <ReferenceLine x={1100} stroke={p.blue} strokeDasharray="3 3" />
            <Tooltip
              contentStyle={tooltipStyle()}
              labelFormatter={(y) =>
                Number(y) < 0 ? `${-Number(y)} BCE` : `${Number(y)} CE`
              }
              formatter={(v) => [`${Number(v).toFixed(3)} σ`, 'Standardised z']}
            />
            <Line
              type="monotone"
              dataKey="z"
              name="Proxy z-score"
              stroke={p.teal}
              strokeWidth={1.8}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** 16. Official IMD Quantitative All-India JJAS LRF Forecast vs. Actual (% LPA, 1988–2026). */
export function ImdLrfComparisonChart({
  rows,
}: {
  rows: Array<{
    year: number;
    stage1_apr_forecast_pct_lpa?: number;
    forecast_pct_lpa: number;
    actual_pct_lpa: number;
    error_pct_lpa: number;
    era: string;
  }>;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[280px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={rows}
            margin={{ top: 10, right: 16, left: 6, bottom: 6 }}
          >
            <CartesianGrid stroke={p.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="year"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              minTickGap={18}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={48}
              domain={[75, 125]}
              tickFormatter={(v) => `${v}%`}
            />
            <ReferenceLine y={100} stroke={p.axisTick} strokeDasharray="4 4" />
            <ReferenceLine
              x={2021}
              stroke={p.teal}
              strokeDasharray="3 3"
              label={{
                value: 'MME Era (2021+)',
                position: 'insideTopRight',
                fill: p.teal,
                fontSize: 10.5,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <Tooltip
              contentStyle={tooltipStyle()}
              labelFormatter={(yr) => `Year: ${yr}`}
              formatter={(v, name) => [`${Number(v).toFixed(1)}% LPA`, String(name)]}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="plainline"
            />
            <Line
              type="monotone"
              dataKey="actual_pct_lpa"
              name="Actual JJAS (% LPA)"
              stroke={p.teal}
              strokeWidth={2.2}
              dot={{ r: 2.5 }}
            />
            <Line
              type="monotone"
              dataKey="forecast_pct_lpa"
              name="Stage 2 May/Jun Forecast (% LPA)"
              stroke={p.amber}
              strokeWidth={1.8}
              strokeDasharray="4 3"
              dot={{ r: 2 }}
            />
            <Line
              type="monotone"
              dataKey="stage1_apr_forecast_pct_lpa"
              name="Stage 1 April Forecast (% LPA)"
              stroke={p.blue}
              strokeWidth={1.4}
              strokeDasharray="2 3"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** 17. Kerala Monsoon Onset Date Trend (1870–2026) in days relative to 1 June with 2005–2026 IMD Forecast overlay. */
export function ImdKeralaOnsetChart({
  rows,
}: {
  rows: Array<{
    year: number;
    days_from_june1: number;
    actual_date: string;
    imd_forecast_days_from_june1: number | null;
    imd_forecast_date: string;
  }>;
}) {
  const p = getPalette();
  const axisTick = {
    fill: p.axisTick,
    fontSize: 11,
    fontFamily: 'var(--font-mono)',
  };

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="h-[280px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={rows}
            margin={{ top: 10, right: 16, left: 6, bottom: 6 }}
          >
            <CartesianGrid stroke={p.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="year"
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              minTickGap={22}
            />
            <YAxis
              tick={axisTick}
              axisLine={{ stroke: p.axisLine }}
              tickLine={false}
              width={48}
              domain={[-22, 20]}
              tickFormatter={(v) => (v === 0 ? 'Jun 1' : v > 0 ? `+${v}d` : `${v}d`)}
            />
            <ReferenceLine y={0} stroke={p.axisTick} strokeDasharray="4 4" />
            <ReferenceLine
              x={1901}
              stroke={p.blue}
              strokeDasharray="3 3"
              label={{
                value: 'Official IMD (1901+)',
                position: 'insideTopLeft',
                fill: p.blue,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <ReferenceLine
              x={2005}
              stroke={p.amber}
              strokeDasharray="3 3"
              label={{
                value: 'Op. Forecasts (2005+)',
                position: 'insideTopRight',
                fill: p.amber,
                fontSize: 10,
                fontFamily: 'var(--font-mono)',
              }}
            />
            <Tooltip
              contentStyle={tooltipStyle()}
              labelFormatter={(yr) => `Monsoon ${yr}`}
              formatter={(v, name) => {
                const n = Number(v);
                return [
                  `${n >= 0 ? '+' : ''}${n} days from 1 June`,
                  String(name),
                ];
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: '11.5px', paddingTop: '6px' }}
              iconType="plainline"
            />
            <Line
              type="monotone"
              dataKey="days_from_june1"
              name="Actual Kerala Onset (days from 1 Jun)"
              stroke={p.teal}
              strokeWidth={1.6}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="imd_forecast_days_from_june1"
              name="IMD Operational Forecast (2005–2026)"
              stroke={p.amber}
              strokeWidth={2}
              dot={{ r: 2.5 }}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}



