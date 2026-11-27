import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, Pencil, RotateCcw } from 'lucide-react';
import {
  Footnote,
  KpiCard,
  NoticeBox,
  PageHeader,
  RiskIndicator,
  SectionHeading,
} from '../components/UiPrimitives';
import type { RainfallRecord } from '../data/loaders';
import { downloadTextFile, reportMarkdown, toCsvString } from '../data/reports';
import {
  regionName,
  t,
  type Language,
  type RegionName,
} from '../data/translations';

export function InsightsReportsPage({
  rainfall,
  year,
  region,
  lang,
}: {
  rainfall: RainfallRecord[];
  year: number;
  region: RegionName;
  lang: Language;
}) {
  const row = useMemo(
    () => rainfall.find((r) => r.year === year && r.region === region),
    [rainfall, year, region],
  );

  const generatedReport = useMemo(
    () => (row ? reportMarkdown(row, lang) : ''),
    [row, lang],
  );

  const [reportDraft, setReportDraft] = useState<string>(generatedReport);
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');

  useEffect(() => {
    setReportDraft(generatedReport);
  }, [generatedReport]);

  if (!row) return null;

  const anom = row.anomaly_pct;
  const interpretationMsg =
    lang === 'hi'
      ? anom < -10
        ? 'इस वर्ष दर्ज वर्षा ऐतिहासिक औसत से कम रही।'
        : anom > 10
          ? 'इस वर्ष दर्ज वर्षा ऐतिहासिक औसत से अधिक रही।'
          : 'इस वर्ष दर्ज वर्षा ऐतिहासिक औसत के आसपास रही।'
      : lang === 'sa'
        ? anom < -10
          ? 'अस्मिन् वर्षे दृष्टा वृष्टिः ऐतिहासिक-सन्दर्भमाध्यात् न्यूना आसीत्।'
          : anom > 10
            ? 'अस्मिन् वर्षे दृष्टा वृष्टिः ऐतिहासिक-सन्दर्भमाध्यात् अधिका आसीत्।'
            : 'अस्मिन् वर्षे दृष्टा वृष्टिः ऐतिहासिक-सन्दर्भमाध्यस्य समीपे आसीत्।'
        : anom < -10
          ? 'Observed rainfall was below the historical reference.'
          : anom > 10
            ? 'Observed rainfall was above the historical reference.'
            : 'Observed rainfall was near the historical reference.';

  const anomTone = anom < -10 ? 'red' : anom > 10 ? 'blue' : 'teal';

  const handleDownloadMarkdown = () => {
    const slug = region.toLowerCase().replace(/\s+/g, '_');
    downloadTextFile(
      reportDraft,
      `vrsti_${slug}_${year}_${lang}.md`,
      'text/markdown;charset=utf-8',
      false,
    );
  };

  const handleDownloadHistoryCsv = () => {
    const history = rainfall
      .filter((r) => r.region === region && r.year <= year)
      .sort((a, b) => a.year - b.year);
    const headers = [
      'year',
      'JJAS',
      'reference_mm',
      'anomaly_pct',
      'rainfall_class',
    ];
    const csv = toCsvString(
      headers,
      history.map((r) => ({
        year: r.year,
        JJAS: r.JJAS.toFixed(1),
        reference_mm: r.reference_mm.toFixed(2),
        anomaly_pct: r.anomaly_pct.toFixed(2),
        rainfall_class: r.rainfall_class,
      })),
    );
    const slug = region.toLowerCase().replace(/\s+/g, '_');
    downloadTextFile(
      csv,
      `vrsti_${slug}_history.csv`,
      'text/csv;charset=utf-8',
      true,
    );
  };

  const isEdited = reportDraft !== generatedReport;

  return (
    <div>
      <PageHeader
        title={t(lang, 'report_title')}
        description={t(lang, 'report_desc')}
        metaItems={[
          `${regionName(lang, region)} · ${year}`,
          t(lang, 'rain_2002_tip'),
        ]}
      />

      {/* 3 KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mb-6">
        <KpiCard
          label={t(lang, 'observed')}
          value={row.JJAS.toFixed(1)}
          unit="mm"
          footnote={`${regionName(lang, region)}, ${year}`}
        />
        <KpiCard
          label={t(lang, 'anomaly')}
          value={`${anom >= 0 ? '+' : ''}${anom.toFixed(1)}%`}
          footnote="1871–1995"
          tone={anomTone}
        />
        <KpiCard
          label={t(lang, 'category')}
          value={row.reference_mm.toFixed(1)}
          unit="mm ref"
          footnote={
            <RiskIndicator rainfallClass={row.rainfall_class} lang={lang} />
          }
        />
      </div>

      {/* Interpretation & Decision-Support Context */}
      <div className="space-y-4 mb-6">
        <div>
          <SectionHeading title={t(lang, 'interpretation')} />
          <NoticeBox variant="info">
            {interpretationMsg} {t(lang, 'historical')}.
          </NoticeBox>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4">
          <SectionHeading title={t(lang, 'impact')} />
          <p className="text-sm text-[var(--ink-body)] leading-relaxed">
            {t(lang, 'impact_hint')}
          </p>
        </div>
      </div>

      {/* Editable & Previewable Markdown Report */}
      <section className="pt-5 border-t border-[var(--border-subtle)] mb-6">
        <SectionHeading
          title={t(lang, 'preview')}
          action={
            <div className="flex items-center gap-2">
              {isEdited && (
                <button
                  type="button"
                  onClick={() => setReportDraft(generatedReport)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-2.5 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t(lang, 'reset_report')}</span>
                </button>
              )}
              <div className="inline-flex rounded-md bg-[var(--bg-inset)] border border-[var(--border-card)] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                    viewMode === 'preview'
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t(lang, 'preview')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                    viewMode === 'edit'
                      ? 'bg-[var(--bg-surface-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{t(lang, 'edit_report')}</span>
                </button>
              </div>
            </div>
          }
        />

        {viewMode === 'edit' ? (
          <textarea
            value={reportDraft}
            onChange={(e) => setReportDraft(e.target.value)}
            rows={15}
            aria-label={t(lang, 'edit_report')}
            className="w-full rounded-lg bg-[var(--bg-inset)] border border-[var(--border-card)] p-4 font-mono text-xs sm:text-[13px] text-[var(--ink-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent-teal)]"
          />
        ) : (
          <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-card)] p-5 space-y-2.5 text-sm text-[var(--ink-body)] leading-relaxed">
            {reportDraft.split('\n').map((line, idx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={idx} className="h-1" />;
              if (trimmed.startsWith('# ')) {
                return (
                  <h3
                    key={idx}
                    className="text-lg font-bold text-[var(--ink-primary)] pb-2 border-b border-[var(--border-subtle)]"
                  >
                    {trimmed.slice(2)}
                  </h3>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h4
                    key={idx}
                    className="text-sm font-semibold text-[var(--accent-teal)] pt-2"
                  >
                    {trimmed.slice(3)}
                  </h4>
                );
              }
              if (trimmed === '---') {
                return (
                  <hr key={idx} className="border-[var(--border-card)] my-3" />
                );
              }
              if (trimmed.startsWith('- ')) {
                const body = trimmed.slice(2);
                const boldMatch = body.match(/^\*\*(.+?)\*\*\s*(.*)$/);
                if (boldMatch) {
                  return (
                    <div
                      key={idx}
                      className="flex gap-2 font-mono text-xs sm:text-[13px]"
                    >
                      <span className="text-[var(--ink-muted)]">
                        {boldMatch[1]}
                      </span>
                      <span className="text-[var(--ink-primary)] tabular-nums">
                        {boldMatch[2]}
                      </span>
                    </div>
                  );
                }
                return (
                  <p key={idx} className="pl-3">
                    • {body}
                  </p>
                );
              }
              return (
                <p key={idx} className="text-[var(--ink-body)]">
                  {trimmed}
                </p>
              );
            })}
          </div>
        )}
      </section>

      {/* Export Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={handleDownloadMarkdown}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-4 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>{t(lang, 'download_report')}</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadHistoryCsv}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-4 py-2.5 text-sm font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
        >
          <Download className="w-4 h-4 text-[var(--accent-blue)]" />
          <span>{t(lang, 'download_data')}</span>
        </button>
      </div>

      <Footnote lang={lang} extra={t(lang, 'classification_notice')} />
    </div>
  );
}
