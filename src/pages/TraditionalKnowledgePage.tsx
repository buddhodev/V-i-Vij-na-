import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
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
import {
  CORPORA,
  type AstroRuleAuditRow,
  type BlockBootstrapRuleRow,
  type CorpusName,
  type EditorialNote,
  type TraditionalRule,
} from '../data/loaders';
import { downloadTextFile, toCsvString } from '../data/reports';
import { t, type Language } from '../data/translations';

export function TraditionalKnowledgePage({
  rules,
  editorialNotes,
  ruleAudit,
  blockBootstrapRules,
  lang,
}: {
  rules: TraditionalRule[];
  editorialNotes: EditorialNote[];
  ruleAudit: AstroRuleAuditRow[];
  blockBootstrapRules: BlockBootstrapRuleRow[];
  lang: Language;
}) {
  const [selectedCorpus, setSelectedCorpus] = useState<'__ALL__' | CorpusName>(
    '__ALL__',
  );
  const [selectedScope, setSelectedScope] = useState<
    '__ALL__' | 'Pure Astronomical' | 'Mixed (Non-Astro Dropped)'
  >('__ALL__');
  const [selectedSubcategory, setSelectedSubcategory] =
    useState<string>('__ALL__');
  const [selectedPredType, setSelectedPredType] = useState<string>('__ALL__');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedRuleId, setSelectedRuleId] = useState<string>(
    rules[0]?.ruleId ?? 'KP-01',
  );
  const [verseOpen, setVerseOpen] = useState<boolean>(true);
  const [notesOpen, setNotesOpen] = useState<boolean>(true);
  const [editorialOpen, setEditorialOpen] = useState<boolean>(false);

  const corpusCounts = useMemo(() => {
    const map = new Map<CorpusName, number>();
    for (const c of CORPORA) map.set(c, 0);
    for (const r of rules) {
      map.set(r.corpus, (map.get(r.corpus) ?? 0) + 1);
    }
    return map;
  }, [rules]);

  const corpusFiltered = useMemo(
    () =>
      selectedCorpus === '__ALL__'
        ? rules
        : rules.filter((r) => r.corpus === selectedCorpus),
    [rules, selectedCorpus],
  );

  const subcategories = useMemo(
    () =>
      Array.from(new Set(corpusFiltered.map((r) => r.methodSubCategory)))
        .filter(Boolean)
        .sort(),
    [corpusFiltered],
  );

  const predTypes = useMemo(
    () =>
      Array.from(new Set(corpusFiltered.map((r) => r.resultSubCategory)))
        .filter(Boolean)
        .sort(),
    [corpusFiltered],
  );

  useEffect(() => {
    if (
      selectedSubcategory !== '__ALL__' &&
      !subcategories.includes(selectedSubcategory)
    ) {
      setSelectedSubcategory('__ALL__');
    }
  }, [subcategories, selectedSubcategory]);

  useEffect(() => {
    if (
      selectedPredType !== '__ALL__' &&
      !predTypes.includes(selectedPredType)
    ) {
      setSelectedPredType('__ALL__');
    }
  }, [predTypes, selectedPredType]);

  const pureAstroCount = useMemo(
    () => rules.filter((r) => r.astroScope === 'Pure Astronomical').length,
    [rules],
  );

  const filtered = useMemo(() => {
    let list = corpusFiltered;
    if (selectedScope !== '__ALL__') {
      list = list.filter((r) => r.astroScope === selectedScope);
    }
    if (selectedSubcategory !== '__ALL__') {
      list = list.filter((r) => r.methodSubCategory === selectedSubcategory);
    }
    if (selectedPredType !== '__ALL__') {
      list = list.filter((r) => r.resultSubCategory === selectedPredType);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((r) =>
        [
          r.ruleId,
          r.corpus,
          r.methodCategory,
          r.methodSubCategory,
          r.criteria,
          r.resultCategory,
          r.resultSubCategory,
          r.result,
          r.sourceText,
          r.chapterSection,
          r.verse,
          r.verseNumber,
          r.englishTranslation,
          r.extraNote,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }
    return list;
  }, [
    corpusFiltered,
    selectedScope,
    selectedSubcategory,
    selectedPredType,
    searchQuery,
  ]);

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

  const fdrSigCount = useMemo(
    () => ruleAudit.filter((r) => r.fdr_q_value < 0.05).length,
    [ruleAudit],
  );

  const blockBootByRule = useMemo(() => {
    const map = new Map<string, BlockBootstrapRuleRow>();
    for (const row of blockBootstrapRules) map.set(row.rule_id, row);
    return map;
  }, [blockBootstrapRules]);

  const handleResetFilters = () => {
    setSelectedCorpus('__ALL__');
    setSelectedScope('__ALL__');
    setSelectedSubcategory('__ALL__');
    setSelectedPredType('__ALL__');
    setSearchQuery('');
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Rule ID',
      'Corpus',
      'Astro Scope',
      'Dropped Non-Astro Signals',
      'Domain',
      'Method Type',
      'Indicator / Condition',
      'Parameter',
      'Prediction Type',
      'Predicted Outcome',
      'Source Text',
      'Chapter / Section',
      'Verse No.',
      'Sanskrit Verse',
      'English Translation',
      'PDF Page',
      'Extra Note',
    ];
    const csv = toCsvString(
      headers,
      filtered.map((r) => ({
        'Rule ID': r.ruleId,
        Corpus: r.corpus,
        'Astro Scope': r.astroScope,
        'Dropped Non-Astro Signals': r.droppedNonAstro,
        Domain: r.methodCategory,
        'Method Type': r.methodSubCategory,
        'Indicator / Condition': r.criteria,
        Parameter: r.resultCategory,
        'Prediction Type': r.resultSubCategory,
        'Predicted Outcome': r.result,
        'Source Text': r.sourceText,
        'Chapter / Section': r.chapterSection,
        'Verse No.': r.verseNumber,
        'Sanskrit Verse': r.verse,
        'English Translation': r.englishTranslation,
        'PDF Page': r.pdfPage,
        'Extra Note': r.extraNote,
      })),
    );
    downloadTextFile(
      csv,
      'astronomical_monsoon_rules_filtered.csv',
      'text/csv;charset=utf-8',
      true,
    );
  };

  const handleDownloadAuditCsv = () => {
    const headers = [
      'rule_id',
      'source_texts',
      'verse_ref',
      'condition',
      'claimed_direction',
      'n_active',
      'n_inactive',
      'mean_anom_active_pct',
      'mean_anom_inactive_pct',
      'diff_pct',
      'diff_mm',
      'p_value',
      'fdr_q_value',
      'block_boot_ci_low_pct',
      'block_boot_ci_high_pct',
      'block_boot_p_value',
      'block_boot_fdr_q',
      'holdout_diff_pct',
      'sign_match_full',
      'sign_match_holdout',
      'verdict',
    ];
    const csv = toCsvString(
      headers,
      ruleAudit.map((r) => {
        const bb = blockBootByRule.get(r.rule_id);
        return {
          ...r,
          block_boot_ci_low_pct: bb?.boot_ci_low_pct ?? '',
          block_boot_ci_high_pct: bb?.boot_ci_high_pct ?? '',
          block_boot_p_value: bb?.block_boot_p_value ?? '',
          block_boot_fdr_q: bb?.block_boot_fdr_q ?? '',
        };
      }),
    );
    downloadTextFile(
      csv,
      'astronomical_rule_statistical_audit_1871_2016.csv',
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
          `${rules.length.toLocaleString()} ${t(lang, 'rules')}`,
          `${CORPORA.length} classical & folk astronomical texts`,
          `${pureAstroCount.toLocaleString()} pure astro · ${(rules.length - pureAstroCount).toLocaleString()} mixed (non-astro dropped)`,
        ]}
      />

      {/* 5-Text Corpus Selector Strip */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedCorpus('__ALL__')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
            selectedCorpus === '__ALL__'
              ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {t(lang, 'all_corpora')}{' '}
          <span className="font-mono tabular-nums text-[var(--accent-teal)] ml-1">
            {rules.length}
          </span>
        </button>
        {CORPORA.map((corpus) => {
          const active = selectedCorpus === corpus;
          return (
            <button
              key={corpus}
              type="button"
              onClick={() => setSelectedCorpus(corpus)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[var(--bg-surface-active)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {corpus}{' '}
              <span className="font-mono tabular-nums text-[var(--ink-muted)] ml-1">
                {corpusCounts.get(corpus) ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 mb-5">
        <div className="md:col-span-3">
          <label
            htmlFor="tek-scope"
            className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-1.5"
          >
            Astronomical Scope Filter
          </label>
          <select
            id="tek-scope"
            value={selectedScope}
            onChange={(e) =>
              setSelectedScope(
                e.target.value as
                  | '__ALL__'
                  | 'Pure Astronomical'
                  | 'Mixed (Non-Astro Dropped)',
              )
            }
            className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
          >
            <option value="__ALL__" className="bg-[var(--bg-surface)]">
              All Scope ({corpusFiltered.length})
            </option>
            <option value="Pure Astronomical" className="bg-[var(--bg-surface)]">
              Pure Astronomical Only
            </option>
            <option
              value="Mixed (Non-Astro Dropped)"
              className="bg-[var(--bg-surface)]"
            >
              Mixed (Non-Astro Logged/Dropped)
            </option>
          </select>
        </div>

        <div className="md:col-span-3">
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
              {t(lang, 'all_subcategories')} ({subcategories.length})
            </option>
            {subcategories.map((sub) => (
              <option key={sub} value={sub} className="bg-[var(--bg-surface)]">
                {sub}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="tek-predtype"
            className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-1.5"
          >
            Prediction Type
          </label>
          <select
            id="tek-predtype"
            value={selectedPredType}
            onChange={(e) => setSelectedPredType(e.target.value)}
            className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
          >
            <option value="__ALL__" className="bg-[var(--bg-surface)]">
              All ({predTypes.length})
            </option>
            {predTypes.map((pt) => (
              <option key={pt} value={pt} className="bg-[var(--bg-surface)]">
                {pt}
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
              placeholder="Jupiter / Rohiṇī / Saṃvatsara / Akṣaya / Saturn"
              className="w-full rounded-md bg-[var(--bg-surface)] border border-[var(--border-card)] pl-9 pr-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent-teal)]"
            />
          </div>
        </div>
      </div>

      {/* 4 KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 mb-6">
        <KpiCard
          label={t(lang, 'rules')}
          value={rules.length.toLocaleString()}
          footnote={`${CORPORA.length} texts · ${pureAstroCount.toLocaleString()} pure astro`}
        />
        <KpiCard
          label={t(lang, 'available')}
          value={filtered.length.toLocaleString()}
          footnote={
            selectedCorpus === '__ALL__'
              ? t(lang, 'all_corpora')
              : selectedCorpus
          }
          tone="teal"
        />
        <KpiCard
          label="Pre-31-May Audited"
          value={String(ruleAudit.length)}
          footnote="See Results tab for 20-rule A–H report"
          tone="blue"
        />
        <KpiCard
          label="FDR-Significant (q < 0.05)"
          value={`${fdrSigCount} / ${ruleAudit.length}`}
          footnote={t(lang, 'not_validated')}
          tone="amber"
        />
      </div>

      {filtered.length === 0 || !activeRule ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-6 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                    {r.ruleId} [{r.corpus}] · {r.criteria.slice(0, 78)}
                    {r.criteria.length > 78 ? '…' : ''}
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

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-7">
            <div className="xl:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-4">
              <div className="pb-3 border-b border-[var(--border-subtle)]">
                <div className="text-xs font-mono text-[var(--accent-teal)]">
                  {activeRule.ruleId} · {activeRule.corpus} ·{' '}
                  {activeRule.methodSubCategory || activeRule.methodCategory}
                  {activeRule.resultSubCategory
                    ? ` · ${activeRule.resultSubCategory}`
                    : ''}
                </div>
                <h2 className="mt-1.5 text-lg font-semibold text-[var(--ink-primary)] leading-snug">
                  {activeRule.criteria}
                </h2>
                {activeRule.droppedNonAstro && (
                  <p className="mt-2 text-xs font-mono text-[var(--accent-amber)] bg-[var(--bg-warning)] border border-[var(--border-warning)] rounded px-2.5 py-1.5">
                    Scope Log — Mixed rule: non-astronomical signal(s) dropped
                    during astronomical testing: {activeRule.droppedNonAstro}.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-[0.09em] text-[var(--ink-muted)] mb-1">
                    {t(lang, 'claimed')}
                    {activeRule.resultCategory
                      ? ` (${activeRule.resultCategory})`
                      : ''}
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
                  {activeRule.chapterSection && (
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      {activeRule.chapterSection}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-mono text-[var(--ink-muted)]">
                    {activeRule.verseNumber && (
                      <span>Verse: {activeRule.verseNumber}</span>
                    )}
                    {activeRule.pdfPage && (
                      <span>PDF p. {activeRule.pdfPage}</span>
                    )}
                  </div>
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
                {verseOpen && (() => {
                  const verseText = activeRule.verse || '—';
                  const hasDevanagari = /[\u0900-\u097F]/.test(verseText);
                  const hasBengali = /[\u0980-\u09FF]/.test(verseText);
                  if (hasDevanagari && hasBengali) {
                    const lines = verseText.split('\n').filter((l) => l.trim().length > 0);
                    return (
                      <div className="mt-2.5 p-4 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] space-y-2.5">
                        {lines.map((line, i) => {
                          const lineIsBengali = /[\u0980-\u09FF]/.test(line);
                          return (
                            <p
                              key={i}
                              lang={lineIsBengali ? 'bn' : 'sa'}
                              className={`text-[17px] leading-[1.9] tracking-[0.01em] whitespace-pre-wrap ${
                                lineIsBengali
                                  ? 'font-indic-bn text-[var(--ink-secondary)] pt-2 border-t border-[var(--border-subtle)]'
                                  : 'font-indic-sa text-[var(--ink-primary)]'
                              }`}
                            >
                              {line}
                            </p>
                          );
                        })}
                      </div>
                    );
                  }
                  const isBengali =
                    hasBengali || activeRule.corpus === 'Khanār Bacan';
                  const isHindiFolk =
                    !isBengali &&
                    activeRule.corpus === 'Rājasthānī Proverbs';
                  const verseLang = isBengali
                    ? 'bn'
                    : isHindiFolk
                      ? 'hi'
                      : 'sa';
                  const verseFontClass = isBengali
                    ? 'font-indic-bn'
                    : isHindiFolk
                      ? 'font-indic-hi'
                      : 'font-indic-sa';
                  return (
                    <pre
                      lang={verseLang}
                      className={`mt-2.5 p-4 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[17px] leading-[1.9] tracking-[0.01em] text-[var(--ink-primary)] whitespace-pre-wrap ${verseFontClass}`}
                    >
                      {verseText}
                    </pre>
                  );
                })()}
              </div>

              {activeRule.englishTranslation && (
                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <div className="text-[11px] font-mono uppercase tracking-[0.09em] text-[var(--ink-muted)] mb-1.5">
                    {t(lang, 'english_translation')}
                  </div>
                  <p className="text-sm text-[var(--ink-body)] leading-relaxed">
                    {activeRule.englishTranslation}
                  </p>
                </div>
              )}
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

                {activeRule.extraNote && (
                  <div className="border-t border-[var(--border-subtle)] pt-3">
                    <button
                      type="button"
                      onClick={() => setNotesOpen((v) => !v)}
                      className="w-full flex items-center justify-between text-left text-xs font-mono uppercase tracking-[0.09em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] py-1"
                    >
                      <span>Reference & commentary note</span>
                      {notesOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    {notesOpen && (
                      <p className="mt-2 text-sm text-[var(--ink-body)] leading-relaxed whitespace-pre-wrap">
                        {activeRule.extraNote}
                      </p>
                    )}
                  </div>
                )}

                <p className="text-xs text-[var(--ink-muted)] pt-2 border-t border-[var(--border-subtle)] leading-relaxed">
                  {t(lang, 'reference_warning')}
                </p>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[var(--bg-button)] hover:bg-[var(--bg-button-hover)] border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {t(lang, 'download_data')} ({filtered.length})
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Statistical Rule-Level Audit Table (All-India 1871–2016) */}
      <section className="mb-7 pt-5 border-t border-[var(--border-subtle)]">
        <SectionHeading
          title={t(lang, 'rule_audit_title')}
          subtitle={t(lang, 'rule_audit_desc')}
          action={
            <button
              type="button"
              onClick={handleDownloadAuditCsv}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
              <span>Download Audit CSV</span>
            </button>
          }
        />

        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg overflow-hidden mb-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-card)] bg-[var(--bg-surface-alt)] text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="py-2.5 px-3 font-medium">Rule / Verses</th>
                  <th className="py-2.5 px-3 font-medium">
                    Pre-31-May Condition
                  </th>
                  <th className="py-2.5 px-3 font-medium">Claimed</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    n (act/inact)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    1871–2016 Δ%
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Block-Boot 95% CI (L=5y)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Block-p / Perm-p
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    BH-FDR q
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    1996–2016 Δ%
                  </th>
                  <th className="py-2.5 px-3 font-medium">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {ruleAudit.map((row) => {
                  const bb = blockBootByRule.get(row.rule_id);
                  return (
                    <tr
                      key={row.rule_id}
                      className="hover:bg-[var(--bg-surface-hover)]"
                    >
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <div className="font-mono font-semibold text-[var(--ink-primary)]">
                          {row.rule_id}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)]">
                          {row.verse_ref}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-[var(--ink-body)] max-w-[240px]">
                        {row.condition}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono whitespace-nowrap">
                        <span
                          className={
                            row.claimed_direction.includes('Wet')
                              ? 'text-[var(--accent-blue)]'
                              : 'text-[var(--accent-red)]'
                          }
                        >
                          {row.claimed_direction}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                        {row.n_active}/{row.n_inactive}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-primary)]">
                        {row.diff_pct >= 0 ? '+' : ''}
                        {row.diff_pct.toFixed(2)}%{' '}
                        <span className="text-[var(--ink-muted)]">
                          ({row.diff_mm >= 0 ? '+' : ''}
                          {row.diff_mm.toFixed(0)} mm)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                        {bb
                          ? `[${bb.boot_ci_low_pct >= 0 ? '+' : ''}${bb.boot_ci_low_pct.toFixed(1)}%, ${bb.boot_ci_high_pct >= 0 ? '+' : ''}${bb.boot_ci_high_pct.toFixed(1)}%]`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-[var(--ink-body)] whitespace-nowrap">
                        {bb ? bb.block_boot_p_value.toFixed(3) : '—'}{' '}
                        <span className="text-[var(--ink-muted)]">
                          / {row.p_value.toFixed(3)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums font-semibold text-[var(--accent-amber)]">
                        {row.fdr_q_value.toFixed(4)}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                        {row.sign_match_holdout === 'Insufficient n'
                          ? '—'
                          : `${row.holdout_diff_pct >= 0 ? '+' : ''}${row.holdout_diff_pct.toFixed(2)}%`}
                      </td>
                      <td className="py-2.5 px-3 align-top text-[11.5px] text-[var(--ink-muted)]">
                        {row.verdict}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <NoticeBox variant="info">
          <span className="font-semibold text-[var(--ink-primary)]">
            Key statistical takeaway:
          </span>{' '}
          Across 146 historical All-India monsoon seasons (1871–2016), none of
          the 16 operationalized pre-31-May astronomical rules reaches even
          nominal significance under either 10,000-shuffle permutation tests
          (min p = 0.1815, min FDR q = 0.6763) or 5,000-replication circular
          block bootstrapping with L = 5 yr contiguous blocks (min block-p =
          0.1924, min block-FDR q = 0.6606; all 16 95% CIs span 0%).
        </NoticeBox>
      </section>

      {/* Corpus Scope & Editorial Notes (from Notes.csv) */}
      {editorialNotes.length > 0 && (
        <section className="mb-6 bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg">
          <button
            type="button"
            onClick={() => setEditorialOpen((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-4 h-4 text-[var(--accent-teal)]" />
              <span className="text-sm font-semibold text-[var(--ink-primary)]">
                {t(lang, 'editorial_notes_title')}
              </span>
              <span className="text-xs font-mono text-[var(--ink-muted)]">
                ({editorialNotes.length} entries · Units, Editions & Scope)
              </span>
            </div>
            {editorialOpen ? (
              <ChevronUp className="w-4 h-4 text-[var(--ink-secondary)]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[var(--ink-secondary)]" />
            )}
          </button>
          {editorialOpen && (
            <div className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {editorialNotes.map((note) => (
                <div
                  key={note.item}
                  className="px-5 py-3 grid grid-cols-1 sm:grid-cols-12 gap-2 text-sm"
                >
                  <div className="sm:col-span-3 font-mono text-xs font-semibold text-[var(--ink-primary)]">
                    {note.item}
                  </div>
                  <div className="sm:col-span-9 text-[var(--ink-body)] leading-relaxed">
                    {note.note}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <Footnote lang={lang} extra={t(lang, 'not_validated')} />
    </div>
  );
}
