import React, { useMemo, useState } from 'react';
import {
  INDIA_OUTLINE_RINGS,
  LABEL_ANCHORS,
  MAP_BOUNDS,
} from '../data/indiaOutline';
import type { RainfallRecord } from '../data/loaders';
import {
  regionName,
  riskName,
  t,
  type Language,
  type RegionName,
  type ThemeMode,
} from '../data/translations';
import { anomalyColor, getPalette } from './UiPrimitives';

type AnchorRegion = Exclude<RegionName, 'All India'>;

const SVG_W = 540;
const SVG_H = 536;
const PAD = 24;

function project(lon: number, lat: number): [number, number] {
  const xNorm =
    (lon - MAP_BOUNDS.minLon) / (MAP_BOUNDS.maxLon - MAP_BOUNDS.minLon);
  const yNorm =
    (MAP_BOUNDS.maxLat - lat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat);
  return [PAD + xNorm * (SVG_W - PAD * 2), PAD + yNorm * (SVG_H - PAD * 2)];
}

export function IndiaReferenceMap({
  rainfall,
  year,
  selectedRegion,
  onSelectRegion,
  lang,
  theme,
}: {
  rainfall: RainfallRecord[];
  year: number;
  selectedRegion: AnchorRegion;
  onSelectRegion: (region: AnchorRegion) => void;
  lang: Language;
  theme: ThemeMode;
}) {
  const [hoveredRegion, setHoveredRegion] = useState<AnchorRegion | null>(null);
  const p = getPalette(theme);

  const polygonPaths = useMemo(() => {
    return INDIA_OUTLINE_RINGS.map((ring) => {
      const pts = ring.map(([lon, lat]) => {
        const [x, y] = project(lon, lat);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      return `M ${pts.join(' L ')} Z`;
    });
  }, []);

  const rowByRegion = useMemo(() => {
    const map = new Map<AnchorRegion, RainfallRecord>();
    for (const r of rainfall) {
      if (r.year === year && r.region !== 'All India') {
        map.set(r.region as AnchorRegion, r);
      }
    }
    return map;
  }, [rainfall, year]);

  const activeRegion = hoveredRegion ?? selectedRegion;
  const activeRow = rowByRegion.get(activeRegion);

  const lonGrid = [70, 75, 80, 85, 90, 95];
  const latGrid = [10, 15, 20, 25, 30, 35];

  const clickHint =
    lang === 'hi'
      ? 'चयन के लिए संकेतक पर क्लिक करें'
      : lang === 'sa'
        ? 'चयनार्थं चिह्ने स्पृशत'
        : 'Click any marker to inspect';

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[var(--border-subtle)] text-xs font-mono">
        {activeRow ? (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums">
            <span className="text-[var(--ink-primary)] font-semibold">
              {regionName(lang, activeRegion)}
            </span>
            <span className="text-[var(--ink-subtle)]">·</span>
            <span className="text-[var(--ink-secondary)]">
              {activeRow.JJAS.toFixed(1)} mm
            </span>
            <span className="text-[var(--ink-subtle)]">·</span>
            <span
              style={{ color: anomalyColor(activeRow.anomaly_pct, theme) }}
              className="font-semibold"
            >
              {activeRow.anomaly_pct >= 0 ? '+' : ''}
              {activeRow.anomaly_pct.toFixed(1)}%
            </span>
            <span className="text-[var(--ink-subtle)]">·</span>
            <span className="text-[var(--ink-secondary)]">
              {riskName(lang, activeRow.rainfall_class)}
            </span>
          </div>
        ) : (
          <span className="text-[var(--ink-muted)]">{year}</span>
        )}
        <span className="text-[10.5px] text-[var(--ink-subtle)]">
          {clickHint}
        </span>
      </div>

      <div className="relative w-full max-w-[540px] mx-auto">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          role="img"
          aria-label={t(lang, 'atlas_title')}
          className="w-full h-auto select-none cursor-crosshair"
        >
          {lonGrid.map((lon) => {
            const [x] = project(lon, MAP_BOUNDS.minLat);
            return (
              <g key={`lon-${lon}`}>
                <line
                  x1={x}
                  y1={PAD}
                  x2={x}
                  y2={SVG_H - PAD}
                  stroke={p.mapGraticule}
                  strokeWidth={1}
                  strokeDasharray="2 4"
                />
                <text
                  x={x}
                  y={SVG_H - 6}
                  textAnchor="middle"
                  fill={p.axisTick}
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                >
                  {lon}°E
                </text>
              </g>
            );
          })}
          {latGrid.map((lat) => {
            const [, y] = project(MAP_BOUNDS.minLon, lat);
            return (
              <g key={`lat-${lat}`}>
                <line
                  x1={PAD}
                  y1={y}
                  x2={SVG_W - PAD}
                  y2={y}
                  stroke={p.mapGraticule}
                  strokeWidth={1}
                  strokeDasharray="2 4"
                />
                <text
                  x={4}
                  y={y + 3}
                  textAnchor="start"
                  fill={p.axisTick}
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                >
                  {lat}°N
                </text>
              </g>
            );
          })}

          {polygonPaths.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill={p.mapLand}
              stroke={p.mapStroke}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
          ))}

          {(Object.entries(LABEL_ANCHORS) as [AnchorRegion, [number, number]][]).map(
            ([region, [lon, lat]]) => {
              const row = rowByRegion.get(region);
              if (!row) return null;
              const [cx, cy] = project(lon, lat);
              const color = anomalyColor(row.anomaly_pct, theme);
              const isSelected = region === selectedRegion;
              const isHovered = region === hoveredRegion;
              const radius = isSelected ? 11.5 : isHovered ? 9.5 : 8;

              const labelOffsetY =
                region === 'West Central India' ? 22 : -16;

              return (
                <g
                  key={region}
                  onClick={() => onSelectRegion(region)}
                  onMouseEnter={() => setHoveredRegion(region)}
                  onMouseLeave={() => setHoveredRegion(null)}
                  className="cursor-pointer"
                >
                  {isSelected && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={17}
                      fill="none"
                      stroke={p.mapRing}
                      strokeOpacity={0.6}
                      strokeWidth={1.5}
                      strokeDasharray="3 3"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill={color}
                    stroke={isSelected ? p.mapRing : p.surface}
                    strokeWidth={isSelected ? 2.2 : 1.5}
                  />
                  <text
                    x={cx}
                    y={cy + labelOffsetY}
                    textAnchor="middle"
                    fill={isSelected ? p.mapLabelActive : p.mapLabel}
                    fontSize={isSelected ? '11.5' : '10.2'}
                    fontWeight={isSelected ? 700 : 500}
                    style={{
                      paintOrder: 'stroke',
                      stroke: p.mapHalo,
                      strokeWidth: '3.2px',
                      strokeLinejoin: 'round',
                    }}
                  >
                    {regionName(lang, region)}
                  </text>
                  <text
                    x={cx}
                    y={cy + labelOffsetY + 13}
                    textAnchor="middle"
                    fill={color}
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                    fontWeight={600}
                    style={{
                      paintOrder: 'stroke',
                      stroke: p.mapHalo,
                      strokeWidth: '3px',
                      strokeLinejoin: 'round',
                    }}
                  >
                    {row.anomaly_pct >= 0 ? '+' : ''}
                    {row.anomaly_pct.toFixed(1)}%
                  </text>
                </g>
              );
            },
          )}
        </svg>
      </div>

      <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-[var(--ink-muted)]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[var(--accent-red)]">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-red)]" />
            &lt; -10% ({t(lang, 'below')})
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--accent-teal)]">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-teal)]" />
            -10%..+10% ({t(lang, 'near')})
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--accent-blue)]">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-blue)]" />
            &gt; +10% ({t(lang, 'above')})
          </span>
        </div>
        <span className="text-[var(--ink-subtle)]">India reference outline</span>
      </div>
    </div>
  );
}
