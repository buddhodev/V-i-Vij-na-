import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import type {
  ImdGriddedAstroTestRow,
  ImdGriddedAudit,
  ImdGriddedCellRow,
  ImdGriddedRegionalAnnualRow,
  ImdGriddedSolarNaksRow,
  ImdGriddedTrendRow,
} from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import type { Language } from '../data/translations';
import { KpiCard, NoticeBox, SectionHeading } from './UiPrimitives';

type GridMetricKey =
  | 'est_jjas_mm'
  | 'est_ann_mm'
  | 'rainy_day_pct'
  | 'heavy_day_pct'
  | 'peak_day_mm';

const METRIC_META: Record<
  GridMetricKey,
  { label: string; unit: string; maxCap: number; decimals: number }
> = {
  est_jjas_mm: {
    label: 'JJAS Monsoon Mean',
    unit: 'mm',
    maxCap: 2400,
    decimals: 0,
  },
  est_ann_mm: {
    label: 'Annual Mean',
    unit: 'mm',
    maxCap: 3000,
    decimals: 0,
  },
  rainy_day_pct: {
    label: 'Rainy Days (≥2.5 mm)',
    unit: '%',
    maxCap: 45,
    decimals: 1,
  },
  heavy_day_pct: {
    label: 'Heavy Rain Days (≥64.5 mm)',
    unit: '%',
    maxCap: 2.0,
    decimals: 2,
  },
  peak_day_mm: {
    label: '124-Yr Record Single-Day',
    unit: 'mm',
    maxCap: 500,
    decimals: 0,
  },
};

/** Cloud-blue / sapphire / amber scientific ramp (zero green) */
function rampColor(tRaw: number, isHeavyMetric: boolean): string {
  const t = Math.max(0, Math.min(1, tRaw));
  if (isHeavyMetric) {
    // Pale ice -> sky -> royal blue -> amber -> crimson for extreme heavy-rain hotspots
    if (t < 0.25) return '#DCEEFF';
    if (t < 0.5) return '#7BC0F5';
    if (t < 0.72) return '#0072BC';
    if (t < 0.88) return '#D97706';
    return '#B91C1C';
  }
  // Low-rain (sand/cream-amber) -> sky -> cloud blue -> deep navy
  if (t < 0.14) return '#FDE68A';
  if (t < 0.28) return '#D6ECFA';
  if (t < 0.45) return '#88C8F2';
  if (t < 0.65) return '#2B93D8';
  if (t < 0.82) return '#0072BC';
  return '#0C2D57';
}

