import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  Footnote,
  KpiCard,
  NoticeBox,
  PageHeader,
  SectionHeading,
} from '../components/UiPrimitives';
import type { TraditionalRule } from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import { t, type Language } from '../data/translations';

export function TraditionalKnowledgePage({
  rules,
  lang,
}: {
  rules: TraditionalRule[];
  lang: Language;
}) {
  const [selectedCategory, setSelectedCategory] = useState<string>('__ALL__');
  const [selectedSubcategory, setSelectedSubcategory] =
    useState<string>('__ALL__');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedRuleId, setSelectedRuleId] = useState<string>(
    rules[0]?.ruleId ?? 'TEK-01',
  );
  const [verseOpen, setVerseOpen] = useState<boolean>(true);
  const [notesOpen, setNotesOpen] = useState<boolean>(false);

  const categories = useMemo(
    () =>
      Array.from(new Set(rules.map((r) => r.methodCategory)))
        .filter(Boolean)
        .sort(),
    [rules],
  );

  const categoryFiltered = useMemo(
    () =>
      selectedCategory === '__ALL__'
        ? rules
        : rules.filter((r) => r.methodCategory === selectedCategory),
    [rules, selectedCategory],
  );

  const subcategories = useMemo(
    () =>
      Array.from(new Set(categoryFiltered.map((r) => r.methodSubCategory)))
        .filter(Boolean)
        .sort(),
    [categoryFiltered],
  );

  useEffect(() => {
    if (
      selectedSubcategory !== '__ALL__' &&
      !subcategories.includes(selectedSubcategory)
    ) {
      setSelectedSubcategory('__ALL__');
    }
  }, [subcategories, selectedSubcategory]);

  const filtered = useMemo(() => {
    let list =
      selectedSubcategory === '__ALL__'
        ? categoryFiltered
        : categoryFiltered.filter(
            (r) => r.methodSubCategory === selectedSubcategory,
          );

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((r) =>
        [
          r.ruleId,
          r.methodCategory,
          r.methodSubCategory,
          r.criteria,
          r.resultCategory,
          r.resultSubCategory,
          r.result,
          r.sourceText,
          r.verse,
          r.verseNumber,
          r.extraNote,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }
    return list;
  }, [categoryFiltered, selectedSubcategory, searchQuery]);

  useEffect(() => {
    if (
      filtered.length > 0 &&
      !filtered.some((r) => r.ruleId === selectedRuleId)
    ) {
      setSelectedRuleId(filtered[0].ruleId);
    }
  }, [filtered, selectedRuleId]);

  const activeIdx = filtered.findIndex((r) => r.ruleId === selectedRuleId);
  const activeRule = activeIdx >= 0 ? filtered[activeIdx] : filtered[0];

  const handleResetFilters = () => {
    setSelectedCategory('__ALL__');
    setSelectedSubcategory('__ALL__');
    setSearchQuery('');
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Rule ID',
      'Method Category',
      'Method Sub-Category',
      'Criteria',
      'Result Category',
      'Result Sub Category',
      'Result',
      'Source Text',
      'Verse',
      'Verse Number',
      'Extra Note',
    ];
    const csv = toCsvString(
      headers,
      filtered.map((r) => ({
        'Rule ID': r.ruleId,
        'Method Category': r.methodCategory,
        'Method Sub-Category': r.methodSubCategory,
        Criteria: r.criteria,
        'Result Category': r.resultCategory,
        'Result Sub Category': r.resultSubCategory,
        Result: r.result,
        'Source Text': r.sourceText,
        Verse: r.verse,
        'Verse Number': r.verseNumber,
        'Extra Note': r.extraNote,
      })),
    );
    downloadTextFile(
      csv,
      'traditional_knowledge_rules.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const resetLabel =
    lang === 'hi'
      ? 'फ़िल्टर रीसेट करें'
      : lang === 'sa'
        ? 'चयनं पुनः स्थापयत'
        : 'Reset filters';

  return (
    <div>
      <PageHeader
        title={t(lang, 'knowledge')}
        description={t(lang, 'rules_intro')}
        metaItems={[
          `${rules.length} ${t(lang, 'rules')}`,
          t(lang, 'not_validated'),
        ]}
      />

      {/* Filter Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 mb-5">
        <div className="md:col-span-4">
          <label
            htmlFor="tek-category"
            className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-1.5"
          >
            {t(lang, 'category_filter')}
          </label>
          <select
            id="tek-category"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
          >
            <option value="__ALL__" className="bg-[var(--bg-surface)]">
              {t(lang, 'all_categories')}
            </option>
            {categories.map((cat) => (
              <option key={cat} value={cat} className="bg-[var(--bg-surface)]">
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor="tek-subcategory"
            className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-1.5"
          >
            {t(lang, 'subcategory_filter')}
          </label>
          <select
            id="tek-subcategory"
            value={selectedSubcategory}
            onChange={(e) => setSelectedSubcategory(e.target.value)}
            className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
          >
            <option value="__ALL__" className="bg-[var(--bg-surface)]">
              {t(lang, 'all_subcategories')}
            </option>
            {subcategories.map((sub) => (
              <option key={sub} value={sub} className="bg-[var(--bg-surface)]">
                {sub}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor="tek-search"
            className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-1.5"
          >
            {t(lang, 'search_rule')}
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--ink-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="tek-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="nakshatra / cloud / wind / rain"
              className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] pl-9 pr-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent-teal)]"
            />
          </div>
        </div>
      </div>

      {/* 3 KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mb-6">
        <KpiCard
          label={t(lang, 'rules')}
          value={String(rules.length)}
          footnote={t(lang, 'reference_warning')}
        />
        <KpiCard
          label={t(lang, 'available')}
          value={String(filtered.length)}
          footnote={t(lang, 'status')}
          tone="teal"
        />
        <KpiCard
          label={t(lang, 'not_validated')}
          value={String(rules.length)}
          footnote={t(lang, 'research')}
          tone="amber"
        />
      </div>

      {filtered.length === 0 || !activeRule ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-[var(--ink-body)]">
            {t(lang, 'no_matches')}
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{resetLabel}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="mb-6">
            <label
              htmlFor="tek-rule-picker"
              className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-1.5"
            >
              {t(lang, 'rule_selector')} ({activeIdx + 1} / {filtered.length})
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeIdx <= 0}
                onClick={() =>
                  activeIdx > 0 &&
                  setSelectedRuleId(filtered[activeIdx - 1].ruleId)
                }
                aria-label="Previous rule"
                className="p-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-35"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                id="tek-rule-picker"
                value={activeRule.ruleId}
                onChange={(e) => setSelectedRuleId(e.target.value)}
                className="flex-1 min-w-0 rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
              >
                {filtered.map((r) => (
                  <option
                    key={r.ruleId}
                    value={r.ruleId}
                    className="bg-[var(--bg-surface)]"
                  >
                    {r.ruleId} · {r.criteria.slice(0, 82)}
                    {r.criteria.length > 82 ? '…' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={activeIdx >= filtered.length - 1}
                onClick={() =>
                  activeIdx < filtered.length - 1 &&
                  setSelectedRuleId(filtered[activeIdx + 1].ruleId)
                }
                aria-label="Next rule"
                className="p-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-35"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
            <div className="xl:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-4">
              <div className="pb-3 border-b border-[var(--border-subtle)]">
                <div className="text-xs font-mono text-[var(--accent-teal)]">
                  {activeRule.ruleId} · {activeRule.methodCategory}
                  {activeRule.methodSubCategory
                    ? ` · ${activeRule.methodSubCategory}`
                    : ''}
                </div>
                <h2 className="mt-1.5 text-lg font-semibold text-[var(--ink-primary)] leading-snug">
                  {activeRule.criteria}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-[0.09em] text-[var(--ink-muted)] mb-1">
                    {t(lang, 'claimed')}
                  </div>
                  <p className="text-[var(--ink-primary)] leading-relaxed">
                    {activeRule.result || '—'}
                  </p>
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-[0.09em] text-[var(--ink-muted)] mb-1">
                    {t(lang, 'source')}
                  </div>
                  <p className="text-[var(--ink-primary)] leading-relaxed">
                    {activeRule.sourceText || '—'}
                  </p>
                  {activeRule.verseNumber && (
                    <p className="mt-1 text-xs font-mono text-[var(--ink-muted)]">
                      Verse number as supplied: {activeRule.verseNumber}
                    </p>
                  )}
                </div>
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() => setVerseOpen((v) => !v)}
                  className="w-full flex items-center justify-between text-left text-xs font-mono uppercase tracking-[0.09em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] py-1"
                >
                  <span>{t(lang, 'original_source')}</span>
                  {verseOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                {verseOpen && (
                  <pre className="mt-2.5 p-3.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[15px] leading-relaxed text-[var(--ink-primary)] whitespace-pre-wrap font-sans">
                    {activeRule.verse || '—'}
                  </pre>
                )}
              </div>
            </div>

            <div className="xl:col-span-5 space-y-4">
              <NoticeBox variant="warning">
                <span className="font-semibold">
                  {t(lang, 'not_validated')}
                </span>
              </NoticeBox>

              <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-4">
                <div>
                  <SectionHeading title={t(lang, 'test_plan')} />
                  <p className="text-sm text-[var(--ink-body)] leading-relaxed">
                    {t(lang, 'tek_plan')}
                  </p>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <button
                    type="button"
                    onClick={() => setNotesOpen((v) => !v)}
                    className="w-full flex items-center justify-between text-left text-xs font-mono uppercase tracking-[0.09em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] py-1"
                  >
                    <span>Extra notes / अतिरिक्त नोट / अतिरिक्त-टिप्पणी</span>
                    {notesOpen ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {notesOpen && (
                    <p className="mt-2 text-sm text-[var(--ink-body)] leading-relaxed whitespace-pre-wrap">
                      {activeRule.extraNote || '—'}
                    </p>
                  )}
                </div>

                <p className="text-xs text-[var(--ink-muted)] pt-2 border-t border-[var(--border-subtle)] leading-relaxed">
                  {t(lang, 'reference_warning')}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <SectionHeading title={t(lang, 'data_download')} />
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{t(lang, 'download_data')}</span>
            </button>
          </div>
        </>
      )}

      <Footnote lang={lang} extra={t(lang, 'not_validated')} />
    </div>
  );
}
