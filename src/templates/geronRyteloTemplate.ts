import type { AnimationKeyframe, DesignElement } from '../store/designStore';
import type { BannerTemplate } from './emrTemplates';
import { GERON_HCP_URL, GERON_ISI, GERON_NAVY, GERON_ORANGE, SOURCE_SANS } from './geronIsi';
import { createDockedPiStrip } from './isiContent';

/**
 * Rebuild of the Geron RYTELO (imetelstat) "High sEPO in LR-MDS" 300x250
 * animated banner (C-US-RYT-IM-0395) with the tool's own layers. Positions
 * were measured in the original page; fades are 0.8s ease-in-out like its
 * CSS transitions:
 *
 *   0–17s  sky drifts 199px left (ease-out)
 *   1.5s   "High sEPO* in LR-MDS – where do you go next?" (out at 3s)
 *   3.7s   RYTELO logo + indication copy (copy out at 7s)
 *   4.4s   ISI tray slides up from below the banner (1.2s)
 *   7.6s   logo shrinks into the bottom-right corner
 *   8.7s   orange "Primary endpoint" bar + 39.8% vs 15% results (out at 11s)
 *   9.5s   "Learn more" button
 *   11.7s  NCCN Guidelines recommendation frame
 *   15s    ISI starts auto-scrolling (ISI's own clock)
 */

const ASSET = '/templates/geron-rytelo/';

const FADE_TIME = 0.8;
const EASE = 'power1.inOut';
const FADE = { animationDuration: FADE_TIME, enterAnimation: 'fade-in', enterEasing: EASE } as const;
const FADE_OUT = { exitAnimation: 'fade-out', exitEasing: EASE } as const;
/** Fades in at `inAt` and, when given, out at `outAt` (seconds). */
const fade = (inAt: number, outAt?: number) =>
    outAt === undefined
        ? { ...FADE, enterDelay: inAt }
        : { ...FADE, ...FADE_OUT, enterDelay: inAt, exitDelay: Math.round((outAt - inAt - FADE_TIME) * 100) / 100 };

const kf = (id: string, time: number, s: { x: number; y: number; scale?: number; opacity: number }, easing = EASE): AnimationKeyframe => ({
    id, time, x: s.x, y: s.y, scaleX: s.scale ?? 1, scaleY: s.scale ?? 1, opacity: s.opacity, easing,
});

/**
 * A text layer from its measured CSS box (left, top, width, height), with a
 * little room so the same font never wraps early. Centred text grows on both
 * sides, so its middle stays put.
 */
const textBox = (left: number, top: number, width: number, height: number, align: 'left' | 'center' = 'left') => {
    const w = width + 4;
    const l = align === 'center' ? left - 2 : left;
    const h = height + 2;
    return { x: Math.round((l + w / 2) * 100) / 100, y: Math.round((top + h / 2) * 100) / 100, width: w, height: h, textAlign: align };
};

const TEXT = { type: 'text' as const, fontFamily: SOURCE_SANS, fill: GERON_NAVY };
const ORANGE = (html: string, extra = '') => `<span style="color: ${GERON_ORANGE};${extra}">${html}</span>`;
/** A span on the block's fixed 14px lines (big numbers in the results). */
const SIZED = (px: number, html: string, bold = false) =>
    `<span style="font-size: ${px}px; line-height: 14px;${bold ? ' font-weight: 700;' : ''}">${html}</span>`;

// Logo: 145 × 45 at (77, 16); at 7.6s it shrinks to 55% into the corner.
const LOGO = { x: 149.5, y: 38.5 };
const LOGO_CORNER = { x: 244.65, y: 139.1, scale: 0.55 };

