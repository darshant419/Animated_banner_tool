import type { AnimationKeyframe, DesignElement } from '../store/designStore';
import type { BannerTemplate } from './emrTemplates';

/**
 * Rebuild of the ORSERDU "PIK3CA wild-type data" 300x250 animated banner
 * (MAT-US-ELA-01554) with the tool's own layers, so it can be edited, resized
 * and exported from here. Timings follow the original banner:
 *
 *   0.5s   glowing ring zooms in (and starts spinning — "Spin on top")
 *   1s     ORSERDU logo fades in
 *   2s     green indication bar fades in (out at 13s)
 *   3s     logo shrinks into the ring while the ring shrinks around it
 *   3.5s   patients photo, 4s "Actor portrayal." (both out at 8s)
 *   8.5s   ring zooms out large
 *   9s     headline puffs in out of a blur
 *   10s    "ORSERDU is NOT indicated…" fades in
 *   13.5s  yellow CTA slides up
 *   14.5s  ring glides to a stop
 *   15s    ISI starts auto-scrolling (ISI's own clock)
 */

const ASSET = '/templates/orserdu-pik3ca/';

const EFFICACY_URL = 'https://www.orserduhcp.com/efficacy/';
const MEDWATCH_URL = 'https://www.fda.gov/safety/medwatch-fda-safety-information-and-adverse-event-reporting-program';
const PI_URL = 'https://rxmenarinistemline.com/ORSERDU_elacestrant_Full_Prescribing_Information.pdf';

