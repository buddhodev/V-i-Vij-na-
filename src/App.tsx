import React, { useEffect, useState } from 'react';
import { CloudRain, Menu, Moon, Sun } from 'lucide-react';
import { NAV_ITEMS, Sidebar, type PageId } from './components/Sidebar';
import { loadAllDatasets, type AppDataset } from './data/loaders';
import {
  regionName,
  t,
  type Language,
  type RegionName,
  type ThemeMode,
} from './data/translations';
import { AiModelLabPage } from './pages/AiModelLabPage';
import { DashboardPage } from './pages/DashboardPage';
import { HistoricalAnalysisPage } from './pages/HistoricalAnalysisPage';
import { InsightsReportsPage } from './pages/InsightsReportsPage';
import { MethodologyPage } from './pages/MethodologyPage';
import { MonsoonAtlasPage } from './pages/MonsoonAtlasPage';
import { TraditionalKnowledgePage } from './pages/TraditionalKnowledgePage';

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('vrsti_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors in restricted iframes
  }
  return 'dark';
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [lang, setLang] = useState<Language>('en');
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [year, setYear] = useState<number>(2002);
  const [region, setRegion] = useState<RegionName>('Northwest India');
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);

  const [dataset, setDataset] = useState<AppDataset | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('vrsti_theme', theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    loadAllDatasets()
      .then((data) => {
        if (active) setDataset(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load rainfall data.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const activeNav = NAV_ITEMS.find((item) => item.id === activePage);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex flex-col lg:flex-row">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onChangeTheme={setTheme}
        year={year}
        onChangeYear={setYear}
        region={region}
        onChangeRegion={setRegion}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <div
          style={{ backgroundColor: 'var(--bg-topbar)' }}
          className="sticky top-0 z-30 h-12 backdrop-blur-sm border-b border-[var(--border-subtle)] px-4 sm:px-8 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 -ml-1.5 rounded-md text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs font-mono text-[var(--ink-muted)] truncate">
              <span className="text-[var(--ink-secondary)] hidden sm:inline">
                {t(lang, 'app')}
              </span>
              <span className="hidden sm:inline text-[var(--ink-subtle)]">/</span>
              <span className="text-[var(--ink-primary)] font-medium truncate">
                {activeNav ? t(lang, activeNav.labelKey) : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono text-[var(--ink-muted)] tabular-nums shrink-0 whitespace-nowrap">
            <span className="hidden sm:inline">{regionName(lang, region)}</span>
            <span className="hidden sm:inline text-[var(--ink-subtle)]">·</span>
            <span className="text-[var(--accent-teal)] font-semibold">
              {year}
            </span>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={
                theme === 'dark' ? t(lang, 'theme_light') : t(lang, 'theme_dark')
              }
              title={
                theme === 'dark' ? t(lang, 'theme_light') : t(lang, 'theme_dark')
              }
              className="p-1.5 rounded-md border border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Page Container */}
        <main className="flex-1 w-full max-w-[1220px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {error ? (
            <div className="rounded-lg bg-[var(--bg-error)] border border-[var(--border-error)] p-5 text-sm text-[var(--ink-error)]">
              {error}
            </div>
          ) : !dataset ? (
            <div className="space-y-5 animate-pulse">
              <div className="h-8 w-72 bg-[var(--bg-surface)] rounded" />
              <div className="h-4 w-96 max-w-full bg-[var(--bg-surface)] rounded" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-[108px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)]"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                <div className="h-[320px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)]" />
                <div className="h-[320px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)]" />
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-[var(--ink-muted)]">
                <CloudRain className="w-4 h-4 text-[var(--accent-teal)]" />
                <span>Loading rainfall archives…</span>
              </div>
            </div>
          ) : (
            <>
              {activePage === 'dashboard' && (
                <DashboardPage
                  rainfall={dataset.rainfall}
                  rules={dataset.rules}
                  year={year}
                  region={region}
                  lang={lang}
                  theme={theme}
                  onChangeRegion={setRegion}
                />
              )}
              {activePage === 'atlas' && (
                <MonsoonAtlasPage
                  rainfall={dataset.rainfall}
                  year={year}
                  region={region}
                  lang={lang}
                  theme={theme}
                />
              )}
              {activePage === 'history' && (
                <HistoricalAnalysisPage
                  rainfall={dataset.rainfall}
                  wholeIndiaArchive={dataset.wholeIndiaArchive}
                  region={region}
                  lang={lang}
                  theme={theme}
                />
              )}
              {activePage === 'models' && (
                <AiModelLabPage
                  rainfall={dataset.rainfall}
                  scores={dataset.scores}
                  predictions={dataset.predictions}
                  region={region}
                  lang={lang}
                  theme={theme}
                />
              )}
              {activePage === 'knowledge' && (
                <TraditionalKnowledgePage rules={dataset.rules} lang={lang} />
              )}
              {activePage === 'insights' && (
                <InsightsReportsPage
                  rainfall={dataset.rainfall}
                  year={year}
                  region={region}
                  lang={lang}
                />
              )}
              {activePage === 'method' && (
                <MethodologyPage
                  lang={lang}
                  archiveCount={dataset.wholeIndiaArchive.length}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
