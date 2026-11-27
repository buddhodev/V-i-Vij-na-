import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  CoefficientBars,
  getModelSeriesColors,
  HindcastChart,
  ModelMaeChart,
} from '../components/Charts';
import {
  Footnote,
  KpiCard,
  NoticeBox,
  PageHeader,
  RiskIndicator,
  SectionHeading,
} from '../components/UiPrimitives';
import type {
  HoldoutPrediction,
  RainfallRecord,
  RegionModelScore,
} from '../data/loaders';
import {
  computeRidgeCoefficients,
  computeValidationErrorBand,
} from '../data/mlMath';
import { downloadTextFile, toCsvString } from '../data/reports';
import {
  MODELS,
  regionName,
  t,
  type Language,
  type ModelName,
  type RegionName,
  type ThemeMode,
} from '../data/translations';

export function AiModelLabPage({
  rainfall,
  scores,
  predictions,
  region,
  lang,
  theme,
}: {
  rainfall: RainfallRecord[];
  scores: RegionModelScore[];
  predictions: HoldoutPrediction[];
  region: RegionName;
  lang: Language;
  theme: ThemeMode;
}) {
  const [selectedModels, setSelectedModels] = useState<ModelName[]>([
    'Climatology',
    'Ridge ML',
    'Random Forest ML',
  ]);
  const [inspectYear, setInspectYear] = useState<number>(2002);
  const [inspectMethod, setInspectMethod] = useState<ModelName>('Ridge ML');

  const modelColors = getModelSeriesColors(theme);

  const regionScores = useMemo(
    () =>
      scores
        .filter((s) => s.region === region)
        .sort((a, b) => a.mae_mm - b.mae_mm),
    [scores, region],
  );

  const regionPreds = useMemo(
    () => predictions.filter((p) => p.region === region),
    [predictions, region],
  );

  const bestScore = regionScores[0];

  const inspectedRow = useMemo(
    () =>
      regionPreds.find(
        (p) => p.year === inspectYear && p.model === inspectMethod,
      ),
    [regionPreds, inspectYear, inspectMethod],
  );

  const ridgeCoefficients = useMemo(
    () => computeRidgeCoefficients(rainfall, region),
    [rainfall, region],
  );

  const errorBandMm = useMemo(
    () => computeValidationErrorBand(rainfall, region, inspectMethod),
    [rainfall, region, inspectMethod],
  );

  const toggleModel = (model: ModelName) => {
    setSelectedModels((prev) =>
      prev.includes(model)
        ? prev.filter((m) => m !== model)
        : [...prev, model],
    );
  };

  const handleDownloadCsv = () => {
    const headers = [
      'region',
      'year',
      'model',
      'observed_mm',
      'predicted_mm',
      'observed_anomaly_pct',
      'predicted_anomaly_pct',
      'actual_class',
      'predicted_class',
      'reference_mm',
    ];
    const csv = toCsvString(
      headers,
      regionPreds.map((p) => ({ ...p })),
    );
    const slug = region.toLowerCase().replace(/\s+/g, '_');
    downloadTextFile(
      csv,
      `model_holdout_${slug}.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  return (
    <div>
      <PageHeader
        title={t(lang, 'models')}
        description={t(lang, 'model_desc')}
        metaItems={[regionName(lang, region), t(lang, 'holdout')]}
      />

      {/* Top 3 KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mb-6">
        <KpiCard
          label={t(lang, 'best_model')}
          value={bestScore ? bestScore.mae_mm.toFixed(2) : '—'}
          unit="mm"
          footnote={bestScore?.model ?? '—'}
          tone="teal"
        />
        <KpiCard label={t(lang, 'test_years')} value="21" footnote="1996–2016" />
        <KpiCard
          label={t(lang, 'forecast_cutoff')}
          value={t(lang, 'cutoff_value')}
          footnote={t(lang, 'historical')}
        />
      </div>

      {/* MAE Chart + Full Metrics Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <section className="xl:col-span-5">
          <SectionHeading title={t(lang, 'model_comparison')} />
          <ModelMaeChart scores={regionScores} theme={theme} />
        </section>

        <section className="xl:col-span-7 flex flex-col justify-between gap-4">
          <div>
            <SectionHeading
              title={`${t(lang, 'model_comparison')} · MAE / RMSE / F1`}
            />
            <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                      <th className="py-2.5 px-3.5 font-medium">Model</th>
                      <th className="py-2.5 px-3.5 font-medium text-right">
                        MAE (mm)
                      </th>
                      <th className="py-2.5 px-3.5 font-medium text-right">
                        RMSE (mm)
                      </th>
                      <th className="py-2.5 px-3.5 font-medium text-right">
                        Balanced accuracy
                      </th>
                      <th className="py-2.5 px-3.5 font-medium text-right">
                        Macro-F1
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {regionScores.map((s, idx) => (
                      <tr
                        key={s.model}
                        className={
                          idx === 0
                            ? 'bg-[var(--bg-surface-active)]'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                        }
                      >
                        <td className="py-2.5 px-3.5 font-medium text-[var(--ink-primary)]">
                          {s.model}
                        </td>
                        <td
                          className={`py-2.5 px-3.5 text-right font-mono tabular-nums ${
                            idx === 0
                              ? 'text-[var(--accent-teal)] font-semibold'
                              : 'text-[var(--ink-body)]'
                          }`}
                        >
                          {s.mae_mm.toFixed(3)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[var(--ink-body)]">
                          {s.rmse_mm.toFixed(3)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[var(--ink-body)]">
                          {s.balanced_accuracy.toFixed(4)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[var(--ink-body)]">
                          {s.macro_f1.toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <NoticeBox variant="info">{t(lang, 'baseline_note')}</NoticeBox>
        </section>
      </div>

      {/* Observed vs Historical Hindcast Plot */}
      <section className="mb-6">
        <SectionHeading
          title={t(lang, 'hindcast_plot')}
          subtitle="1996–2016"
          action={
            <div className="flex flex-wrap items-center gap-1.5">
              {MODELS.map((m) => {
                const active = selectedModels.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleModel(m)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: active
                          ? modelColors[m]
                          : 'var(--ink-subtle)',
                      }}
                    />
                    <span>{m}</span>
                  </button>
                );
              })}
            </div>
          }
        />
        <HindcastChart
          predictions={regionPreds}
          selectedModels={selectedModels}
          lang={lang}
          theme={theme}
        />
      </section>

      {/* Individual Hindcast Inspector + Ridge Coefficients */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <section className="xl:col-span-5 space-y-4">
          <SectionHeading title={t(lang, 'inspect')} />

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="inspect-year-slider"
                  className="text-xs font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)]"
                >
                  {t(lang, 'year')}
                </label>
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--accent-teal)]">
                  {inspectYear}
                </span>
              </div>
              <input
                id="inspect-year-slider"
                type="range"
                min={1996}
                max={2016}
                step={1}
                value={inspectYear}
                onChange={(e) => setInspectYear(Number(e.target.value))}
                className="w-full telemetry-slider"
              />
              <div className="flex justify-between mt-1 text-[10px] font-mono text-[var(--ink-subtle)]">
                <span>1996</span>
                <span>2006</span>
                <span>2016</span>
              </div>
            </div>

            <div>
              <label
                htmlFor="inspect-method-select"
                className="block text-xs font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-1.5"
              >
                {t(lang, 'chosen_model')}
              </label>
              <select
                id="inspect-method-select"
                value={inspectMethod}
                onChange={(e) => setInspectMethod(e.target.value as ModelName)}
                className="w-full rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
              >
                {MODELS.map((m) => (
                  <option
                    key={m}
                    value={m}
                    className="bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                  >
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {inspectedRow && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3.5">
              <KpiCard
                label={t(lang, 'predicted')}
                value={inspectedRow.predicted_mm.toFixed(1)}
                unit="mm"
                footnote={`${t(lang, 'actual')}: ${inspectedRow.observed_mm.toFixed(1)} mm`}
              />
              <KpiCard
                label={t(lang, 'model_class')}
                value={
                  inspectedRow.predicted_anomaly_pct >= 0
                    ? `+${inspectedRow.predicted_anomaly_pct.toFixed(1)}%`
                    : `${inspectedRow.predicted_anomaly_pct.toFixed(1)}%`
                }
                footnote={
                  <div className="flex items-center justify-between gap-2">
                    <RiskIndicator
                      rainfallClass={inspectedRow.predicted_class}
                      lang={lang}
                    />
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      {t(lang, 'historic_only')}
                    </span>
                  </div>
                }
              />
            </div>
          )}

          {errorBandMm !== null && (
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed font-mono">
              {lang === 'hi'
                ? `1981–1995 परीक्षण में पूर्ण त्रुटि का 80वाँ प्रतिशतक ±${errorBandMm.toFixed(1)} मिमी; इसे विश्वसनीय पूर्वानुमान-अंतराल न मानें।`
                : lang === 'sa'
                  ? `1981–1995 पूर्वपरीक्षणे निरपेक्षत्रुट्याः ८०-तमः प्रतिशतकः ±${errorBandMm.toFixed(1)} मिमी; एतत् प्रमाणित-पूर्वानुमान-अन्तरालं न मन्यताम्।`
                  : `Pre-holdout 1981–1995 absolute-error 80th percentile: ±${errorBandMm.toFixed(1)} mm; not a calibrated prediction interval.`}
            </p>
          )}
        </section>

        <section className="xl:col-span-7">
          <SectionHeading
            title={t(lang, 'ridge_coeff')}
            subtitle={`1874–1995 · ${t(lang, 'coef_unit')}`}
          />
          <CoefficientBars
            coefficients={ridgeCoefficients}
            lang={lang}
            theme={theme}
          />
          <p className="mt-2.5 text-xs text-[var(--ink-muted)] leading-relaxed">
            {t(lang, 'ridge_note')}
          </p>
        </section>
      </div>

      {/* Missing Climate Drivers Warning */}
      <div className="mb-5">
        <NoticeBox variant="warning">{t(lang, 'missing_climate')}</NoticeBox>
      </div>

      {/* Download Holdout CSV */}
      <div>
        <button
          type="button"
          onClick={handleDownloadCsv}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>{t(lang, 'download_data')}</span>
        </button>
      </div>

      <Footnote lang={lang} extra={t(lang, 'classification_notice')} />
    </div>
  );
}
