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
  extendedCount = 1414,
  stationCount = 306,
  indoreCompositeDays = 1978,
  indoreActiveStations = 7,
  paleoFileCount = 13,
  paleoSahiyaPoints = 2592,
  paleoMawmluhPoints = 826,
  imdOnsetYears = 157,
  imdLrfYears = 39,
}: {
  lang: Language;
  archiveCount: number;
  ruleCount: number;
  extendedCount?: number;
  stationCount?: number;
  indoreCompositeDays?: number;
  indoreActiveStations?: number;
  paleoFileCount?: number;
  paleoSahiyaPoints?: number;
  paleoMawmluhPoints?: number;
  imdOnsetYears?: number;
  imdLrfYears?: number;
}) {
  const steps = [
    {
      step: 1,
      name: t(lang, 'methods_data'),
      status: t(lang, 'ready'),
      evaluated: true,
      description:
        lang === 'hi'
          ? `IITM की 1813–2006 (8 क्षेत्रीय श्रृंखलाएँ, ${extendedCount.toLocaleString()} क्षेत्र-वर्ष), 1871–2016 समरूप श्रृंखला (${stationCount} केंद्र), IMD इंदौर दैनिक वर्षा (${indoreActiveStations} केंद्र, ${indoreCompositeDays.toLocaleString()} दिन), ${paleoFileCount} NOAA/SISALv3 स्पेलियोथेम δ¹⁸O अभिलेख, केरल मानसून आगमन (${imdOnsetYears} वर्ष, 1870–2026), तथा आधिकारिक IMD अखिल-भारत LRF पूर्वानुमान (${imdLrfYears} वर्ष, 1988–2026)।`
          : lang === 'sa'
            ? `IITM 1813–2006 (${extendedCount.toLocaleString()} क्षेत्र-वर्षाणि), 1871–2016 (${stationCount} केन्द्राणि), IMD इन्दौर-दैनिकवृष्टिः (${indoreCompositeDays.toLocaleString()} दिनानि), ${paleoFileCount} NOAA/SISALv3 पुराजलवायु-अभिलेखाः, केरल-आगमनतिथयः (${imdOnsetYears} वर्षाणि, 1870–2026), तथा आधिकारिक-IMD LRF पूर्वानुमानानि (${imdLrfYears} वर्षाणि, 1988–2026)।`
            : `IITM Longest Instrumental Series (1813–2006 across 8 macro-regions; ${extendedCount.toLocaleString()} region-years), 306-station IITM Homogeneous Series (1871–2016), official IMD NDCQ-2026-08-096 Indore District Daily Rainfall (${indoreActiveStations}/8 active stations; ${indoreCompositeDays.toLocaleString()} composite days, 2020–2025), ${paleoFileCount} NOAA WDS-Paleo / SISALv3 speleothem δ¹⁸O archives (Sahiya 3756 BCE–2006 CE & Mawmluh 1081–1906 CE), Kerala Monsoon Onset series (${imdOnsetYears} yrs: 1870–1900 reconstructed + 1901–2026 official IMD; 2005–2026 operational onset forecasts), and Official IMD All-India JJAS LRF quantitative forecasts vs. actuals (${imdLrfYears} yrs, 1988–2026).`,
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
          ? '14 ग्रंथों (2,670 नियम; गैर-खगोलीय संकेत बाहर) से 20 शुद्ध खगोलीय नियम IITM 1813–2006 के 8 क्षेत्रों (160 परीक्षण), 1871–2016, IMD इंदौर के 610 दैनिक JJAS दिनों (7 परीक्षण), तथा मावलुह (1081–1906 CE) व सहिया (500–2006 CE) पुराजलवायु δ¹⁸O श्रृंखलाओं (14 पूर्व-वाद्य दीर्घकालीन परीक्षण, U/Th आयु-त्रुटि संवेदनशीलता सहित) पर जाँचे गए।'
          : lang === 'sa'
            ? 'चतुर्दशभ्यः ग्रन्थेभ्यः (2,670 नियमाः) २० शुद्धखगोलनियमाः IITM 1813–2006 अष्टक्षेत्रेषु (160 परीक्षणानि), IMD इन्दौर-६१० JJAS दिनेषु (7 परीक्षणानि), तथा मावलुह-सहिया-पुराजलवायु-श्रृङ्खलासु (14 दीर्घकालीन-परीक्षणानि) परीक्षिताः।'
            : '20 strictly pre-31-May pure astronomical rules across 14 corpora (2,670 catalogued rules; non-astro terms strictly excluded/logged) evaluated on all 8 IITM 1813–2006 regions (160 locked tests, m_global = 2,560) and Homogeneous All-India (1871–2016), plus 7 daily rules on 610 IMD Indore JJAS days (2020–2024) and 14 long-horizon pre-instrumental tests on Mawmluh (1081–1906 CE) & Sahiya (500–2006 CE) speleothem δ¹⁸O records (with 1,000-rep circular shift, 10-yr block bootstrap, 200-rep U/Th age-jitter sensitivity, and BH-FDR).',
    },
    {
      step: 6,
      name:
        lang === 'hi'
          ? 'भाग A · वर्गीकरण प्रदर्शन और कन्फ्यूज़न मैट्रिक्स'
          : lang === 'sa'
            ? 'भागः A · वर्गीकरण-दक्षता संभ्रम-सारणी च'
            : 'Part A · Classification Performance & Confusion Matrices',
      status: t(lang, 'ready'),
      evaluated: true,
      description:
        lang === 'hi'
          ? 'प्रत्येक मॉडल (1996–2016 होल्डआउट व 1966–2016 विस्तारित CV), आधिकारिक IMD LRF (1988–2026, ±4% एवं ±10% मानक), और 16 पारंपरिक नियमों के लिए सटीकता, संतुलित सटीकता, F1-स्कोर, सामान्यीकृत HSS, तथा 3×3 कन्फ्यूज़न मैट्रिक्स; साथ ही आधुनिक IMD अवशिष्टों (residuals) पर पारंपरिक सुधार परीक्षण।'
          : lang === 'sa'
            ? 'प्रत्येक-प्रतिरूपस्य, आधिकारिक-IMD LRF (1988–2026), १६ पारम्परिक-नियमानां च कृते यथार्थता, सन्तुलित-यथार्थता, F1, सामान्यीकृत-HSS, 3×3 संभ्रम-सारणी, तथा आधुनिक-IMD अवशिष्ट-संशोधनपरीक्षणं च गणितानि।'
            : 'Overall Accuracy, Macro & Per-Class Precision, Recall, F1-score, Balanced Accuracy, Generalised 3-Class HSS, and full 3×3 Confusion Matrices across all traditional, ML, and official IMD Operational LRF models (1988–2026 across 4 historical eras under both IMD ±4% and App ±10% schemes), plus causal Expanding-Origin & LOO Residual-Correction tests evaluating whether classical rules can reduce modern IMD forecast residuals.',
    },
    {
      step: 7,
      name:
        lang === 'hi'
          ? 'भाग B · सांख्यिकीय संबंध (रैखिक, एकदिष्ट, श्रेणीबद्ध और लैग्ड)'
          : lang === 'sa'
            ? 'भागः B · सांख्यिकीय-सम्बन्धः (रैखिकः, एकदिष्टः, वर्गीयः, कालविलम्बश्च)'
            : 'Part B · Statistical Association (Pearson, Spearman, Chi-Square & Lagged)',
      status: t(lang, 'ready'),
      evaluated: true,
      description:
        lang === 'hi'
          ? '1871–2016 (n = 146 वर्ष) के लिए 16 खगोलीय संकेतकों और देखे गए JJAS/MAM/ANN वर्षा के बीच पियर्सन r (रैखिक), स्पीयरमैन ρ (एकदिष्ट), काई-स्क्वायर χ² व क्रैमर V (श्रेणीबद्ध), BH-FDR सुधार, तथा k = −2 से +2 वर्ष के लैग्ड सहसंबंध।'
          : lang === 'sa'
            ? '1871–2016 (n = 146 वर्षाणि) मध्ये १६ खगोलसंकेतकानां दृष्ट-JJAS/MAM/ANN वृष्ट्या सह पियर्सन् r, स्पीयरमैन् ρ, काई-वर्गः χ² तथा क्रैमर् V, BH-FDR संशोधनम्, तथा k = −2 तः +2 वर्षपर्यन्तं कालविलम्ब-सहसम्बन्धः।'
            : 'Across 146 historical seasons (1871–2016) and all 6 regions against Monsoon (JJAS), Pre-Monsoon (MAM), and Annual (ANN) rainfall: Pearson r (linear, exact t-test p), Spearman ρ (monotonic rank correlation with tie correction), Chi-square χ² independence & Cramér’s V effect size against 3-class categories, Benjamini–Hochberg FDR q-values, and lagged cross-correlations at k = −2, −1, 0, +1, +2 years.',
    },
    {
      step: 8,
      name:
        lang === 'hi'
          ? 'भविष्य के पारंपरिक ज्ञान अपडेट के लिए स्वचालित पुन: विश्लेषण'
          : lang === 'sa'
            ? 'भविष्यत्-पारम्परिकज्ञान-संशोधनाय स्वचालित-पुनर्विश्लेषणम्'
            : 'Automated Re-Analysis Protocol for Future TK Updates',
      status: t(lang, 'ready'),
      evaluated: true,
      description:
        lang === 'hi'
          ? 'भविष्य में किसी भी नए या संशोधित पारंपरिक ज्ञान नियम/संकेतक को सीधे "परिणाम" टैब में CSV अपलोड करके उसी भाग A और भाग B परीक्षण से गुज़ारा जा सकता है, या संपूर्ण 5-विधि व एब्लेशन पाइपलाइन को पुनः चलाने के लिए `npm run analyze:tk` निष्पादित किया जा सकता है।'
          : lang === 'sa'
            ? 'भविष्यति कस्यचित् नवीनस्य पारम्परिकज्ञान-संकेतकस्य परीक्षणार्थं "परिणामाः" पटले CSV-सञ्चिकाम् आरोप्य सद्यः एव भाग-A-B परिणामाः अद्यतनीकर्तुं शक्यन्ते, अथवा सम्पूर्ण-पाइपलाइन्-पुनर्निष्पादनाय `npm run analyze:tk` प्रयोक्तव्यम्।'
            : 'Every future Traditional Knowledge (TK) update is guaranteed to pass through the exact same statistical pipeline: either upload a `year` + indicator CSV directly in the Results tab for instant live Part A/Part B re-analysis, or run `npm run analyze:tk` to regenerate all ablation, 5-method time-series validation, confusion matrix, and association CSVs automatically.',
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
      'The 2,670 astronomical rules span 14 uploaded corpora. Across 160 locked rule-region tests on all 8 IITM 1813–2006 regions (m_global = 2,560), 20 tests on Homogeneous All-India 1871–2016 (m = 320), 7 daily tests on IMD Indore District (610 JJAS days), 14 pre-instrumental speleothem tests, 8 Kerala onset timing tests (1870–2026), and 18 Traditional-to-Modern IMD residual-correction tests, 0 rules survive BH-FDR. Adding traditional indicators to modern IMD All-India LRF forecasts degrades OOS RMSE (8.05% → 8.85–9.50% LPA). Source audit: MANPUR(TAPPA) had 0 rows; SAH-A/SAH-B were chronology-only; pre-1901 Kerala onset (1870–1900) is reconstructed by Ananthakrishnan & Soman (1989).',
      '2,670 खगोलीय नियम 14 ग्रंथों से हैं। IITM 1813–2006 (160), 1871–2016 (20), IMD इंदौर दैनिक (7), पुराजलवायु (14), केरल आगमन (8), और आधुनिक IMD अवशिष्ट-सुधार परीक्षणों (18) में 0 नियम BH-FDR में उत्तीर्ण हुए। आधुनिक IMD वर्षा पूर्वानुमान में पारंपरिक संकेतक जोड़ने से OOS RMSE बिगड़ता है (8.05% → 8.85–9.50%)।',
      '2,670 खगोलनियमाः चतुर्दशभ्यः ग्रन्थेभ्यः गृहीताः। IITM 1813–2006 (160), 1871–2016 (20), IMD इन्दौर (7), पुराजलवायु (14), केरल-आगमन (8), तथा आधुनिक-IMD अवशिष्ट-संशोधनपरीक्षणेषु (18) ० नियमः BH-FDR प्राप्तवान्।',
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

      {/* Statistical & Validation Formula Reference Matrix */}
      <section className="mb-7">
        <SectionHeading
          title="Evaluation & Statistical Formula Reference"
          subtitle="Exact mathematical definitions implemented in the Results and AI Model Lab suites"
        />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-2">
            <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-teal)] font-semibold">
              Part A · Classification Metrics
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--ink-body)] leading-relaxed">
              <li>
                <strong className="text-[var(--ink-primary)]">Accuracy:</strong>{' '}
                (TP + TN) / N across 3 classes (Below &lt; −10%, Near ±10%, Above &gt; +10%).
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">Balanced Accuracy:</strong>{' '}
                Macro-averaged Recall = (1/K) Σ Recall_k; guards against majority-class inflation.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">Precision, Recall & F1:</strong>{' '}
                Per-class TP/(TP+FP), TP/(TP+FN), and harmonic mean 2PR/(P+R) + full 3×3 Confusion Matrix.
              </li>
            </ul>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-2">
            <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-blue)] font-semibold">
              Part B · Statistical Associations
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--ink-body)] leading-relaxed">
              <li>
                <strong className="text-[var(--ink-primary)]">Pearson r & Spearman ρ:</strong>{' '}
                Linear & mid-rank monotonic correlations with exact two-sided t-distribution p-values and BH-FDR q-values.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">Chi-Square & Cramér’s V:</strong>{' '}
                χ² = Σ (O−E)²/E across contingency tables; V = √(χ² / (N · min(r−1, c−1))).
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">Lagged Correlation:</strong>{' '}
                Cross-correlation of indicator(t) vs JJAS(t+k) across k ∈ {'{−2, −1, 0, +1, +2}'} yrs.
              </li>
            </ul>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-4 space-y-2">
            <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-amber)] font-semibold">
              Formulas A–H · Falsifiable Jyotiṣa Verification
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--ink-body)] leading-relaxed">
              <li>
                <strong className="text-[var(--ink-primary)]">A. Precession Drift:</strong>{' '}
                Δλ(t) = p·(t−t₀) (IAU p = 50.28796″/yr), Δd = (Δλ/360°)·365.2422 d; Lahiri, Raman, KP &amp; Tropical.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">B–E. Verification Scores:</strong>{' '}
                Binary H, FAR, F, HSS, PSS, ETS; Brier BS/BSS (cal base rate), ROC-AUC, MSESS &amp; Generalised 3-Class HSS.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">F–H. Uncertainty, Paleo G &amp; Lock:</strong>{' '}
                L = round(n^(1/3)) 10k Block Bootstrap, 10k Perm p, N_eff = N(1−r₁)/(1+r₁), BH-FDR; Formula G speleothem Monsoon Moisture Index M_z = −z(δ¹⁸O) (+ = wetter, − = drier), OLS/Sen slopes, Mann–Kendall Z/p, 1,000-rep U/Th MC resampling; Calibration-locked Held-Out.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Data Provenance + Stored Examination Archive + Classical Astronomical Corpus */}
      <section className="mb-6">
        <SectionHeading title={t(lang, 'project_data')} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[var(--ink-primary)] text-[15px]">
                IITM Instrumental Rainfall Archives (1813–2016)
              </span>
              <span className="font-mono text-xs text-[var(--accent-teal)] tabular-nums">
                {stationCount} stns
              </span>
            </div>
            <p className="text-sm text-[var(--ink-body)] leading-relaxed">
              {lang === 'hi'
                ? `IITM 1813–2006 (8 क्षेत्रीय दीर्घकालीन श्रृंखलाएँ, ${extendedCount.toLocaleString()} क्षेत्र-वर्ष) तथा 1871–2016 समरूप क्षेत्रीय डेटा (${stationCount} वर्षा-मापी केंद्र, 32 उप-विभाग)।`
                : lang === 'sa'
                  ? `IITM 1813–2006 (अष्ट क्षेत्राणि, ${extendedCount.toLocaleString()} क्षेत्र-वर्षाणि) तथा 1871–2016 समरूप-दत्तांशः (${stationCount} केन्द्राणि, 32 उपविभागाः)।`
                  : `Uploaded IITM Longest Instrumental Series (1813–2006 across AI, SPI, WPI, NWI, NEI, NCI, NMI, EPI; ${extendedCount.toLocaleString()} valid region-years) paired with the 306-station Homogeneous Series (1871–2016, 876 rows) and ${stationCount}-station coordinates catalog across 32 subdivisions.`}
            </p>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[var(--ink-primary)] text-[15px]">
                IMD Daily Station Rainfall · Indore District (NDCQ-2026-08-096)
              </span>
              <span className="font-mono text-xs text-[var(--accent-teal)] tabular-nums">
                {indoreActiveStations}/8 stns · {indoreCompositeDays.toLocaleString()}d
              </span>
            </div>
            <p className="text-sm text-[var(--ink-body)] leading-relaxed">
              8 official IMD daily station CSVs for Indore District, Madhya Pradesh
              (2020-01-01 to 2025-05-31): Gautampura, Depalpur, Mhow, Sanwer, Indore
              Obsy, Indore AWS, Hatod (Jul–Dec 2023 partial), and Manpur Tappa (empty
              file, 0 rows logged). Powers 610-day JJAS daily-scale lunar/nakṣatra/tithi
              verification via 7-day circular block bootstrap and circular-shift nulls.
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
                Classical Astronomical Rule Corpus (14 Texts)
              </span>
              <span className="font-mono text-xs text-[var(--accent-teal)] tabular-nums">
                {ruleCount.toLocaleString()} rules
              </span>
            </div>
            <p className="text-sm text-[var(--ink-body)] leading-relaxed">
              Astronomical monsoon &amp; crop rules across 14 uploaded texts:
              Kṛṣi Parāśara (18), Bṛhat Saṃhitā (200), Nāradīya Mayūracitra
              (205), Narapati Jayacaryā (56), Gārgī Saṃhitā (95), Gurusaṃhitā
              (252), Meghamālā (387), Meghamahodaya (517), Kādambinī (735),
              Rājasthānī Proverbs (73), Khanār Bacan (27), Bhadrabāhu Saṃhitā
              (43), Śārdūlakarṇāvadāna (35), and ICAR/CRIDA ITK (27). Mixed rules
              have wind, cloud, lightning, halo, animal &amp; plant clauses
              explicitly logged and excluded during hypothesis testing.
            </p>
          </div>
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-2 md:col-span-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[var(--ink-primary)] text-[15px]">
                Paleoclimate Speleothem δ¹⁸O Archives · NOAA WDS-Paleo / SISALv3 ({paleoFileCount} Files)
              </span>
              <span className="font-mono text-xs text-[var(--accent-teal)] tabular-nums">
                3756 BCE–2006 CE · {(paleoSahiyaPoints + paleoMawmluhPoints).toLocaleString()} master pts
              </span>
            </div>
            <p className="text-sm text-[var(--ink-body)] leading-relaxed">
              Two multi-millennial Indian Summer Monsoon cave records parsed verbatim from official NOAA/SISALv3 headers:
              <strong> Sahiya Cave, Uttarakhand</strong> (Sinha et al. 2015, <em>Nat. Commun.</em>, DOI{' '}
              <span className="font-mono">10.1038/ncomms7309</span>, NOAA-40780: <span className="font-mono">SAH-AB_2023</span>{' '}
              920 BCE–2006 CE; plus Kathayat et al. 2017, <em>Sci. Adv.</em>, DOI{' '}
              <span className="font-mono">10.1126/sciadv.1701296</span>, NOAA-40715: <span className="font-mono">SAH-2</span>{' '}
              Holocene extension to 3756 BCE) and <strong>Mawmluh Cave, Meghalaya</strong> (Kathayat et al. 2022,{' '}
              <em>PNAS</em>, DOI <span className="font-mono">10.1073/pnas.2207487119</span>, NOAA-36774: detrended annual{' '}
              <span className="font-mono">MAW-Comp-Z</span> 1081–1906 CE). Strict audit flags{' '}
              <span className="font-mono">SAH-A/SAH-B</span> (chronology-only, 0 isotopes),{' '}
              <span className="font-mono">SAH-AB</span> (superseded), and <span className="font-mono">SAH-6</span> (2 hiatuses).
            </p>
          </div>
          <div className="bg-[var(--bg-surface)] border border-[var(--border-card)] rounded-lg p-5 space-y-2 md:col-span-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[var(--ink-primary)] text-[15px]">
                Official IMD Kerala Monsoon Onset (1870–2026) &amp; Operational All-India LRF Benchmarks (1988–2026)
              </span>
              <span className="font-mono text-xs text-[var(--accent-teal)] tabular-nums">
                {imdOnsetYears} onset yrs · {imdLrfYears} LRF yrs
              </span>
            </div>
            <p className="text-sm text-[var(--ink-body)] leading-relaxed">
              Combines <strong>Pre-1901 Reconstructed Kerala Onset</strong> (1870–1900, Ananthakrishnan &amp; Soman, 1989)
              with <strong>Official IMD Kerala Onset Dates</strong> (1901–2026, n = 126),{' '}
              <strong>Official IMD Operational Onset Forecasts</strong> (2005–2026, n = 22; ±4-day hit rate 90.9%, MAE 2.77 d),
              and <strong>Official IMD Quantitative All-India JJAS LRF Forecasts</strong> (1988–2026, n = 39 across Power Regression,
              SEFS, and 2021–2026 Hybrid Dynamical MME eras; MME MAE 2.27% LPA, r = +0.987). Powers head-to-head Traditional vs. Modern
              verification and causal Expanding-Origin / LOO residual-correction testing.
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
