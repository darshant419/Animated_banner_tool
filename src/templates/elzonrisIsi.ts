import type { IsiLibraryEntry } from './isiContent';
import { ISI_LOGO_MARKER } from '../utils/bannerExport';

/**
 * Elzonris_ISI: the ELZONRIS Important Safety Information, copied from the
 * MAT-US-TAG-00106-v2 banner, with its look: teal headings and links, grey
 * copy, a teal scrollbar with a light thumb and the Menarini / Stemline logo.
 */

export const ELZONRIS_PI_URL = 'http://pi.elzonris.com/';
const MEDWATCH_URL = 'https://www.fda.gov/safety/medwatch-fda-safety-information-and-adverse-event-reporting-program';
const STATE_DISCLOSURES_URL =
    'https://stemline.com/state-disclosures/?utm_source=Animated+banner&utm_medium=display&utm_campaign=branded_hcp_awareness_safety_na_8.24.2026_national&utm_content=Dr_Erba_animated_banner_MAT-US-TAG-00106-v2_';

/** ELZONRIS teal (headings, links, scrollbar) and grey body copy. */
export const ELZONRIS_GREEN = '#009877';
export const ELZONRIS_GREY = '#707070';

const link = (href: string, style: string, label: string) =>
    `<a href="${href}" target="_blank" style="${style}">${label}</a>`;

export const ELZONRIS_ISI_TEXT = `<h2 class="mb-7 mt-5">INDICATION</h2>
<ul>
  <li class="mb-7" style="color: #707070">ELZONRIS is a CD123-directed cytotoxin indicated for the treatment of blastic plasmacytoid dendritic cell neoplasm (BPDCN) in adults and in pediatric patients 2 years and older.</li>
</ul>
<h2 class="mb-7 mt-5">IMPORTANT SAFETY INFORMATION</h2>
<p style="color: #000"><strong>Boxed WARNING: CAPILLARY LEAK SYNDROME</strong></p>
<ul>
  <li class="mb-7" style="color: #000; font-weight: 600">Capillary Leak Syndrome (CLS), which may be life-threatening or fatal, can occur in patients receiving ELZONRIS. Monitor for signs and symptoms of CLS and take actions as recommended.</li>
</ul>
<h2 class="mb-7 mt-5">WARNINGS AND PRECAUTIONS</h2>
<p><strong>Capillary Leak Syndrome</strong></p>
<ul>
  <li class="mb-7">Capillary leak syndrome (CLS), including life-threatening and fatal cases, has been reported among patients treated with ELZONRIS. In patients receiving ELZONRIS in clinical trials, the overall incidence of CLS was 53% (65/122), including Grade 1 or 2 in 43% (52/122) of patients, Grade 3 in 7% (8/122) of patients, Grade 4 in 1% (1/122) of patients, and four fatalities (3%). The median time to onset was <br>4 days (range-1 to 46 days), and all but 5 patients experienced an event in Cycle 1.</li>
  <li class="mb-7">Before initiating therapy with ELZONRIS, ensure that the patient has adequate cardiac function and serum albumin is greater than or equal to 3.2 g/dL. During treatment with ELZONRIS, monitor serum albumin levels prior to the initiation of each dose of ELZONRIS and as indicated clinically thereafter, and assess patients for other signs or symptoms of CLS, including weight gain, new onset or worsening edema, including pulmonary edema, hypotension or hemodynamic instability.</li>
</ul>
<p><strong>Hypersensitivity Reactions</strong></p>
<ul>
  <li class="mb-7">ELZONRIS can cause severe hypersensitivity reactions. In patients receiving ELZONRIS in clinical trials, hypersensitivity reactions were reported in 43% (53/122) of patients treated with ELZONRIS and were Grade &ge; 3 in 7% (9/122). Manifestations of hypersensitivity reported in <br>&ge; 5% of patients include rash, pruritus, and stomatitis. Monitor patients for hypersensitivity reactions during treatment with ELZONRIS. Interrupt ELZONRIS infusion and provide supportive care as needed if a hypersensitivity reaction should occur.</li>
</ul>
<p><strong>Hepatotoxicity</strong></p>
<ul>
  <li class="mb-7">Treatment with ELZONRIS was associated with elevations in liver enzymes. In patients receiving ELZONRIS in clinical trials, elevations in ALT occurred in 79% (96/122) and elevations in AST occurred in 76% (93/122). Grade 3 ALT elevations were reported in 26% (32/122) of patients. Grade 3 AST elevations were reported in 30% (36/122) and Grade 4 AST elevations were reported in 3% (4/122) of patients. Elevated liver enzymes occurred in the majority of patients in Cycle 1 and were reversible following dose interruption.</li>
  <li class="mb-7">Monitor alanine aminotransferase (ALT) and aspartate aminotransferase (AST) prior to each infusion with ELZONRIS. Withhold ELZONRIS temporarily if the transaminases rise to greater than 5 times the upper limit of normal and resume treatment upon normalization or when resolved.</li>
</ul>
<p style="color: #009877"><strong>ADVERSE REACTIONS:</strong></p>
<p class="mb-7" style="font-size:10px;line-height:12px;padding-left:0;">Most common adverse reactions (incidence <br>&ge; 30%) are capillary leak syndrome, nausea, fatigue, pyrexia, peripheral edema, and weight increase. Most common laboratory abnormalities (incidence &ge; 50%) are decreases in albumin, platelets, hemoglobin, calcium, and sodium, and increases in glucose, ALT and AST.</p>
<p class="mb-10" style="font-size: 12px; line-height: 16px; padding-left: 0"><strong>Please see Full ${link(ELZONRIS_PI_URL, 'color: #009877; text-decoration: underline; text-underline-offset: 1px; font-weight: bold', 'Prescribing Information')}, including Boxed WARNING.</strong></p>
<p class="mb-10">To report SUSPECTED ADVERSE REACTIONS, contact Stemline Therapeutics, Inc. at <b>1&zwj;-&zwj;8&zwj;7&zwj;7&zwj;-&zwj;3&zwj;3&zwj;2&zwj;-&zwj;7&zwj;9&zwj;6&zwj;1</b> or contact the FDA at<br><b>1-800-FDA-1088</b> or ${link(MEDWATCH_URL, 'color: #009877; text-decoration: underline; word-break: break-all; font-weight: 600', 'www.fda.gov/medwatch')}.</p>
<p class="mb-10" style="font-size: 12px; line-height: 16px; padding-left: 0">For State pricing disclosures for ELZONRIS<sup>&reg;</sup> (tagraxofusp-erzs), please click ${link(STATE_DISCLOSURES_URL, 'color: #009877; text-decoration: underline', 'HERE')}<b style="color: #707070">.</b></p>
<p class="mb-10" style="font-size:10px;line-height:12px;padding-left:0;"><strong>Abbreviations: </strong>BPDCN, blastic plasmacytoid dendritic cell neoplasm; CD, cluster of differentiation; CLS, capillary leak syndrome.</p>
<p class="mb-10" style="font-size:10px;line-height:12px;padding-left:0;"><strong>References: 1. </strong>Pemmaraju N, Deconinck E, Mehta P, et al. Recent advances in the biology and CD123-directed treatment of blastic plasmacytoid dendritic cell neoplasm. <i>Clin Lymphoma Myeloma Leuk</i>. 2024;24(4):e130-e137.<br><b>2.</b> ELZONRIS [prescribing information]. New York, NY: Stemline Therapeutics, Inc.; July 2023.</p>
<div class="mb-10">${ISI_LOGO_MARKER}</div>
<p class="mb-10" style="font-size: 8px; line-height: 10px; color: #707070; font-family: Lato, sans-serif">ELZONRIS is a registered trademark of Stemline Therapeutics, Inc.<br>&copy; 2026 Stemline Therapeutics, Inc., a Menarini Group Company. <br>All rights reserved. 08/26 MAT-US-TAG-00106-v2</p>`;

