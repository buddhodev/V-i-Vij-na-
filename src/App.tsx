import React, { useEffect, useState } from 'react';
import { CloudRain, Menu } from 'lucide-react';
import { NAV_ITEMS, Sidebar, type PageId } from './components/Sidebar';
import { loadAllDatasets, type AppDataset } from './data/loaders';
import {
  regionName,
  t,
  type Language,
  type RegionName,
} from './data/translations';
import { AiModelLabPage } from './pages/AiModelLabPage';
import { DashboardPage } from './pages/DashboardPage';
import { DataUploadFolderPage } from './pages/DataUploadFolderPage';
import { HistoricalAnalysisPage } from './pages/HistoricalAnalysisPage';
import { InsightsReportsPage } from './pages/InsightsReportsPage';
import { MethodologyPage } from './pages/MethodologyPage';
import { MonsoonAtlasPage } from './pages/MonsoonAtlasPage';
import { ResultsPage } from './pages/ResultsPage';
import { TraditionalKnowledgePage } from './pages/TraditionalKnowledgePage';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [lang, setLang] = useState<Language>('en');
  const [year, setYear] = useState<number>(2002);
  const [region, setRegion] = useState<RegionName>('Northwest India');
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);

  const [dataset, setDataset] = useState<AppDataset | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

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
                  scores={dataset.scores}
                  ruleAudit={dataset.ruleAudit}
                  year={year}
                  region={region}
                  lang={lang}
                  onChangeRegion={setRegion}
                />
              )}
              {activePage === 'atlas' && (
                <MonsoonAtlasPage
                  rainfall={dataset.rainfall}
                  imdGriddedAudit={dataset.imdGriddedAudit}
                  imdGriddedRegionalAnnual={dataset.imdGriddedRegionalAnnual}
                  imdGriddedCells={dataset.imdGriddedCells}
                  imdGriddedTrends={dataset.imdGriddedTrends}
                  imdGriddedSolarNaksatras={dataset.imdGriddedSolarNaksatras}
                  imdGriddedAstroTests={dataset.imdGriddedAstroTests}
                  year={year}
                  region={region}
                  lang={lang}
                />
              )}
              {activePage === 'history' && (
                <HistoricalAnalysisPage
                  rainfall={dataset.rainfall}
                  wholeIndiaArchive={dataset.wholeIndiaArchive}
                  iitmExtended={dataset.iitmExtended}
                  iitmStations={dataset.iitmStations}
                  indoreStationAudit={dataset.indoreStationAudit}
                  indoreAnnualSummary={dataset.indoreAnnualSummary}
                  indoreDailyComposite={dataset.indoreDailyComposite}
                  paleoFileAudit={dataset.paleoFileAudit}
                  paleoSahiyaSeries={dataset.paleoSahiyaSeries}
                  paleoMawmluhSeries={dataset.paleoMawmluhSeries}
                  paleoCalibration={dataset.paleoCalibration}
                  paleoFormulaGEpochs={dataset.paleoFormulaGEpochs}
                  imdKeralaOnset={dataset.imdKeralaOnset}
                  imdLrfAnnual={dataset.imdLrfAnnual}
                  imdLrfBenchmark={dataset.imdLrfBenchmark}
                  imdRegionalTargets={dataset.imdRegionalTargets}
                  imdOnsetVerification={dataset.imdOnsetVerification}
                  imdResidualCorrection={dataset.imdResidualCorrection}
                  region={region}
                  lang={lang}
                />
              )}
              {activePage === 'models' && (
                <AiModelLabPage
                  rainfall={dataset.rainfall}
                  scores={dataset.scores}
                  predictions={dataset.predictions}
                  astroFeatures={dataset.astroFeatures}
                  rollingCv={dataset.rollingCv}
                  holdout8020={dataset.holdout8020}
                  residualsAcf={dataset.residualsAcf}
                  blockBootstrapRules={dataset.blockBootstrapRules}
                  imdLrfAnnual={dataset.imdLrfAnnual}
                  imdLrfBenchmark={dataset.imdLrfBenchmark}
                  imdOnsetVerification={dataset.imdOnsetVerification}
                  imdResidualCorrection={dataset.imdResidualCorrection}
                  climateDriversAnnual={dataset.climateDriversAnnual}
                  climateDriverCorrs={dataset.climateDriverCorrs}
                  climatePhysicalAblation={dataset.climatePhysicalAblation}
                  climatePartialCorrTk={dataset.climatePartialCorrTk}
                  region={region}
                  lang={lang}
                />
              )}
              {activePage === 'results' && (
                <ResultsPage
                  rainfall={dataset.rainfall}
                  modelClassification={dataset.modelClassification}
                  ruleClassification={dataset.ruleClassification}
                  statisticalAssociations={dataset.statisticalAssociations}
                  laggedCorrelations={dataset.laggedCorrelations}
                  jyotisaRuleReport={dataset.jyotisaRuleReport}
                  jyotisaSensitivity={dataset.jyotisaSensitivity}
                  jyotisaPrecession={dataset.jyotisaPrecession}
                  jyotisaMulticatHss={dataset.jyotisaMulticatHss}
                  jyotisaExtendedReport={dataset.jyotisaExtendedReport}
                  jyotisaExtendedSensitivity={dataset.jyotisaExtendedSensitivity}
                  iitmExtendedCount={dataset.iitmExtended.length}
                  iitmStationCount={dataset.iitmStations.length}
                  indoreStationAudit={dataset.indoreStationAudit}
                  indoreAnnualSummary={dataset.indoreAnnualSummary}
                  indoreDailyAstroTests={dataset.indoreDailyAstroTests}
                  indoreSolarNaksatras={dataset.indoreSolarNaksatras}
                  paleoFileAudit={dataset.paleoFileAudit}
                  paleoSahiyaSeries={dataset.paleoSahiyaSeries}
                  paleoMawmluhSeries={dataset.paleoMawmluhSeries}
                  paleoCalibration={dataset.paleoCalibration}
                  paleoFormulaGEpochs={dataset.paleoFormulaGEpochs}
                  paleoPreinstAstroTests={dataset.paleoPreinstAstroTests}
                  imdKeralaOnset={dataset.imdKeralaOnset}
                  imdLrfAnnual={dataset.imdLrfAnnual}
                  imdLrfBenchmark={dataset.imdLrfBenchmark}
                  imdRegionalTargets={dataset.imdRegionalTargets}
                  imdOnsetVerification={dataset.imdOnsetVerification}
                  imdResidualCorrection={dataset.imdResidualCorrection}
                  imdGriddedAudit={dataset.imdGriddedAudit}
                  imdGriddedRegionalAnnual={dataset.imdGriddedRegionalAnnual}
                  imdGriddedCells={dataset.imdGriddedCells}
                  imdGriddedTrends={dataset.imdGriddedTrends}
                  imdGriddedSolarNaksatras={dataset.imdGriddedSolarNaksatras}
                  imdGriddedAstroTests={dataset.imdGriddedAstroTests}
                  climateDriversAnnual={dataset.climateDriversAnnual}
                  climateDriverCorrs={dataset.climateDriverCorrs}
                  climatePhysicalAblation={dataset.climatePhysicalAblation}
                  climatePartialCorrTk={dataset.climatePartialCorrTk}
                  totalCatalogRules={dataset.rules.length}
                  region={region}
                  lang={lang}
                />
              )}
              {activePage === 'knowledge' && (
                <TraditionalKnowledgePage
                  rules={dataset.rules}
                  editorialNotes={dataset.editorialNotes}
                  ruleAudit={dataset.ruleAudit}
                  blockBootstrapRules={dataset.blockBootstrapRules}
                  lang={lang}
                />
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
                  ruleCount={dataset.rules.length}
                  extendedCount={dataset.iitmExtended.length}
                  stationCount={dataset.iitmStations.length}
                  indoreCompositeDays={dataset.indoreDailyComposite.length}
                  indoreActiveStations={
                    dataset.indoreStationAudit.filter((s) => s.n_days > 0).length
                  }
                  paleoFileCount={dataset.paleoFileAudit.length}
                  paleoSahiyaPoints={dataset.paleoSahiyaSeries.length}
                  paleoMawmluhPoints={dataset.paleoMawmluhSeries.length}
                  imdOnsetYears={dataset.imdKeralaOnset.length}
                  imdLrfYears={dataset.imdLrfAnnual.length}
                />
              )}
              {activePage === 'gridded' && (
                <DataUploadFolderPage lang={lang} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
