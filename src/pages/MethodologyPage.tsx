import React from 'react';
import {
  Footnote,
  NoticeBox,
  PageHeader,
  SectionHeading,
} from '../components/UiPrimitives';
import { t, type Language } from '../data/translations';

export function MethodologyPage({
  lang,
  archiveCount,
  ruleCount,
}: {
  lang: Language;
  archiveCount: number;
  ruleCount: number;
}) {
  const steps = [
    {
      step: 1,
      name: t(lang, 'methods_data'),
      status: t(lang, 'ready'),
      evaluated: true,
      description:
        lang === 'hi'
          ? '1871–2016 की समरूप क्षेत्रीय मासिक वर्षा श्रृंखला; अखिल भारत सहित छह परस्पर समाहित श्रृंखलाएँ।'
          : lang === 'sa'
            ? '1871–2016 समरूप-क्षेत्रीय-मासिक-वृष्टिश्रृङ्खला; अखिलभारतं सहित्य षट् परस्परव्याप्त-श्रृङ्खलाः।'
            : 'Homogeneous regional monthly series, 1871–2016. Six aggregate series, including overlapping All India.',
    },
    {
      step: 2,
      name: t(lang, 'methods_prep'),
      status: t(lang, 'ready'),
      evaluated: true,
      description:
        lang === 'hi'
          ? 'मूल आँकड़े मिमी के दसवें भाग में थे; मिमी में बदले गए और जून–सितंबर के योग जाँचे गए।'
          : lang === 'sa'
            ? 'मूलदत्तांशः मिमी-दशमांशेषु आसीत्; मिमी-मानके परिवर्तितः तथा जून–सितम्बर-योगाः परीक्षिताः।'
            : 'Source values are recorded in tenths of millimetres; converted to millimetres. JJAS totals cross-checked against monthly sums.',
    },
    {
      step: 3,
      name: t(lang, 'methods_models'),
      status: t(lang, 'ready'),
      evaluated: true,
      description:
        lang === 'hi'
          ? 'संदर्भ औसत, पर्सिस्टेंस, रिज और रैंडम फॉरेस्ट; जनवरी–मई तथा पिछले तीन मानसून के योग।'
          : lang === 'sa'
            ? 'जलवायुमाध्यम्, पर्सिस्टेन्स्, मानकीकृत-रिज्, रैंडम्-फॉरेस्ट् च; जनवरी–मई वृष्टिः तथा पूर्वत्रय-प्रावृट्-योगाः।'
            : 'Climatology, persistence, standardized Ridge, and Random Forest; January–May rainfall + previous three JJAS totals.',
    },
    {
      step: 4,
      name: t(lang, 'methods_eval'),
      status: t(lang, 'ready'),
      evaluated: true,
      description:
        lang === 'hi'
          ? 'पाँच समय-श्रृंखला सत्यापन विधियाँ: रोलिंग-ओरिजिन CV (विस्तारित और स्लाइडिंग विंडो, 1966–2016), कालानुक्रमिक 80/20 होल्डआउट (1874–1987 बनाम 1988–2016) एवं 1996–2016 बेंचमार्क, नाइव व जलवायु-औसत कौशल स्कोर (RMSE/MAPE), तथा ल्जुंग-बॉक्स अवशिष्ट जाँच।'
          : lang === 'sa'
            ? 'पञ्च कालश्रृङ्खला-परीक्षणविधयः: रोलिङ्ग्-ओरिजिन् CV (विस्तारित-स्लाइडिङ्ग्, 1966–2016), 80/20 कालक्रम-होल्डआउट् (1874–1987 बनाम 1988–2016) तथा 1996–2016 आधारः, नाइव्/माध्य-कौशलम् (RMSE/MAPE), ल्जुङ्ग्-बॉक्स् अवशिष्टपरीक्षणं च।'
            : 'Five formal time-series validation protocols with zero future-year leakage: Rolling-Origin CV (Expanding & Sliding windows, 1966–2016), Chronological Out-of-Sample Holdout (80/20 split 1988–2016 + 1996–2016 benchmark), Naïve Persistence & Climatology Skill Backtesting (RMSE, MAPE), and Ljung-Box Residual White-Noise Diagnostics.',
    },
    {
      step: 5,
      name: t(lang, 'methods_hybrid'),
      status:
        lang === 'hi'
          ? 'खगोलीय एब्लेशन व ब्लॉक बूटस्ट्रैप पूर्ण · ENSO/IOD लंबित'
          : lang === 'sa'
            ? 'खगोलपरीक्षणं ब्लॉक-बूट्स्ट्रैप् च पूर्णम् · ENSO/IOD शेषम्'
            : 'Astronomical Ablation & Block Bootstrap Evaluated · ENSO/IOD Pending',
      evaluated: true,
      description:
        lang === 'hi'
          ? 'पाँच शास्त्रीय ग्रंथों (574 खगोलीय नियम) से 16 प्री-31-मई निरयण संकेतक निकाले गए और 5,000-पुनरावृत्ति सर्कुलर ब्लॉक बूटस्ट्रैपिंग (L=5 वर्ष), 10,000-क्रमचय परीक्षण (BH-FDR), तथा 30-सीड रैंडम कंट्रोल के साथ जाँचे गए। ENSO/IOD जलवायु सूचकांक अभी उपलब्ध नहीं हैं।'
          : lang === 'sa'
            ? 'पञ्चभ्यः शास्त्रीयग्रन्थेभ्यः (574 खगोलनियमाः) १६ पूर्व-३१-मई निरयण-संकेतकाः ५,०००-आवृत्ति वर्तुल-ब्लॉक-बूट्स्ट्रैपिङ्ग् (L=5 वर्ष), १०,०००-क्रमचयपरीक्षणं (BH-FDR), तथा ३०-बीज-यादृच्छिकनियन्त्रणेन सह परीक्षिताः। ENSO/IOD दत्तांशः अद्यापि न प्रदत्तः।'
            : '16 strictly pre-31-May sidereal astronomical indicators (Lahiri ayanamsha) from all 5 classical Sanskrit texts (574 rules) evaluated in Astro-Only, Ridge+Astro, and RF+Astro hybrids against a matched random-feature control, plus 5,000-rep circular block bootstrapping (L = 5 yr contiguous blocks) and 10,000-shuffle permutation tests (BH-FDR). Independent ENSO/IOD climate indices are still pending.',
    },
  ];

  const limitations: [string, string, string][] = [
    [
      'Primary regional ML dataset runs through 2016; the stored 1901–2024 Whole-India archive is preserved separately for independent examination and does not generate live forecasts.',
      'प्राथमिक क्षेत्रीय एमएल डेटा केवल 2016 तक है; संग्रहित 1901–2024 अखिल-भारत डेटा स्वतंत्र परीक्षण के लिए अलग रखा गया है और इससे लाइव पूर्वानुमान नहीं बनाया जाता।',
      'प्राथमिक-क्षेत्रीय-दत्तांशः 2016 पर्यन्तम् एव; संग्रहितः 1901–2024 अखिलभारत-अभिलेखः स्वतन्त्र-परीक्षणार्थं पृथक् स्थापितः अस्ति तथा न प्रत्यक्ष-पूर्वानुमानं जनयति।',
    ],
    [
      'Spatial values are aggregates; no official IMD gridded data or district boundaries are included.',
      'आँकड़े बड़े क्षेत्रों के औसत हैं; आधिकारिक ग्रिड या जिलों की सीमाएँ शामिल नहीं हैं।',
      'स्थानिकमानानि समष्टि-औसतानि सन्ति; आधिकारिक-IMD ग्रिड्-दत्तांशः अथवा जिलासीमाः न समाविष्टाः।',
    ],
    [
      'The All-India average overlaps the five regional aggregates; these are not six independent geographic bins.',
      'अखिल भारत अन्य पाँच क्षेत्रीय औसतों को समाहित करता है; ये छह स्वतंत्र भू-क्षेत्र नहीं हैं।',
      'अखिलभारत-माध्यं पञ्च-क्षेत्रीय-औसतानि समाहितं करोति; एतानि षट् स्वतन्त्र-भूक्षेत्राणि न सन्ति।',
    ],
    [
      'Historical references are fixed at 1871–1995 and demo categories at ±10% anomaly.',
      'संदर्भ औसत 1871–1995 का है; ±10% वाली श्रेणियाँ केवल उदाहरण के लिए हैं।',
      'ऐतिहासिक-सन्दर्भः 1871–1995 मध्ये स्थिरः तथा ±10% श्रेण्यः केवलं प्रदर्शनार्थं सन्ति।',
    ],
    [
      'Astronomical ablation models now test 16 pre-31-May sidereal features alongside a 30-seed random control, showing no generalizable gain over Climatology; ENSO/IOD climate-driver datasets have not yet been supplied.',
      'खगोलीय एब्लेशन मॉडल अब 16 प्री-31-मई निरयण संकेतकों और 30-सीड रैंडम कंट्रोल का परीक्षण करते हैं, जिसमें जलवायु औसत पर कोई सामान्य सुधार नहीं मिला; ENSO/IOD डेटा अभी उपलब्ध नहीं है।',
      'खगोल-एब्लेशन-प्रतिरूपाः अधुना १६ पूर्व-३१-मई निरयणलक्षणानि ३०-बीज-यादृच्छिकनियन्त्रणेन सह परीक्षन्ते, यत्र जलवायुमाध्यात् सामान्यलाभः न दृष्टः; ENSO/IOD दत्तांशः अद्यापि न प्रदत्तः।',
    ],
    [
      'The 574 astronomical rules are sourced from the five supplied classical text catalogues (Kṛṣi Parāśara astronomical subset, Bṛhat Saṃhitā, Nāradīya Mayūracitra, Narapati Jayacaryā, Gārgī Saṃhitā); 0 of 16 statistically audited pre-31-May rules passed BH-FDR significance.',
      '574 खगोलीय नियम प्रदत्त पाँच शास्त्रीय ग्रंथ सूचियों (कृषि पराशर खगोलीय भाग, बृहत् संहिता, नारदीय मयूरचित्र, नरपति जयचर्या, गार्गी संहिता) से लिए गए हैं; सांख्यिकीय रूप से जाँचे गए 16 में से 0 नियम BH-FDR सार्थकता में उत्तीर्ण हुए।',
      '574 खगोलनियमाः पञ्चभ्यः प्रदत्त-शास्त्रीयसूचीभ्यः (कृषिपराशरः, बृहत्संहिता, नारदीयमयूरचित्रम्, नरपतिजयचर्या, गार्गीसंहिता) गृहीताः; परीक्षितेषु १६ नियमेषु ० BH-FDR सार्थकतां प्राप्तवान्।',
    ],
    [
      'Map marker positions are schematic; the India map uses a complete schematic reference outline (including Jammu & Kashmir and Ladakh).',
      'मानचित्र के संकेतक स्थान उदाहरणार्थ हैं; भारत का मानचित्र संपूर्ण जम्मू-कश्मीर और लद्दाख सहित पूर्ण संदर्भ रेखा दर्शाता है।',
      'मानचित्र-चिह्नस्थानानि सांकेतिकानि सन्ति; भारतमानचित्रं सम्पूर्ण-जम्मूकश्मीर-लद्दाखसहितां सन्दर्भरेखां दर्शयति।',
    ],
  ];

  const stepLabel =
    lang === 'hi' ? 'चरण' : lang === 'sa' ? 'सोपानम्' : 'Step';

  return (
    <div>
      <PageHeader
        title={t(lang, 'method_title')}
        description={t(lang, 'method_desc')}
        metaItems={[t(lang, 'since'), t(lang, 'holdout')]}
      />

      {/* 5-Step Pipeline */}
      <section className="mb-7">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg divide-y divide-[var(--border-subtle)]">
          {steps.map((item) => (
            <div
              key={item.step}
              className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-5 items-start"
            >
              <div className="sm:col-span-2 flex sm:flex-col items-baseline sm:items-start gap-2 sm:gap-0.5">
                <span className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  {stepLabel}
                </span>
                <span className="text-xl font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
                  0{item.step}
                </span>
              </div>

              <div className="sm:col-span-10 space-y-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                    {item.name}
                  </h3>
                  <span aria-hidden="true" className="text-[var(--ink-subtle)]">
                    ·
                  </span>
                  <span
                    className={`font-mono text-xs font-medium ${
                      item.evaluated
                        ? 'text-[var(--accent-teal)]'
                        : 'text-[var(--accent-amber)]'
                    }`}
                  >
                    {item.evaluated ? '● ' : '◌ '}
                    {item.status}
                  </span>
                </div>
                <p className="text-sm text-[var(--ink-body)] leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Data Provenance + Stored Examination Archive + Classical Astronomical Corpus */}
      <section className="mb-6">
        <SectionHeading title={t(lang, 'project_data')} />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-2">
            <div className="font-semibold text-[var(--ink-primary)] text-[15px]">
              Homogeneous Indian Monthly Rainfall Data Sets (1871–2016)
            </div>
            <p className="text-sm text-[var(--ink-body)] leading-relaxed">
              {lang === 'hi'
                ? 'टीम द्वारा दिया गया प्राथमिक डेटा (876 पंक्तियाँ); मूल फ़ाइल के अनुसार 2015–2016 में संग्रहण का आधार अलग है।'
                : lang === 'sa'
                  ? 'दलेन प्रदत्तः प्राथमिक-दत्तांशः (876 अभिलेखाः); मूलसञ्चिकायाः अनुसारं 2015–2016 मध्ये संग्रहण-आधारः भिन्नः अस्ति।'
                  : 'Primary regional series supplied by the team (876 rows); 2015–2016 use a different underlying collection basis according to the text-file header.'}
            </p>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[var(--ink-primary)] text-[15px]">
                {t(lang, 'archive_stored_heading')}
              </span>
              <span className="font-mono text-xs text-[var(--accent-teal)] tabular-nums">
                {archiveCount} {t(lang, 'years')}
              </span>
            </div>
            <p className="text-sm text-[var(--ink-body)] leading-relaxed">
              {t(lang, 'archive_notice')}
            </p>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[var(--ink-primary)] text-[15px]">
                Classical Astronomical Rule Corpus
              </span>
              <span className="font-mono text-xs text-[var(--accent-teal)] tabular-nums">
                {ruleCount} rules
              </span>
            </div>
            <p className="text-sm text-[var(--ink-body)] leading-relaxed">
              Purely astronomical monsoon & crop rules across 5 Sanskrit texts:
              Kṛṣi Parāśara (18), Bṛhat Saṃhitā (200), Nāradīya Mayūracitra
              (205), Narapati Jayacaryā Svarodaya (56), and Gārgī Saṃhitā (95).
              Non-astronomical omens, pure wind signs, and rituals excluded.
            </p>
          </div>
        </div>
      </section>

      {/* Important Limitations */}
      <section className="mb-6">
        <SectionHeading title={t(lang, 'limitations')} />
        <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5">
          <ul className="space-y-2.5 text-sm text-[var(--ink-body)] leading-relaxed">
            {limitations.map(([en, hi, sa], i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-[var(--accent-teal)] mt-0.5 tabular-nums">
                  0{i + 1}
                </span>
                <span>{lang === 'hi' ? hi : lang === 'sa' ? sa : en}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Classification Notice */}
      <section>
        <SectionHeading title={t(lang, 'classes')} />
        <NoticeBox variant="info">{t(lang, 'classification_notice')}</NoticeBox>
      </section>

      <Footnote lang={lang} />
    </div>
  );
}