const elements: DesignElement[] = [
    {
        // 501 × 250, drifting from left 0 to left -199 over 17s (ease-out).
        id: 'ger-sky', name: 'Sky', type: 'image', x: 250.5, y: 125, width: 501, height: 250,
        src: ASSET + 'sky1.png', naturalWidth: 501, naturalHeight: 250,
        anim: {
            keyframes: [
                kf('ger-sky-0', 0, { x: 250.5, y: 125, opacity: 100 }, 'power1.out'),
                kf('ger-sky-1', 17, { x: 51.5, y: 125, opacity: 100 }, 'power1.out'),
            ],
        },
    },
    {
        id: 'ger-logo', name: 'RYTELO logo', type: 'image', x: LOGO.x, y: LOGO.y, width: 145, height: 45,
        src: ASSET + 'logo.png', naturalWidth: 290, naturalHeight: 90,
        anim: {
            keyframes: [
                kf('ger-logo-0', 0, { ...LOGO, opacity: 0 }),
                kf('ger-logo-1', 3.7, { ...LOGO, opacity: 0 }),
                kf('ger-logo-2', 4.5, { ...LOGO, opacity: 100 }),
                kf('ger-logo-3', 7.6, { ...LOGO, opacity: 100 }),
                kf('ger-logo-4', 8.4, { ...LOGO_CORNER, opacity: 100 }),
                kf('ger-logo-5', 11, { ...LOGO_CORNER, opacity: 100 }),
                kf('ger-logo-6', 11.8, { ...LOGO_CORNER, opacity: 0 }),
            ],
        },
    },
    {
        // -6, -3, 311 wide: orange bar behind "Primary endpoint…".
        ...fade(8.7, 11),
        id: 'ger-indication-bar', name: 'Orange bar', type: 'image', x: 149.5, y: 16.69, width: 311, height: 39.38,
        src: ASSET + 'indication_block.jpg', naturalWidth: 308, naturalHeight: 39,
    },
    {
        // 139, 64, 23 wide: the "VS" divider.
        ...fade(8.7, 11),
        id: 'ger-vs', name: 'VS divider', type: 'image', x: 150.5, y: 90.55, width: 23, height: 53.09,
        src: ASSET + 'sep1.png', naturalWidth: 68, naturalHeight: 157,
    },
    {
        // 11, 53, 71 wide: the NCCN box outline.
        ...fade(11.7),
        id: 'ger-nccn-box', name: 'NCCN box', type: 'image', x: 46.5, y: 78.88, width: 71, height: 51.75,
        src: ASSET + 'box.png', naturalWidth: 107, naturalHeight: 78,
    },
    {
        // 9, 130, 96 wide.
        ...fade(9.5),
        id: 'ger-cta', name: 'CTA – Learn more', type: 'image', x: 57, y: 140.75, width: 96, height: 21.5,
        src: ASSET + 'CTA.png', naturalWidth: 192, naturalHeight: 43,
    },
    {
        ...TEXT, ...fade(8.7, 11), ...textBox(36, 8, 216.34, 15),
        id: 'ger-endpoint', name: 'Primary endpoint',
        text: 'Primary endpoint in IMerge Phase 3 trial†',
        richText: 'Primary endpoint in IMerge Phase 3 trial<sup>†</sup>',
        fill: '#ffffff', fontSize: 12, fontWeight: '700', lineHeight: 1.25,
    },
    {
        ...TEXT, ...fade(1.5, 3), ...textBox(13, 79, 273.73, 65, 'center'),
        id: 'ger-headline', name: 'Frame 1 – High sEPO',
        text: 'High sEPO* in LR-MDS –\nwhere do you go next?',
        richText: `High sEPO* in LR-MDS –<br>${ORANGE('where do you go next?', ' font-size: 28px;')}`,
        fontSize: 25, fontWeight: '700', lineHeight: 32 / 25,
    },
    {
        ...TEXT, ...fade(1.5, 3), ...textBox(75, 164, 152.28, 12, 'center'),
        id: 'ger-headline-note', name: 'sEPO footnote',
        text: '*sEPO >500 mU/mL (ESA ineligible).',
        fill: '#3f3e3e', fontSize: 10, fontWeight: '600', lineHeight: 1.2,
    },
    {
        ...TEXT, ...fade(3.7, 7), ...textBox(30, 66, 238.17, 87, 'center'),
        id: 'ger-indication', name: 'Frame 2 – Indication',
        text: 'For the treatment of adult patients with\nlow- to intermediate-1 risk MDS with\ntransfusion-dependent anemia\n≥4 RBC units/8 weeks who have not\nresponded to or have lost response to or\nare ineligible for ESA1',
        richText:
            'For the treatment of adult patients with<br>' +
            ORANGE('low- to intermediate-1 risk MDS', ' font-weight: 700;') + ' with<br>transfusion-dependent anemia<br>≥4 RBC units/8 weeks ' +
            ORANGE('who have not<br>responded to or have lost response to or<br>are ineligible for ESA<sup>1</sup>', ' font-weight: 700;'),
        fontSize: 13.5, fontWeight: '600', lineHeight: 14.5 / 13.5,
    },
    {
        ...TEXT, ...fade(8.7, 11), ...textBox(18, 43, 262.23, 14.5, 'center'),
        id: 'ger-result-title', name: 'Frame 3 – RBC transfusion independence',
        text: 'RBC transfusion independence ≥8-weeks1,2',
        richText: 'RBC transfusion independence ≥8-weeks<sup>1,2</sup>',
        fontSize: 14, fontWeight: '700', lineHeight: 14.5 / 14,
    },
    {
        ...TEXT, ...fade(8.7, 11), ...textBox(41.88, 71, 76.16, 50),
        id: 'ger-result-rytelo', name: 'Result – RYTELO 39.8%',
        text: '39.8%\nRYTELO\n(n=47/118)',
        richText: `${SIZED(27.78, '39.8%', true)}<br>${SIZED(15.28, 'RYTELO')}<br>(n=47/118)`,
        fill: GERON_ORANGE, fontSize: 9.72, fontWeight: '600', lineHeight: 14 / 9.72,
    },
    {
        ...TEXT, ...fade(8.7, 11), ...textBox(181, 71, 61.39, 50),
        id: 'ger-result-placebo', name: 'Result – Placebo 15%',
        text: '15%\nPLACEBO\n(n=9/60)',
        richText: `${SIZED(27.78, '15%', true)}<br>${SIZED(15.28, 'PLACEBO')}<br>(n=9/60)`,
        fontSize: 9.72, fontWeight: '600', lineHeight: 14 / 9.72,
    },
    {
        ...TEXT, ...fade(8.7, 11), ...textBox(254.88, 110, 29.73, 9),
        id: 'ger-result-p', name: 'P value',
        text: '(P<0.001)',
        richText: '(<i>P</i>&lt;0.001)',
        fill: '#000000', fontSize: 7.3, fontWeight: '600', lineHeight: 1.2,
    },
    {
        ...TEXT, ...fade(11.7), ...textBox(94, 52, 178.48, 63.42),
        id: 'ger-nccn-copy', name: 'Frame 4 – Preferred first-line',
        text: 'IMETELSTAT (RYTELO®) IS A\nPREFERRED FIRST-LINE\nTREATMENT OPTION FOR LR-MDS,\nsymptomatic anemia in eligible\npatients with sEPO >500 mU/mL3,‡',
        richText:
            'IMETELSTAT (RYTELO<sup>®</sup>) IS A<br>' +
            ORANGE('PREFERRED FIRST-LINE<br>TREATMENT OPTION FOR LR-MDS,') +
            '<br><span style="font-weight: 600;">symptomatic anemia in eligible<br>patients with sEPO &gt;500 mU/mL<sup>3,‡</sup></span>',
        fontSize: 12, fontWeight: '700', lineHeight: 12.4 / 12,
    },
    {
        ...TEXT, ...fade(11.7), ...textBox(9.88, 16, 195.03, 25.41),
        id: 'ger-nccn-title', name: 'NCCN recommendation',
        text: 'NCCN Clinical Practice Guidelines in Oncology\n(NCCN Guidelines®) Recommendation',
        richText: 'NCCN Clinical Practice Guidelines in Oncology<br>(NCCN Guidelines<sup>®</sup>) Recommendation',
        fontSize: 10, fontWeight: '600', lineHeight: 12.2 / 10,
    },
    {
        ...TEXT, ...fade(11.7), ...textBox(15.5, 58, 64.09, 47.3),
        id: 'ger-nccn-mark', name: 'NCCN Guidelines mark',
        text: 'NCCN\nGUIDELINES®',
        richText: 'NCCN<br><span style="font-size: 10.6px; font-weight: 700;">GUIDELINES<sup>®</sup></span>',
        fontSize: 26.08, fontWeight: '900', lineHeight: 20.6 / 26.08,
    },
    {
        // The whole banner clicks through to clickTag1 (rytelohcp.com), like
        // the original. Transparent + locked, so canvas clicks pass through it.
        id: 'ger-click', name: 'Click area (clickTag1)', type: 'rect', x: 150, y: 125, width: 300, height: 250,
        fill: '#ffffff', opacity: 0, locked: true,
        linkUrl: GERON_HCP_URL, linkClickTag: 'clickTag1', linkTarget: '_blank',
    },
];