export const ORSERDU_PIK3CA_ISI_TEXT = `<h2 class="mb-7 mt-5 ">IMPORTANT SAFETY INFO & INDICATION </h2>
<p class="mb-10-title"><strong>Warnings and Precautions</strong></p>
<ul>
  <li class="mb-7"><strong>Dyslipidemia:</strong> Hypercholesterolemia and hypertriglyceridemia occurred in patients taking ORSERDU at an incidence of 30% and 27%, respectively. The incidence of Grade 3 and 4 hypercholesterolemia and hypertriglyceridemia were 0.9% and 2.2%, respectively. Monitor lipid profile prior to starting and periodically while taking ORSERDU.</li>
  <li class="mb-7"><strong>Embryo-Fetal Toxicity:</strong> Based on findings in animals and its mechanism of action, ORSERDU can cause fetal harm when administered to a pregnant woman. Advise pregnant women and females of reproductive potential of the potential risk to a fetus. Advise females of reproductive potential to use effective contraception during treatment with ORSERDU and for 1 week after the last dose. Advise male patients with female partners of reproductive potential to use effective contraception during treatment with ORSERDU and for 1 week after the last dose.</li>
</ul>
<p class="mb-10-title"><strong>Adverse Reactions</strong></p>
<ul>
  <li class="mb-7"><strong>Serious adverse reactions</strong> occurred in 12% of patients who received ORSERDU. Serious adverse reactions in &gt;1% of patients who received ORSERDU were musculoskeletal pain (1.7%) and nausea (1.3%). Fatal adverse reactions occurred in 1.7% of patients who received ORSERDU, including cardiac arrest, septic shock, diverticulitis, and unknown cause <br>(one patient each).</li>
  <li class="mb-7"><strong>The most common adverse reactions</strong> (&ge;10%), including laboratory abnormalities, of ORSERDU were musculoskeletal pain (41%), nausea (35%), increased cholesterol (30%), increased AST (29%), increased triglycerides (27%), fatigue (26%), decreased hemoglobin (26%), vomiting (19%), increased ALT (17%), decreased sodium (16%), increased creatinine (16%), decreased appetite (15%), diarrhea (13%), headache (12%), constipation (12%), abdominal pain (11%), hot flush (11%), and dyspepsia (10%).</li>
</ul>
<p class="mb-10-title"><strong>Drug Interactions</strong></p>
<ul>
  <li class="mb-7"><strong>Concomitant use with CYP3A4 inducers and/or inhibitors:</strong> Avoid concomitant use of strong or moderate CYP3A4 inhibitors with ORSERDU. Avoid concomitant use of strong or moderate CYP3A4 inducers with ORSERDU.</li>
</ul>
<p class="mb-10-title"><strong>Use in Specific Populations</strong></p>
<ul>
  <li class="mb-7"><strong>Lactation:</strong> Advise lactating women to not breastfeed during treatment with ORSERDU and for 1 week after the last dose.</li>
  <li class="mb-7"><strong>Hepatic Impairment:</strong> Avoid use of ORSERDU in patients with severe hepatic impairment (Child-Pugh C). Reduce the dose of ORSERDU in patients with moderate hepatic impairment (Child-Pugh B).</li>
</ul>
<p class="mb-10">The safety and effectiveness of ORSERDU in pediatric patients have not been established.</p>
<p class="mb-10">ORSERDU is available as 345 mg tablets and<br> 86 mg tablets.</p>
<p class="mb-10"><strong>To report SUSPECTED ADVERSE REACTIONS, contact Stemline Therapeutics, Inc. at 1-877-332-7961 or FDA at 1-800-FDA-1088 or<br><a href="${MEDWATCH_URL}" target="_blank" style="color:#000000;text-decoration:underline;word-break: break-all;">www.fda.gov/medwatch</a>.</strong></p>
<h2 class=" mt-5 " style="margin-bottom: 5px;">INDICATION</h2>
<p class="mb-10">ORSERDU (elacestrant) is indicated for the treatment of postmenopausal women or adult men with estrogen receptor (ER)-positive, human epidermal growth factor receptor 2 (HER2)-negative, <i>ESR1</i>-mutated advanced or metastatic breast cancer as detected by an FDA-authorized test, with disease progression following at least one line of endocrine therapy.</p>
<p class="mb-10" style="font-size:12px;line-height:14px;padding-left:0"><strong>Please see full <a href="${PI_URL}" target="_blank" style="color:#000000;text-decoration:underline;text-underline-offset: 1px;font-weight:bold;">Prescribing Information</a>, including Patient Information.</strong></p>
<p class="mb-10" style="font-size:10px;line-height:12px;padding-left:0;"><strong>Abbreviations:</strong> aBC, advanced breast cancer; ER+, estrogen receptor-positive; <i>ESR1</i>, estrogen receptor 1;<br>ET, endocrine therapy; HER2-, human epidermal growth factor receptor 2-negative; mBC, metastatic breast cancer; <i>PIK3CA</i>, phosphatidylinositol-4,5-bisphosphate 3-kinase catalytic subunit alpha.</p>
<p class="mb-2" style="font-size:7px;line-height:8px;color:#000; font-family: Lato, sans-serif;">ORSERDU is a registered trademark of the Menarini Group.</p>
<p class="mb-2" style="font-size:7px;line-height:8px;color:#000; font-family: Lato, sans-serif;">&copy; 2026 Stemline Therapeutics, Inc., a Menarini Group Company.</p>
<p style="font-size:7px;line-height:8px;color:#000; font-family: Lato, sans-serif;">All rights reserved. 09/26 MAT-US-ELA-01554</p>`;

/** A keyframe; every frame carries the full state so preview and export agree. */
const kf = (
    id: string,
    time: number,
    state: { x: number; y: number; scale?: number; opacity: number },
    easing: string,
): AnimationKeyframe => ({
    id,
    time,
    x: state.x,
    y: state.y,
    scaleX: state.scale ?? 1,
    scaleY: state.scale ?? 1,
    opacity: state.opacity,
    easing,
});

// Element x / y are the layer's rotation pivot (its centre).
const LOGO = { x: 151.3, y: 67 };
const LOGO_IN_RING = { x: 143.3, y: 80, scale: 0.3 };
const RING = { x: 151.5, y: 67.5 };

