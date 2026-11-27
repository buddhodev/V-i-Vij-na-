import React from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import {
  riskName,
  t,
  type Language,
  type RainfallClass,
  type ThemeMode,
} from '../data/translations';

export function getPalette(theme: ThemeMode) {
  if (theme === 'light') {
    return {
      bg: '#F4F7FA',
      surface: '#FFFFFF',
      border: '#D5E0EA',
      grid: '#E2E8F0',
      axisLine: '#CBD5E1',
      axisTick: '#486375',
      ink: '#0F2433',
      inkMuted: '#486375',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#CBD5E1',
      cursorFill: '#E2E8F0',
      teal: '#0D9488',
      blue: '#2563EB',
      red: '#DC2626',
      amber: '#B45309',
      nonMonsoonBar: '#94A3B8',
      neutralBar: '#64748B',
      observedLine: '#0F2433',
      climatologyLine: '#64748B',
      mapLand: '#E2EDF3',
      mapStroke: '#5E8A9E',
      mapGraticule: '#D7E4EC',
      mapHalo: '#FFFFFF',
      mapLabel: '#1E3A4C',
      mapLabelActive: '#0F2433',
      mapRing: '#0F2433',
    };
  }
  return {
    bg: '#06141F',
    surface: '#0D2434',
    border: '#1B3E52',
    grid: '#17374A',
    axisLine: '#1E465C',
    axisTick: '#8FB2C1',
    ink: '#EDF7F5',
    inkMuted: '#97B9C6',
    tooltipBg: '#071926',
    tooltipBorder: '#28566E',
    cursorFill: '#143549',
    teal: '#28D7B3',
    blue: '#5AB9F6',
    red: '#FF777B',
    amber: '#F5C46A',
    nonMonsoonBar: '#2B5972',
    neutralBar: '#3C6E8A',
    observedLine: '#EDF7F5',
    climatologyLine: '#9FB8C5',
    mapLand: '#15374A',
    mapStroke: '#4D9097',
    mapGraticule: '#133143',
    mapHalo: '#091D2B',
    mapLabel: '#CBE3EC',
    mapLabelActive: '#FFFFFF',
    mapRing: '#E7FAFF',
  };
}

export function anomalyColor(anomalyPct: number, theme: ThemeMode = 'dark'): string {
  const p = getPalette(theme);
  if (anomalyPct < -10) return p.red;
  if (anomalyPct > 10) return p.blue;
  return p.teal;
}

export function anomalyTextClass(anomalyPct: number): string {
  if (anomalyPct < -10) return 'text-[var(--accent-red)]';
  if (anomalyPct > 10) return 'text-[var(--accent-blue)]';
  return 'text-[var(--accent-teal)]';
}

export function RiskIndicator({
  rainfallClass,
  lang,
}: {
  rainfallClass: RainfallClass;
  lang: Language;
}) {
  const glyph =
    rainfallClass === 'Below normal'
      ? '▼'
      : rainfallClass === 'Above normal'
        ? '▲'
        : '●';
  const colorCls =
    rainfallClass === 'Below normal'
      ? 'text-[var(--accent-red)]'
      : rainfallClass === 'Above normal'
        ? 'text-[var(--accent-blue)]'
        : 'text-[var(--accent-teal)]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${colorCls}`}
    >
      <span aria-hidden="true" className="text-[10px]">
        {glyph}
      </span>
      <span>{riskName(lang, rainfallClass)}</span>
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  metaItems,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  metaItems?: string[];
}) {
  return (
    <header className="pb-6 mb-6 border-b border-[var(--border-card)]">
      {eyebrow && (
        <p className="text-[11px] font-mono font-semibold tracking-[0.16em] uppercase text-[var(--accent-teal)] mb-2">
          {eyebrow}
        </p>
      )}
      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink-primary)] leading-tight">
        {title}
      </h1>
      {description && (
        <p className="mt-2.5 text-sm sm:text-[15px] text-[var(--ink-secondary)] max-w-3xl leading-relaxed">
          {description}
        </p>
      )}
      {metaItems && metaItems.length > 0 && (
        <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-[var(--ink-muted)]">
          {metaItems.map((item, idx) => (
            <React.Fragment key={item}>
              {idx > 0 && (
                <span aria-hidden="true" className="text-[var(--ink-subtle)]">
                  ·
                </span>
              )}
              <span>{item}</span>
            </React.Fragment>
          ))}
        </div>
      )}
    </header>
  );
}

export function KpiCard({
  label,
  value,
  unit,
  footnote,
  tone = 'default',
}: {
  label: string;
  value: string;
  unit?: string;
  footnote?: React.ReactNode;
  tone?: 'default' | 'teal' | 'blue' | 'red' | 'amber';
}) {
  const valueTone =
    tone === 'teal'
      ? 'text-[var(--accent-teal)]'
      : tone === 'blue'
        ? 'text-[var(--accent-blue)]'
        : tone === 'red'
          ? 'text-[var(--accent-red)]'
          : tone === 'amber'
            ? 'text-[var(--accent-amber)]'
            : 'text-[var(--ink-primary)]';

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg px-4 py-4 flex flex-col justify-between min-h-[108px]">
      <div className="text-[11px] font-mono uppercase tracking-[0.11em] text-[var(--ink-muted)]">
        {label}
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span
          className={`text-2xl sm:text-[26px] font-mono font-semibold tabular-nums tracking-tight leading-none ${valueTone}`}
        >
          {value}
        </span>
        {unit && (
          <span className="text-xs font-mono text-[var(--ink-muted)] uppercase">
            {unit}
          </span>
        )}
      </div>
      {footnote && (
        <div className="mt-2.5 text-xs text-[var(--ink-secondary)] leading-snug">
          {footnote}
        </div>
      )}
    </div>
  );
}

export function SectionHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight text-[var(--ink-primary)]">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function NoticeBox({
  variant = 'info',
  children,
}: {
  variant?: 'info' | 'warning';
  children: React.ReactNode;
}) {
  const isWarning = variant === 'warning';
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm leading-relaxed ${
        isWarning
          ? 'bg-[var(--bg-warning)] border-[var(--border-warning)] text-[var(--ink-warning)]'
          : 'bg-[var(--bg-info)] border-[var(--border-info)] text-[var(--ink-body)]'
      }`}
    >
      {isWarning ? (
        <AlertTriangle className="w-4 h-4 text-[var(--accent-amber)] shrink-0 mt-0.5" />
      ) : (
        <Info className="w-4 h-4 text-[var(--accent-blue)] shrink-0 mt-0.5" />
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Footnote({
  lang,
  extra,
}: {
  lang: Language;
  extra?: string;
}) {
  return (
    <footer className="mt-8 pt-4 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-muted)] space-y-1 leading-relaxed">
      {extra && <p>{extra}</p>}
      <p>
        {t(lang, 'disclaimer')} · {t(lang, 'measurement')}
      </p>
    </footer>
  );
}