export const ELZONRIS_ISI: IsiLibraryEntry = {
    id: 'elzonris',
    name: 'Elzonris_ISI',
    client: 'Elzonris',
    description: 'ELZONRIS (tagraxofusp-erzs), Boxed WARNING: CLS. Teal headings, grey copy, Menarini / Stemline logo.',
    content: {
        isiText: ELZONRIS_ISI_TEXT,
        fontSize: 12,
        fill: ELZONRIS_GREY,
        isiHeadingColor: ELZONRIS_GREEN,
        isiTextColor: ELZONRIS_GREY,
        isiBulletColor: ELZONRIS_GREY,
        isiLinkColor: ELZONRIS_GREEN,
        isiPaddingTop: 0,
        isiPaddingRight: 4,
        isiPaddingBottom: 10,
        isiPaddingLeft: 10,
        isiBulletSpacing: 7,
        // Teal track with a light thumb, 5px from the top, 8px from the right.
        isiScrollbarColor: ELZONRIS_GREEN,
        isiScrollbarTrackColor: '#f2f2f2',
        isiScrollbarMarginTop: 5,
        isiScrollbarMarginRight: 8,
        isiScrollbarWidth: 8,
        isiScrollbarHeight: 88,
        isiLogoSrc: '/templates/elzonris-dr-erba/isi-logo.png',
        isiLogoWidth: 187,
        isiLogoPosition: 'bottom',
        // Prescribing Information, MedWatch, State pricing disclosures.
        isiTextClickTags: { 0: 'clickTag2', 1: 'clickTag3', 2: 'clickTag4' },
    },
};