const elements: DesignElement[] = [
    {
        id: 'pik-bg', name: 'Background', type: 'image', x: 150, y: 81, width: 300, height: 162,
        src: ASSET + 'bg.jpg', naturalWidth: 600, naturalHeight: 340,
        // background-size: cover → the middle 324 px of the 340 px-tall image.
        crop: { x: 0, y: 8 / 340, width: 1, height: 324 / 340 },
    },
    {
        id: 'pik-logo', name: 'ORSERDU logo', type: 'image', x: LOGO.x, y: LOGO.y, width: 168.6, height: 76,
        src: ASSET + 'logonew.png', naturalWidth: 342, naturalHeight: 159,
        // Fade in at 1s, shrink into the ring at 3s, fade out at 8s.
        anim: {
            keyframes: [
                kf('pik-logo-0', 0, { ...LOGO, opacity: 0 }, 'power1.in'),
                kf('pik-logo-1', 1, { ...LOGO, opacity: 0 }, 'power1.in'),
                kf('pik-logo-2', 1.8, { ...LOGO, opacity: 100 }, 'power1.in'),
                kf('pik-logo-3', 3, { ...LOGO, opacity: 100 }, 'power1.in'),
                kf('pik-logo-4', 3.8, { ...LOGO_IN_RING, opacity: 100 }, 'power1.in'),
                kf('pik-logo-5', 8, { ...LOGO_IN_RING, opacity: 100 }, 'power1.in'),
                kf('pik-logo-6', 8.8, { ...LOGO_IN_RING, opacity: 0 }, 'power1.in'),
            ],
        },
    },
    {
        id: 'pik-hero', name: 'Patients photo', type: 'image', x: 146.5, y: 75.5, width: 315, height: 173,
        src: ASSET + 'hero_patient.png', naturalWidth: 870, naturalHeight: 620,
        // Only the part above the ISI shows (the original is clipped at 162 px).
        crop: { x: 0, y: 0, width: 1, height: 173 / 224 },
        enterAnimation: 'fade-in', enterDelay: 3.5, enterEasing: 'power1.in',
        exitAnimation: 'fade-out', exitDelay: 3.7, exitEasing: 'power1.in',
        animationDuration: 0.8,
    },
    {
        id: 'pik-headline', name: 'Headline', type: 'text', x: 150, y: 51.5, width: 180, height: 63,
        text: "Have you seen\nORSERDU's PIK3CA\nwild-type data?",
        richText: "Have you seen<br>ORSERDU's <i>PIK3CA</i><br>wild-type data?",
        fontSize: 18, fontWeight: 'bold', fontFamily: 'Arial, Helvetica, sans-serif', fill: '#ffffff',
        textAlign: 'center', lineHeight: 1.15,
        // Puff In now puffs out of a blur, like the original's puff-in-center.
        enterAnimation: 'puff-in-center', enterDelay: 9, enterEasing: 'power1.in', animationDuration: 1,
    },
    {
        id: 'pik-actor', name: 'Actor portrayal', type: 'text', x: 274, y: 113.5, width: 44, height: 8,
        text: 'Actor portrayal.', fontSize: 6, fontFamily: 'Arial, Helvetica, sans-serif', fill: '#ffffff',
        enterAnimation: 'fade-in', enterDelay: 4, enterEasing: 'power1.in',
        exitAnimation: 'fade-out', exitDelay: 3.2, exitEasing: 'power1.in',
        animationDuration: 0.8,
    },
    {
        id: 'pik-disclaimer', name: 'Not indicated disclaimer', type: 'text', x: 150, y: 101.5, width: 160, height: 24,
        text: 'ORSERDU is NOT indicated to\ntarget PIK3CA mutations.',
        richText: 'ORSERDU is NOT indicated to<br>target <i>PIK3CA</i> mutations.',
        fontSize: 10, fontWeight: 'bold', fontFamily: 'Arial, Helvetica, sans-serif', fill: '#ffffff',
        textAlign: 'center', lineHeight: 1.15,
        enterAnimation: 'fade-in', enterDelay: 10, enterEasing: 'power1.in', animationDuration: 0.8,
    },
    {
        id: 'pik-ring', name: 'Glowing ring', type: 'image', x: RING.x, y: RING.y, width: 127, height: 127,
        src: ASSET + 'orb2.png', naturalWidth: 753, naturalHeight: 753,
        // Zoom in at 0.5s, shrink around the logo at 3s, zoom out at 8.5s...
        anim: {
            keyframes: [
                kf('pik-ring-0', 0.45, { ...RING, scale: 0.1, opacity: 0 }, 'none'),
                kf('pik-ring-1', 0.5, { ...RING, scale: 0.1, opacity: 50 }, 'none'),
                kf('pik-ring-2', 1.3, { ...RING, scale: 2.92, opacity: 100 }, 'none'),
                kf('pik-ring-3', 3, { ...RING, scale: 2.92, opacity: 100 }, 'none'),
                kf('pik-ring-4', 3.8, { x: RING.x - 9, y: RING.y + 12, scale: 0.82, opacity: 100 }, 'none'),
                kf('pik-ring-5', 8.5, { x: RING.x - 9, y: RING.y + 12, scale: 0.82, opacity: 100 }, 'none'),
                kf('pik-ring-6', 9.3, { x: RING.x - 2, y: RING.y, scale: 4, opacity: 100 }, 'none'),
            ],
        },
        // ...while spinning the whole time (3.2s per turn), gliding to a stop at 14.5s.
        spin: { turnDuration: 3.2, direction: 'cw', start: 0.5, end: 14.5, stopEase: 0.6 },
    },
    {
        id: 'pik-indication', name: 'Indication bar', type: 'image', x: 150, y: 140.5, width: 300, height: 43,
        src: ASSET + 'indication.png', naturalWidth: 600, naturalHeight: 86,
        enterAnimation: 'fade-in', enterDelay: 2, enterEasing: 'power1.inOut',
        exitAnimation: 'fade-out', exitDelay: 10.2, exitEasing: 'power1.inOut',
        animationDuration: 0.8,
    },
    {
        id: 'pik-cta', name: 'CTA – Explore the subgroup data', type: 'image', x: 150, y: 140.5, width: 300, height: 43,
        src: ASSET + 'cta1.png', naturalWidth: 600, naturalHeight: 86,
        // Parked 500 px below the banner, slides up at 13.5s.
        anim: {
            keyframes: [
                kf('pik-cta-0', 0, { x: 150, y: 640.5, opacity: 100 }, 'power2.inOut'),
                kf('pik-cta-1', 13.5, { x: 150, y: 640.5, opacity: 100 }, 'power2.inOut'),
                kf('pik-cta-2', 14.4, { x: 150, y: 140.5, opacity: 100 }, 'power2.inOut'),
            ],
        },
    },
    {
        // The whole animated panel clicks through to clickTag1, like the
        // original. Transparent + locked, so canvas clicks pass through it.
        id: 'pik-click', name: 'Click area (clickTag1)', type: 'rect', x: 150, y: 81, width: 300, height: 162,
        fill: '#ffffff', opacity: 0, locked: true,
        linkUrl: EFFICACY_URL, linkClickTag: 'clickTag1', linkTarget: '_blank',
    },
    {
        id: 'pik-pi', name: 'Prescribing Information strip', type: 'piStrip', x: 150, y: 172, width: 300, height: 20,
        text: 'Prescribing Information', fill: '#000000', fontSize: 10, fontWeight: 'bold',
        piBackground: '#E8FFF9', piPaddingTop: 3, piPaddingRight: 5, piPaddingBottom: 5, piPaddingLeft: 11,
        linkUrl: PI_URL, linkClickTag: 'clickTag3', linkTarget: '_blank',
        dockedIsiId: 'pik-isi',
    },
    {
        id: 'pik-isi', name: 'ISI', type: 'isiScroll', x: 0, y: 162, width: 300, height: 88,
        isiText: ORSERDU_PIK3CA_ISI_TEXT, fontSize: 12, fill: '#006937',
        // Starts scrolling at 15s, slowly (100s top → bottom), back to top 3s after the end.
        isiAutoStart: true, isiStartDelay: 15, isiScrollDuration: 100, isiHoldDuration: 3,
        isiScrollbarColor: '#006937', isiScrollbarTrackColor: '#f2f2f2',
        isiLogoSrc: ASSET + 'isi-logo.png', isiLogoWidth: 187, isiLogoPosition: 'bottom',
        isiTextClickTags: { 0: 'clickTag2', 1: 'clickTag3' },
    },
];

export const ORSERDU_PIK3CA_TEMPLATE: BannerTemplate = {
    id: 'orserdu-pik3ca-animated-300x250',
    name: 'ORSERDU PIK3CA Animated',
    mode: 'animated',
    category: 'Animated / Medical',
    accent: '#006937',
    width: 300,
    height: 250,
    totalDuration: 15.5,
    loop: false,
    // The banner's end frame, captured from its own HTML export.
    thumbnail: ASSET + 'thumbnail.jpg',
    elements,
};