// The ISI tray (Geron_ISI) waits below the banner and slides up at 4.4s.
const ISI_TOP = 162;
const isi: DesignElement = {
    id: 'ger-isi', type: 'isiScroll', x: 0, y: ISI_TOP, width: 300, height: 88,
    name: GERON_ISI.name, ...GERON_ISI.content,
    // Starts scrolling at 15s, slowly (100s top → bottom), back to top 3s after the end.
    isiAutoStart: true, isiStartDelay: 15, isiScrollDuration: 100, isiHoldDuration: 3,
    anim: {
        keyframes: [
            kf('ger-isi-0', 0, { x: 0, y: 250, opacity: 100 }),
            kf('ger-isi-1', 4.4, { x: 0, y: 250, opacity: 100 }),
            kf('ger-isi-2', 5.6, { x: 0, y: ISI_TOP, opacity: 100 }),
        ],
    },
};
const piBar = createDockedPiStrip(GERON_ISI, isi, 'ger-pi')!;

export const GERON_RYTELO_TEMPLATE: BannerTemplate = {
    id: 'geron-rytelo-animated-300x250',
    name: 'Geron RYTELO LR-MDS Animated',
    mode: 'animated',
    category: 'Animated / Medical',
    accent: GERON_NAVY,
    client: 'Geron',
    brandType: 'branded',
    width: 300,
    height: 250,
    totalDuration: 17,
    loop: false,
    // The banner's end frame, captured from its own HTML export.
    thumbnail: ASSET + 'thumbnail.jpg',
    elements: [...elements, piBar, isi],
};
