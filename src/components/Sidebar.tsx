import React from 'react';
import {
  BookOpen,
  Cpu,
  FileText,
  FlaskConical,
  LayoutDashboard,
  LineChart,
  Map as MapIcon,
  Minus,
  Moon,
  Plus,
  Sun,
  X,
} from 'lucide-react';
import {
  REGIONS,
  regionName,
  t,
  type Language,
  type RegionName,
  type ThemeMode,
} from '../data/translations';

export type PageId =
  | 'dashboard'
  | 'atlas'
  | 'history'
  | 'models'
  | 'knowledge'
  | 'insights'
  | 'method';

export const NAV_ITEMS: {
  id: PageId;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', labelKey: 'dashboard', icon: LayoutDashboard },
  { id: 'atlas', labelKey: 'atlas', icon: MapIcon },
  { id: 'history', labelKey: 'history', icon: LineChart },
  { id: 'models', labelKey: 'models', icon: Cpu },
  { id: 'knowledge', labelKey: 'knowledge', icon: BookOpen },
  { id: 'insights', labelKey: 'insights', icon: FileText },
  { id: 'method', labelKey: 'method', icon: FlaskConical },
];

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  year: number;
  onChangeYear: (year: number) => void;
  region: RegionName;
  onChangeRegion: (region: RegionName) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activePage,
  onSelectPage,
  lang,
  onChangeLang,
  theme,
  onChangeTheme,
  year,
  onChangeYear,
  region,
  onChangeRegion,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const clampYear = (y: number) => Math.min(2016, Math.max(1871, y));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)]">
      {/* Brand header */}
      <div className="px-5 pt-5 pb-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 mt-0.5 rounded-lg bg-white border border-[var(--border-strong)] p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
              <img
                src="/assets/aistudio/image__1__cea27b55.png"
                alt="Vṛṣṭi-Vijñāna MISRI logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[16px] font-bold tracking-tight text-[var(--ink-primary)] truncate">
                  {t(lang, 'app')}
                </span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold tracking-[0.08em] uppercase bg-[var(--bg-surface-active)] text-[var(--accent-teal)] border border-[var(--border-strong)] shrink-0">
                  MISRI
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--ink-muted)] leading-snug">
                {t(lang, 'tagline')}
              </div>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-[var(--ink-muted)] leading-snug">
            {t(lang, 'hackathon')}
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation links */}
      <nav
        aria-label={t(lang, 'sidebar')}
        className="px-3 py-3 space-y-0.5 border-b border-[var(--border-subtle)]"
      >
        <div className="px-2.5 pb-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--ink-subtle)]">
          {t(lang, 'sidebar')}
        </div>
        {NAV_ITEMS.map(({ id, labelKey, icon: Icon }) => {
          const isActive = activePage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectPage(id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13.5px] font-medium transition-colors text-left whitespace-nowrap ${
                isActive
                  ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)] border border-[var(--border-strong)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)] border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive
                    ? 'text-[var(--accent-teal)]'
                    : 'text-[var(--ink-subtle)]'
                }`}
              />
              <span className="truncate">{t(lang, labelKey)}</span>
            </button>
          );
        })}
      </nav>

      {/* Global shared controls */}
      <div className="px-5 py-4 space-y-4 flex-1 overflow-y-auto">
        {/* Trilingual language selector */}
        <div>
          <span className="block text-[11px] font-mono uppercase tracking-[0.11em] text-[var(--ink-muted)] mb-2">
            {t(lang, 'language')}
          </span>
          <div
            role="group"
            aria-label={t(lang, 'language')}
            className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)]"
          >
            {(
              [
                ['en', 'EN'],
                ['hi', 'हिन्दी'],
                ['sa', 'संस्कृतम्'],
              ] as [Language, string][]
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLang(code)}
                className={`py-1.5 px-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                  lang === code
                    ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)] border border-[var(--border-strong)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Dark / Light theme toggle */}
        <div>
          <span className="block text-[11px] font-mono uppercase tracking-[0.11em] text-[var(--ink-muted)] mb-2">
            {t(lang, 'theme')}
          </span>
          <div
            role="group"
            aria-label={t(lang, 'theme')}
            className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)]"
          >
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                theme === 'dark'
                  ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)] border border-[var(--border-strong)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-transparent'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>{t(lang, 'theme_dark')}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                theme === 'light'
                  ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)] border border-[var(--border-strong)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-transparent'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>{t(lang, 'theme_light')}</span>
            </button>
          </div>
        </div>

        {/* Historical year control */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="global-year-slider"
              className="text-[11px] font-mono uppercase tracking-[0.11em] text-[var(--ink-muted)]"
            >
              {t(lang, 'year')}
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeYear(clampYear(year - 1))}
                disabled={year <= 1871}
                aria-label="Previous year"
                className="w-6 h-6 rounded bg-[var(--bg-surface)] border border-[var(--border-card)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] disabled:opacity-40"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--accent-teal)] min-w-[44px] text-center">
                {year}
              </span>
              <button
                type="button"
                onClick={() => onChangeYear(clampYear(year + 1))}
                disabled={year >= 2016}
                aria-label="Next year"
                className="w-6 h-6 rounded bg-[var(--bg-surface)] border border-[var(--border-card)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] disabled:opacity-40"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
          <input
            id="global-year-slider"
            type="range"
            min={1871}
            max={2016}
            step={1}
            value={year}
            onChange={(e) => onChangeYear(Number(e.target.value))}
            className="w-full telemetry-slider"
          />
          <div className="flex justify-between mt-1 text-[10px] font-mono text-[var(--ink-subtle)] tabular-nums">
            <span>1871</span>
            <span>1943</span>
            <span>2016</span>
          </div>
        </div>

        {/* Rainfall region selector */}
        <div>
          <label
            htmlFor="global-region-select"
            className="block text-[11px] font-mono uppercase tracking-[0.11em] text-[var(--ink-muted)] mb-2"
          >
            {t(lang, 'region')}
          </label>
          <select
            id="global-region-select"
            value={region}
            onChange={(e) => onChangeRegion(e.target.value as RegionName)}
            className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)] transition-colors"
          >
            {REGIONS.map((r) => (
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
      </div>

      {/* Scientific disclaimer footer */}
      <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]">
        <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
          {t(lang, 'disclaimer')}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[276px] shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[284px] max-w-[85vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