export function ImdGriddedSection({
  audit,
  regionalAnnual,
  cells,
  trends,
  solarNaksatras,
  astroTests,
  mode = 'full',
  lang,
}: {
  audit: ImdGriddedAudit;
  regionalAnnual: ImdGriddedRegionalAnnualRow[];
  cells: ImdGriddedCellRow[];
  trends: ImdGriddedTrendRow[];
  solarNaksatras: ImdGriddedSolarNaksRow[];
  astroTests: ImdGriddedAstroTestRow[];
  mode?: 'full' | 'atlas' | 'results';
  lang: Language;
}) {
  const [metric, setMetric] = useState<GridMetricKey>('est_jjas_mm');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [hoveredCell, setHoveredCell] = useState<ImdGriddedCellRow | null>(
    null,
  );
  const [trendRegion, setTrendRegion] = useState<string>('All India');
  const [testFilter, setTestFilter] = useState<'all' | 'daily' | 'annual'>(
    'all',
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Fast spatial lookup for mouse hover over 4,964 0.25° cells
  const cellLookup = useMemo(() => {
    const map = new Map<string, ImdGriddedCellRow>();
    for (const c of cells) {
      map.set(`${c.lat.toFixed(2)},${c.lon.toFixed(2)}`, c);
    }
    return map;
  }, [cells]);

  const mapBounds = useMemo(
    () => ({
      minLat: 7.5,
      maxLat: 37.75,
      minLon: 67.5,
      maxLon: 97.75,
    }),
    [],
  );

  // Render all 4,964 0.25° grid cells on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || cells.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#F3F8FC';
    ctx.fillRect(0, 0, W, H);

    // Subtle lat/lon graticule lines
    ctx.strokeStyle = 'rgba(0, 114, 188, 0.10)';
    ctx.lineWidth = 1;
    const { minLat, maxLat, minLon, maxLon } = mapBounds;
    const pad = 26;
    const plotW = W - pad * 2;
    const plotH = H - pad * 2;

    const lonToX = (lon: number) =>
      pad + ((lon - minLon) / (maxLon - minLon)) * plotW;
    const latToY = (lat: number) =>
      pad + ((maxLat - lat) / (maxLat - minLat)) * plotH;

    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#64748B';
    for (let lat = 10; lat <= 35; lat += 5) {
      const y = latToY(lat);
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(W - pad, y);
      ctx.stroke();
      ctx.fillText(`${lat}°N`, 2, y + 3);
    }
    for (let lon = 70; lon <= 95; lon += 5) {
      const x = lonToX(lon);
      ctx.beginPath();
      ctx.moveTo(x, pad);
      ctx.lineTo(x, H - pad);
      ctx.stroke();
      ctx.fillText(`${lon}°E`, x - 11, H - 8);
    }

    const cellW = Math.max(2, (0.25 / (maxLon - minLon)) * plotW + 0.6);
    const cellH = Math.max(2, (0.25 / (maxLat - minLat)) * plotH + 0.6);
    const meta = METRIC_META[metric];
    const isHeavy = metric === 'heavy_day_pct' || metric === 'peak_day_mm';

    for (const c of cells) {
      const val = c[metric];
      const dim = regionFilter !== 'ALL' && c.region !== regionFilter;
      ctx.fillStyle = dim ? '#D5E1EC' : rampColor(val / meta.maxCap, isHeavy);
      const x = lonToX(c.lon) - cellW / 2;
      const y = latToY(c.lat) - cellH / 2;
      ctx.fillRect(x, y, cellW, cellH);
    }

    if (hoveredCell) {
      const hx = lonToX(hoveredCell.lon);
      const hy = latToY(hoveredCell.lat);
      ctx.strokeStyle = '#0C2340';
      ctx.lineWidth = 2;
      ctx.strokeRect(hx - cellW / 2 - 1, hy - cellH / 2 - 1, cellW + 2, cellH + 2);
    }
  }, [cells, metric, regionFilter, hoveredCell, mapBounds]);

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const pad = 26;
    const plotW = canvas.width - pad * 2;
    const plotH = canvas.height - pad * 2;
    const { minLat, maxLat, minLon, maxLon } = mapBounds;

    const lon = minLon + ((px - pad) / plotW) * (maxLon - minLon);
    const lat = maxLat - ((py - pad) / plotH) * (maxLat - minLat);
    const snapLat = (Math.round(lat * 4) / 4).toFixed(2);
    const snapLon = (Math.round(lon * 4) / 4).toFixed(2);
    const found = cellLookup.get(`${snapLat},${snapLon}`) ?? null;
    if (found) setHoveredCell(found);
  };

  const regionSeries = useMemo(
    () =>
      regionalAnnual
        .filter((r) => r.region === trendRegion)
        .sort((a, b) => a.year - b.year),
    [regionalAnnual, trendRegion],
  );

  const distinctRegions = useMemo(
    () => Array.from(new Set(trends.map((t) => t.region))),
    [trends],
  );

  const filteredAstroTests = useMemo(() => {
    if (testFilter === 'daily') {
      return astroTests.filter((t) => t.scale.startsWith('Daily'));
    }
    if (testFilter === 'annual') {
      return astroTests.filter((t) => t.scale.startsWith('Annual'));
    }
    return astroTests;
  }, [astroTests, testFilter]);

  const handleDownloadTestsCsv = () => {
    if (astroTests.length === 0) return;
    const headers = Object.keys(astroTests[0]);
    downloadTextFile(
      toCsvString(
        headers,
        astroTests.map((r) => ({ ...r })),
      ),
      'imd_gridded_025deg_1901_2024_astro_falsification.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const showAtlas = mode === 'full' || mode === 'atlas';
  const showResults = mode === 'full' || mode === 'results';

  return (
    <div className="space-y-7">
      {/* Executive Provenance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="IMD 0.25° Gridded Source"
          value={(audit.source_size_bytes / (1024 ** 3)).toFixed(2)}
          unit="GB"
          footnote={`${(audit.total_rows_scanned / 1e6).toFixed(1)}M rows · ${(audit.valid_rainfall_rows / 1e6).toFixed(1)}M land obs`}
          tone="teal"
        />
        <KpiCard
          label="Spatial & Temporal Span"
          value={`${audit.unique_grid_cells.toLocaleString()}`}
          unit="0.25° cells"
          footnote={`${audit.year_min}–${audit.year_max} (${audit.years_detected} yrs · ${audit.unique_days.toLocaleString()} days)`}
          tone="blue"
        />
        <KpiCard
          label="Gridded All-India JJAS Mean"
          value={
            audit.all_india_jjas_mean_mm !== null
              ? audit.all_india_jjas_mean_mm.toFixed(1)
              : '—'
          }
          unit="mm"
          footnote={`Annual: ${audit.all_india_ann_mean_mm?.toFixed(0) ?? '—'} mm · Peak day: ${audit.peak_all_india_day.date}`}
          tone="teal"
        />
        <KpiCard
          label="15,128-Day & 124-Yr TK Tests"
          value={`${audit.supported_astro_tests} / ${audit.total_astro_tests}`}
          unit="BH-FDR sig."
          footnote={`Central India ≥64.5mm trend (1950–2024): p = ${audit.central_india_heavy_post1950_p?.toFixed(4) ?? '—'}`}
          tone="amber"
        />
      </div>

      {/* Part 1: 0.25° High-Resolution India Grid Map (4,964 Cells) */}
      {showAtlas && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <SectionHeading
              title={
                lang === 'hi'
                  ? 'उच्च-रिज़ॉल्यूशन IMD 0.25° ग्रिडेड मानसून मानचित्र (4,964 सेल, 1901–2024)'
                  : lang === 'sa'
                    ? 'उच्च-विभेदन IMD 0.25° ग्रिड्-वृष्टि-मानचित्रम् (4,964 कोष्ठाः, 1901–2024)'
                    : 'High-Resolution IMD 0.25° Gridded Climatology Map (4,964 Grid Cells, 1901–2024)'
              }
              subtitle="Direct 124-year aggregation of 224.8 million valid daily land observations (8.25°N–37.25°N, 68°E–97.25°E)"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(METRIC_META) as GridMetricKey[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMetric(k)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                    metric === k
                      ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)]'
                  }`}
                >
                  {METRIC_META[k].label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-[11px] font-mono text-[var(--ink-muted)]">
                <span>Hover over any 0.25° grid cell to inspect 124-yr statistics</span>
                <select
                  aria-label="Highlight IMD Region"
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                  className="rounded bg-[var(--bg-inset)] border border-[var(--border-card)] px-2 py-0.5 text-[11px] text-[var(--ink-primary)]"
                >
                  <option value="ALL">All 4,964 Cells</option>
                  {distinctRegions
                    .filter((r) => r !== 'All India')
                    .map((r) => (
                      <option key={r} value={r}>
                        Highlight: {r}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex justify-center">
                <canvas
                  ref={canvasRef}
                  width={560}
                  height={540}
                  onMouseMove={handleCanvasMove}
                  className="w-full max-w-[540px] h-auto rounded border border-[var(--border-subtle)] cursor-crosshair"
                />
              </div>

              {/* Legend Bar */}
              <div className="mt-3 flex items-center justify-between text-[10.5px] font-mono text-[var(--ink-muted)]">
                <span>Low (0 {METRIC_META[metric].unit})</span>
                <div className="flex-1 mx-3 h-2.5 rounded-full overflow-hidden flex border border-[var(--border-subtle)]">
                  {[0.05, 0.2, 0.35, 0.55, 0.75, 0.95].map((v) => (
                    <div
                      key={v}
                      className="flex-1"
                      style={{
                        backgroundColor: rampColor(
                          v,
                          metric === 'heavy_day_pct' || metric === 'peak_day_mm',
                        ),
                      }}
                    />
                  ))}
                </div>
                <span>
                  ≥ {METRIC_META[metric].maxCap} {METRIC_META[metric].unit}
                </span>
              </div>
            </div>

            {/* Hovered Grid Cell Inspector + Regional Trend Table */}
            <div className="xl:col-span-5 space-y-4">
              <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
                <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-2">
                  0.25° Grid Cell Inspector (1901–2024)
                </div>
                {hoveredCell ? (
                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2">
                      <span className="font-mono text-base font-semibold text-[#0072BC]">
                        {hoveredCell.lat.toFixed(2)}°N,{' '}
                        {hoveredCell.lon.toFixed(2)}°E
                      </span>
                      <span className="text-xs font-mono text-[var(--ink-muted)]">
                        {hoveredCell.region}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      <div className="bg-[var(--bg-inset)] rounded p-2 border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--ink-muted)]">
                          JJAS MEAN
                        </div>
                        <div className="font-semibold text-[var(--ink-primary)]">
                          {hoveredCell.est_jjas_mm.toFixed(1)} mm
                        </div>
                      </div>
                      <div className="bg-[var(--bg-inset)] rounded p-2 border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--ink-muted)]">
                          ANNUAL MEAN
                        </div>
                        <div className="font-semibold text-[var(--ink-primary)]">
                          {hoveredCell.est_ann_mm.toFixed(1)} mm
                        </div>
                      </div>
                      <div className="bg-[var(--bg-inset)] rounded p-2 border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--ink-muted)]">
                          RAINY DAYS ≥2.5mm
                        </div>
                        <div className="font-semibold text-[var(--ink-primary)]">
                          {hoveredCell.rainy_day_pct.toFixed(1)}%
                        </div>
                      </div>
                      <div className="bg-[var(--bg-inset)] rounded p-2 border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--ink-muted)]">
                          HEAVY ≥64.5mm
                        </div>
                        <div className="font-semibold text-[#B45309]">
                          {hoveredCell.heavy_day_pct.toFixed(2)}%
                        </div>
                      </div>
                      <div className="col-span-2 bg-[var(--bg-inset)] rounded p-2 border border-[var(--border-subtle)] flex justify-between">
                        <span className="text-[10px] text-[var(--ink-muted)]">
                          124-YR PEAK SINGLE DAY
                        </span>
                        <span className="font-semibold text-[#DC2626]">
                          {hoveredCell.peak_day_mm.toFixed(1)} mm
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    Move your cursor across the 0.25° India map to inspect any
                    of the 4,964 grid cells (Western Ghats, Meghalaya, Central
                    India monsoon core, Thar Desert, or Himalayan foothills).
                  </p>
                )}
              </div>

              {/* 1901–2024 Regional Climate Trends Table */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)]">
                  <h4 className="text-xs font-semibold text-[var(--ink-primary)]">
                    1901–2024 Mann–Kendall Trends (JJAS Total vs. Extreme Heavy
                    ≥64.5mm)
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse font-mono">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[10px] text-[var(--ink-muted)] uppercase">
                        <th className="text-left py-2 px-2.5">Region</th>
                        <th className="text-right py-2 px-2">JJAS/dec</th>
                        <th className="text-right py-2 px-2">Heavy p</th>
                        <th className="text-right py-2 px-2.5">Post-1950 p</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {trends.map((t) => (
                        <tr
                          key={t.region}
                          onClick={() => setTrendRegion(t.region)}
                          className={`cursor-pointer ${
                            trendRegion === t.region
                              ? 'bg-sky-50'
                              : 'hover:bg-[var(--bg-surface-hover)]'
                          }`}
                        >
                          <td className="py-1.5 px-2.5 font-sans font-medium text-[var(--ink-primary)]">
                            {t.region}
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            {t.jjas_sen_mm_per_decade > 0 ? '+' : ''}
                            {t.jjas_sen_mm_per_decade.toFixed(1)} mm
                          </td>
                          <td
                            className={`py-1.5 px-2 text-right ${
                              t.heavy_mk_p < 0.05
                                ? 'text-[#0072BC] font-semibold'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {t.heavy_mk_p.toFixed(4)}
                          </td>
                          <td
                            className={`py-1.5 px-2.5 text-right ${
                              t.heavy_post1950_mk_p < 0.05
                                ? 'text-[#DC2626] font-semibold'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {t.heavy_post1950_mk_p.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Part 2: 1901–2024 Gridded JJAS vs Heavy-Rain Trend + Solar Naksatras + 16 TK Tests */}
      {showResults && (
        <section className="space-y-6">
          {/* 124-Year Time Series Chart */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                  1901–2024 Gridded JJAS Total vs. Widespread Heavy Rain
                  (≥64.5 mm/day Extent) — {trendRegion}
                </h4>
                <p className="text-xs text-[var(--ink-muted)]">
                  While All-India total JJAS volume shows no significant trend
                  (p = 0.49), extreme heavy-rain spatial extent increases
                  significantly (All India p = 0.0007; Central India post-1950
                  p = 0.0051).
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {distinctRegions.map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => setTrendRegion(reg)}
                    className={`px-2 py-1 rounded text-[11px] font-mono border ${
                      trendRegion === reg
                        ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                        : 'bg-[var(--bg-inset)] text-[var(--ink-secondary)] border-[var(--border-card)]'
                    }`}
                  >
                    {reg}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={regionSeries}
                  margin={{ top: 10, right: 12, left: -4, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--border-subtle)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="year"
                    tick={{ fontSize: 10.5, fill: 'var(--ink-muted)' }}
                    interval={9}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 10.5, fill: 'var(--ink-muted)' }}
                    tickFormatter={(v: number) => `${v}mm`}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 10.5, fill: '#B45309' }}
                    tickFormatter={(v: number) => `${v.toFixed(1)}%`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11.5px' }} />
                  <Bar
                    yAxisId="left"
                    dataKey="jjas_mm"
                    name="JJAS Total (mm)"
                    fill="#88C8F2"
                    fillOpacity={0.7}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="heavy_obs_pct"
                    name="Heavy Rain ≥64.5mm (% obs)"
                    stroke="#D97706"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 27 Solar Naksatras across 45,291 Consecutive Days */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
            <h4 className="text-sm font-semibold text-[var(--ink-primary)] mb-0.5">
              27 Sidereal Solar Nakṣatras — 124-Year All-India Daily Climatology
              (45,291 Days, 4,964 Grid Cells)
            </h4>
            <p className="text-xs text-[var(--ink-muted)] mb-3">
              Solar nakṣatras track the Sun&apos;s annual calendar cycle (peaking
              in Punarvasu–Puṣya–Āśleṣā during July–August); this reflects the
              normal astronomical seasonal calendar rather than planetary
              anomaly skill.
            </p>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={solarNaksatras}
                  margin={{ top: 8, right: 12, left: -6, bottom: 38 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--border-subtle)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="solar_naksatra"
                    tick={{ fontSize: 9.5, fill: 'var(--ink-muted)' }}
                    angle={-42}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis
                    tick={{ fontSize: 10.5, fill: 'var(--ink-muted)' }}
                    tickFormatter={(v: number) => `${v}mm`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                    formatter={(value, name) => [
                      `${Number(value ?? 0).toFixed(2)} mm/day`,
                      String(name ?? ''),
                    ]}
                  />
                  <ReferenceLine y={0} stroke="var(--border-strong)" />
                  <Bar
                    dataKey="mean_daily_mm"
                    name="All-India Mean Daily Rain"
                    fill="#0072BC"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 16 High-Power Gridded Traditional Knowledge Falsification Tests */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                  High-Power 23.85 GB Gridded Falsification Suite (15,128 JJAS
                  Days + 124 Annual Seasons)
                </h4>
                <p className="text-xs text-[var(--ink-muted)]">
                  Circular-shift permutation (1,000–2,000 shifts preserving
                  synoptic autocorrelation) + Block Bootstrap 95% CI + global
                  BH-FDR
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', `All (${astroTests.length})`],
                    ['daily', 'Daily JJAS (10)'],
                    ['annual', 'Annual 124-Yr (6)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTestFilter(id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono border ${
                      testFilter === id
                        ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)]'
                        : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-card)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleDownloadTestsCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] text-white"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)] bg-[var(--bg-inset)]/60">
                    <th className="text-left py-2.5 px-3">Hypothesis</th>
                    <th className="text-left py-2.5 px-2">Target Metric</th>
                    <th className="text-right py-2.5 px-2">Diff (Act−Inact)</th>
                    <th className="text-right py-2.5 px-2">Block Boot 95% CI</th>
                    <th className="text-right py-2.5 px-2">Perm p</th>
                    <th className="text-right py-2.5 px-2">BH-FDR q</th>
                    <th className="text-left py-2.5 px-3">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                  {filteredAstroTests.map((t) => (
                    <tr
                      key={t.test_id}
                      className="hover:bg-[var(--bg-surface-hover)]"
                    >
                      <td className="py-2 px-3 font-sans">
                        <div className="font-medium text-[var(--ink-primary)]">
                          {t.hypothesis}
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-muted)]">
                          {t.source_basis} · Claimed: {t.claimed_direction}
                        </div>
                      </td>
                      <td className="py-2 px-2 font-sans text-[11px] text-[var(--ink-secondary)]">
                        {t.target_metric}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap font-semibold">
                        {t.diff > 0 ? '+' : ''}
                        {t.diff}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap text-[var(--ink-muted)]">
                        [{t.boot_ci_lo}, {t.boot_ci_hi}]
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        {t.perm_p.toFixed(4)}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap text-[var(--ink-muted)]">
                        {t.bh_fdr_q.toFixed(4)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded text-[10.5px] bg-amber-50 text-[#B45309] border border-amber-200">
                          {t.verdict}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <NoticeBox variant="warning">
            <strong>23.85 GB IMD 0.25° Gridded Synthesis (1901–2024):</strong>{' '}
            Across 224.8 million valid daily land observations (4,964 grid
            cells, 45,291 days), modern physical climate signals stand out
            unmistakably—including the significant rise in widespread extreme
            heavy rainfall (≥64.5 mm/day) over All India (p = 0.0007) and
            Central India post-1950 (p = 0.0051). By contrast,{' '}
            <strong>0 of 16</strong> daily lunar/weekday/nakṣatra and 124-year
            pre-monsoon classical hypotheses survive Benjamini–Hochberg FDR
            correction (all q ≥ 0.2159).
          </NoticeBox>
        </section>
      )}
    </div>
  );
}
