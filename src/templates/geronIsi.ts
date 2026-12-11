import type { IsiLibraryEntry } from './isiContent';
import { ISI_LOGO_MARKER } from '../utils/bannerExport';

/**
 * Geron_ISI: the RYTELO (imetelstat) Important Safety Information, copied from
 * the Geron C-US-RYT-IM-0395 banner, with its look: Source Sans, navy
 * headings, black copy, blue links, a grey thumb on an invisible track, the
 * Geron logo above the copyright lines and a blue "Prescribing Information ›"
 * bar pinned on top of the tray.
 */

export const GERON_HCP_URL = 'https://www.rytelohcp.com/';
export const GERON_PI_URL = 'https://pi.geron.com/products/US/pi/rytelo_pi.pdf';
const MED_GUIDE_URL = 'https://pi.geron.com/products/US/pi/rytelo_mg.pdf';
const MEDWATCH_URL = 'https://www.fda.gov/safety/medwatch-fda-safety-information-and-adverse-event-reporting-program';

/** Geron navy (headings, copy) and RYTELO orange. */
export const GERON_NAVY = '#083887';
export const GERON_ORANGE = '#FF6900';
const GERON_LINK = '#0070E0';
export const GERON_PI_BLUE = '#3953FF';
export const SOURCE_SANS = "'Source Sans 3', sans-serif";

const link = (href: string, label: string, bold = false) =>
    `<a href="${href}" target="_blank" style="text-decoration: underline; color: ${GERON_LINK};${bold ? ' font-weight: bold;' : ''}">${label}</a>`;

/**
 * A footnote mark hung in the left margin of its line, 5px before the text
 * (the original positions it absolutely next to the paragraph).
 */
const hangingMark = (mark: string, left: number, size: number, bold: boolean) =>
    `<span style="position: relative;"><span style="position: absolute; left: ${left}px; top: 0; font-size: ${size}px; line-height: 14px;${bold ? ' font-weight: 700;' : ''}">${mark}</span></span>`;

const MT13 = 'margin-top: 13px;';

export const GERON_ISI_TEXT = `<h2 style="${MT13} margin-bottom: 15px; line-height: 13px;"><span style="text-decoration: underline;">IMPORTANT SAFETY INFORMATION</span><br>WARNINGS AND PRECAUTIONS</h2>
<h2>Thrombocytopenia</h2>
<p>RYTELO<sup>&reg;</sup> can cause thrombocytopenia based on laboratory values. In the clinical trial, new or worsening Grade 3 or 4 decreased platelets occurred in 65% of patients with MDS treated with RYTELO.<br><br>Monitor patients with thrombocytopenia for bleeding. Monitor complete blood cell counts prior to initiation of RYTELO, weekly for the first two cycles, prior to each cycle thereafter, and as clinically indicated. Administer platelet transfusions as appropriate. Delay the next cycle and resume at the same or reduced dose, or discontinue as recommended.</p>
<h2 style="${MT13}">Neutropenia</h2>
<p>RYTELO can cause neutropenia based on laboratory values. In the clinical trial, new or worsening Grade 3 or 4 decreased neutrophils occurred in 72% of patients with MDS treated with RYTELO.<br><br>Monitor patients with Grade 3 or 4 neutropenia for infections, including sepsis. Monitor complete blood cell counts prior to initiation of RYTELO, weekly for the first two cycles, prior to each cycle thereafter, and as clinically indicated. Administer growth factors and anti-infective therapies for treatment or prophylaxis as appropriate. Delay the next cycle and resume at the same or reduced dose, or discontinue as recommended.</p>
<h2 style="${MT13}">Infusion-Related Reactions</h2>
<p>RYTELO can cause infusion-related reactions. In the clinical trial, infusion-related reactions occurred in 8% of patients with MDS treated with RYTELO; Grade 3 or 4 infusion-related reactions occurred in 1.7%, including hypertensive crisis (0.8%). The most common infusion-related reaction was headache (4.2%). Infusion-related reactions usually occur during or shortly after the end of the infusion.<br><br>Premedicate patients at least 30 minutes prior to infusion with diphenhydramine and hydrocortisone as recommended and monitor patients for at least one hour following the infusion as recommended. Manage symptoms of infusion-related reactions with supportive care and infusion interruptions, decrease infusion rate, or permanently discontinue as recommended.</p>
<h2 style="${MT13}">Embryo-Fetal Toxicity</h2>
<p>Based on animal findings, RYTELO can cause embryo-fetal harm when administered to a pregnant woman. Advise pregnant women of the potential risk to a fetus. Advise females of reproductive potential to use effective contraception during treatment with RYTELO and for 1 week after the last dose.</p>
<h2 style="${MT13}">ADVERSE REACTIONS</h2>
<p>Serious adverse reactions occurred in 32% of patients who received RYTELO. Serious adverse reactions in &gt;2% of patients included sepsis (4.2%), fracture (3.4%), cardiac failure (2.5%), and hemorrhage (2.5%). Fatal adverse reactions occurred in 0.8% of patients who received RYTELO, including sepsis (0.8%).<br><br>Most common adverse reactions (&ge;10% with a difference between arms of &gt;5% compared to placebo), including laboratory abnormalities, were decreased platelets, decreased white blood cells, decreased neutrophils, increased AST, increased alkaline phosphatase, increased ALT, fatigue, prolonged partial thromboplastin time, arthralgia/myalgia, COVID-19 infections, and headache.</p>
<p style="${MT13} font-weight: bold;">Please see full ${link(GERON_PI_URL, 'Prescribing Information')}, including ${link(MED_GUIDE_URL, 'Medication Guide')}.</p>
<p style="${MT13}">You are encouraged to report adverse events related to Geron products by calling 1-855-437-6664<br>(1-855-GERON-MI) (US only). If you prefer, you may contact the US Food and Drug Administration (FDA) directly. Visit ${link(MEDWATCH_URL, 'www.fda.gov/MedWatch', true)} or call <br>1-800-FDA-1088.</p>
<p style="${MT13}">${hangingMark('&dagger;', -5, 8, true)}<b>IMerge Phase 3 Study Design:</b> A double-blind, placebo-controlled clinical trial evaluating patients with ESA-relapsed, ESA-refractory, or ESA-ineligible LR-MDS (low or intermediate-1 as per IPSS criteria). Patients were randomized 2:1 to receive RYTELO (n=118) or placebo (n=60) and had not received prior treatment with either an HMA or lenalidomide and were non-del(5q). Supportive care, including RBC and platelet transfusions, myeloid growth factors, and iron chelation therapy, was administered as needed per investigator discretion.<sup>1,2</sup><br><br>${hangingMark('&Dagger;', -4, 7, false)}For certain patients with IPSS-R very low-, low-, or intermediate-risk MDS with non-del(5q) &plusmn; other cytogenetic abnormalities and with RS &lt;15% (or RS &lt;5% with an <i>SF3B1</i> mutation) with sEPO &gt;500 mU/mL.<sup>3</sup></p>
<p style="${MT13}"><b>Abbreviations:</b> ESA, erythropoiesis-stimulating agent; HMA, hypomethylating agent; IPSS, International Prognostic Scoring System; IPSS-R, Revised International Prognostic Scoring System; LR-MDS, lower-risk myelodysplastic syndromes; MDS, myelodysplastic syndromes; NCCN, National Comprehensive Cancer Network; RBC, red blood cell; RS, ring sideroblasts; sEPO, serum erythropoietin; <i>SF3B1</i>, splicing factor 3b subunit 1.</p>
<p style="${MT13}"><b>References:</b> <b>1.</b> RYTELO. Prescribing information. Geron Corp.; 2026. <b>2.</b> Platzbecker U and Santini V, et al. Imetelstat in patients with lower-risk myelodysplastic syndromes who have relapsed or are refractory to erythropoiesis-stimulating agents (IMerge): a multinational, randomised, double-blind, placebo-controlled, phase 3 trial. <i>Lancet</i>. 2024;403(10423):249-260. <b>3.</b> Referenced with permission from the NCCN Clinical Practice Guidelines in Oncology (NCCN Guidelines<sup>&reg;</sup>) for Myelodysplastic Syndromes V.3.2026. &copy; National Comprehensive Cancer Network, Inc. 2026. All rights reserved. Accessed September 17, 2026. To view the most recent and complete version of the guideline, go online to NCCN.org. NCCN makes no warranties of any kind whatsoever regarding their content, use or application and disclaims any responsibility for their application or use in any way.</p>
<div style="margin-top: 20px;">${ISI_LOGO_MARKER}</div>
<p style="margin-top: 17px; font-size: 10px;">&copy; 2026 Geron Corp. All rights reserved. GERON, GERON logo, RYTELO, and the RYTELO logo are registered trademarks of Geron Corporation.</p>
<p style="font-size: 10px; margin-bottom: 20px;">C-US-RYT-IM-0395 October 2026</p>`;

export const GERON_ISI: IsiLibraryEntry = {
    id: 'geron',
    name: 'Geron_ISI',
    client: 'Geron',
    description: 'RYTELO (imetelstat). Source Sans, navy headings, blue links, blue Prescribing Information bar.',
    content: {
        isiText: GERON_ISI_TEXT,
        fontSize: 12,
        fill: '#000000',
        isiFontFamily: SOURCE_SANS,
        isiHeadingColor: GERON_NAVY,
        isiTextColor: '#000000',
        isiLinkColor: GERON_LINK,
        // 266px copy column, as in the original (280px box, 10px / 4px padding).
        isiPaddingTop: 0,
        isiPaddingRight: 10,
        isiPaddingBottom: 10,
        isiPaddingLeft: 10,
        // No visible track: a 7 × 19 grey thumb, 10px below the PI bar (30px down the tray).
        isiScrollbarColor: '#ffffff',
        isiScrollbarTrackColor: '#d9dad8',
        isiScrollbarMarginTop: 10,
        isiScrollbarMarginRight: 3,
        isiScrollbarWidth: 8,
        isiScrollbarHeight: 71,
        isiScrollbarThumbWidth: 7,
        isiScrollbarThumbHeight: 19,
        // Drawn where the copy has its logo marker (above the copyright lines).
        isiLogoSrc: '/templates/geron-rytelo/geron.png',
        isiLogoWidth: 130,
        isiLogoPosition: 'bottom',
        // Prescribing Information, Medication Guide, MedWatch.
        isiTextClickTags: { 0: 'clickTag3', 1: 'clickTag4', 2: 'clickTag2' },
    },
    piStrip: {
        name: 'Prescribing Information',
        text: 'Prescribing Information  ›',
        fill: '#ffffff',
        fontSize: 10,
        fontWeight: 'bold',
        fontFamily: SOURCE_SANS,
        piBackground: GERON_PI_BLUE,
        piPaddingTop: 3,
        piPaddingRight: 5,
        piPaddingBottom: 3,
        piPaddingLeft: 11,
        piUnderline: false,
        height: 20,
        linkUrl: GERON_PI_URL,
        linkClickTag: 'clickTag3',
        linkTarget: '_blank',
    },
};
