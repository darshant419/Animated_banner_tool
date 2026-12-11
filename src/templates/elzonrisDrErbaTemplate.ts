import type { DesignElement } from '../store/designStore';
import type { BannerTemplate } from './emrTemplates';
import { ELZONRIS_GREEN, ELZONRIS_ISI, ELZONRIS_PI_URL } from './elzonrisIsi';

/**
 * Rebuild of the ELZONRIS "Dr. Erba – CLS management" 300x250 animated banner
 * (MAT-US-TAG-00106-v2) with the tool's own layers, so it can be edited,
 * resized and exported from here. Positions, type and timings follow the
 * original banner (GSAP, 0.9s sine.inOut fades):
 *
 *   0s     ELZONRIS logo, Dr. Erba photo and the orange rule are on screen
 *   1.5s   "Watch Dr. Erba discuss…" + consultant disclosure fade in
 *   2s     "Watch now" button fades in
 *   3.6s   all three fade out
 *   4s     "ELZONRIS is the first and only…" (out at 8.6s)
 *   9s     "CLS is a common adverse reaction…" (out at 12.6s)
 *   13s    "Well-defined guidelines…" stays
 *   13.9s  "Watch Dr. Erba's video" button fades in
 *   15s    ISI starts auto-scrolling (ISI's own clock)
 */

const ASSET = '/templates/elzonris-dr-erba/';

const VIDEO_URL =
    'https://elzonris.com/hcp/expert-video?chapterno=5&utm_source=Animated+banner&utm_medium=display&utm_campaign=branded_hcp_awareness_safety_na_8.24.2026_national&utm_content=Dr_Erba_animated_banner_MAT-US-TAG-00106-v2_';
// Type shared by the four headline frames: white Arial with the original's
// soft drop shadow (text-shadow: -1px 1px 2px rgba(0, 0, 0, 0.6)).
const HEADLINE = {
    type: 'text' as const,
    fontFamily: 'Arial, Helvetica, sans-serif',
    fill: '#ffffff',
    textAlign: 'left' as const,
    shadowColor: '#000000',
    shadowOpacity: 0.6,
    shadowBlur: 2,
    shadowOffsetX: -1,
    shadowOffsetY: 1,
};

// Fades as in the original GSAP timeline: 0.9s, sine.inOut. An exit starts
// `exitDelay` seconds after the entrance ends (enterDelay + 0.9).
const FADE = { animationDuration: 0.9, enterAnimation: 'fade-in', enterEasing: 'sine.inOut' } as const;
const FADE_OUT = { exitAnimation: 'fade-out', exitEasing: 'sine.inOut' } as const;

const NORMAL = (html: string) => `<span style="font-weight: normal">${html}</span>`;

// Element x / y are the layer's centre (rotation pivot); comments give the
// original CSS box (left, top, width × height).
const elements: DesignElement[] = [
    {
        // 0, 0, 300 × 174 (background-size: 100% × 174px).
        id: 'elz-bg', name: 'Background', type: 'image', x: 150, y: 87, width: 300, height: 174,
        src: ASSET + 'bg.png', naturalWidth: 600, naturalHeight: 336,
    },
    {
        // 0, 0, 118 wide.
        id: 'elz-logo', name: 'ELZONRIS logo', type: 'image', x: 59, y: 17.7, width: 118, height: 35.4,
        src: ASSET + 'logo.png', naturalWidth: 240, naturalHeight: 72,
    },
    {
        // right: -43px, top 15, 183 wide; the panel clips it at 172px.
        id: 'elz-doctor', name: 'Dr. Erba photo', type: 'image', x: 251.5, y: 93.5, width: 183, height: 157,
        src: ASSET + 'doctor.png', naturalWidth: 356, naturalHeight: 378,
        crop: { x: 0, y: 0, width: 1, height: 157 / (183 * 378 / 356) },
    },
    {
        // 12, 43 — 14px / 15px.
        ...HEADLINE, ...FADE, ...FADE_OUT,
        id: 'elz-frame1', name: 'Frame 1 – Watch Dr. Erba', x: 132, y: 73, width: 240, height: 60,
        text: 'Watch Dr. Erba discuss\nCLS management in patients\nwith BPDCN receiving\nELZONRIS® (tagraxofusp-erzs)',
        richText: 'Watch <b>Dr. Erba</b> discuss<br><b>CLS management</b> in patients<br><b>with BPDCN receiving<br>ELZONRIS<sup>®</sup> (tagraxofusp-erzs)</b>',
        fontSize: 14, lineHeight: 15 / 14, fontWeight: 'normal',
        enterDelay: 1.5, exitDelay: 1.2,
    },
    {
        // 12, 143 — 7px / 9px, no shadow; fades with frame 1.
        ...FADE, ...FADE_OUT,
        id: 'elz-disclosure', name: 'Consultant disclosure', type: 'text', x: 112, y: 152, width: 200, height: 18,
        text: 'Dr. Erba is a paid consultant for Stemline\nTherapeutics, Inc., a Menarini Group Company',
        fontSize: 7, lineHeight: 9 / 7, fontFamily: 'Arial, Helvetica, sans-serif', fill: '#ffffff', textAlign: 'left',
        enterDelay: 1.5, exitDelay: 1.2,
    },
    {
        // 12, 54 — 14px / 17px bold.
        ...HEADLINE, ...FADE, ...FADE_OUT,
        id: 'elz-frame2', name: 'Frame 2 – First and only', x: 132, y: 88, width: 240, height: 68,
        text: 'ELZONRIS is the first and\nonly CD123-targeting\nfusion protein approved for\nthe treatment of BPDCN1,2',
        richText: `ELZONRIS ${NORMAL('is the')} first and<br>only CD123-targeting<br>fusion protein ${NORMAL('approved for<br>the treatment of ')}BPDCN${NORMAL('<sup>1,2</sup>')}`,
        fontSize: 14, lineHeight: 17 / 14, fontWeight: 'bold',
        enterDelay: 4, exitDelay: 3.7,
    },
    {
        // 12, 54 — 15px / 17px bold.
        ...HEADLINE, ...FADE, ...FADE_OUT,
        id: 'elz-frame3', name: 'Frame 3 – CLS is common', x: 132, y: 96.5, width: 240, height: 85,
        text: 'CLS is a common adverse\nreaction to ELZONRIS that\nis typically mild and occurs\nmostly in the first cycle\nof treatment1,2',
        richText: `CLS ${NORMAL('is a')} common adverse<br>reaction ${NORMAL('to')} ELZONRIS ${NORMAL('that<br>is typically mild and occurs<br>mostly in the first cycle<br>of treatment<sup>1,2</sup>')}`,
        fontSize: 15, lineHeight: 17 / 15, fontWeight: 'bold',
        enterDelay: 9, exitDelay: 2.7,
    },
    {
        // 14, 47 — 15px / 17px, weight 600. Stays to the end.
        ...HEADLINE, ...FADE,
        id: 'elz-frame4', name: 'Frame 4 – Guidelines', x: 134, y: 81, width: 240, height: 68,
        text: 'Well-defined guidelines\nhave been established for\nmanaging CLS and its\nadverse reactions2',
        richText: `Well-defined guidelines<br>${NORMAL('have been established for<br>')}managing CLS ${NORMAL('and its<br>')}adverse reactions${NORMAL('<sup>2</sup>')}`,
        fontSize: 15, lineHeight: 17 / 15, fontWeight: 'bold',
        enterDelay: 13,
    },
    {
        // 12, 112, 95 wide.
        ...FADE, ...FADE_OUT,
        id: 'elz-watch-now', name: 'Watch now button', type: 'image', x: 59.5, y: 122.9, width: 95, height: 21.8,
        src: ASSET + 'booth.png', naturalWidth: 192, naturalHeight: 44,
        enterDelay: 2, exitDelay: 0.7,
    },
    {
        // 12, 124, 150 wide.
        ...FADE,
        id: 'elz-cta', name: "CTA – Watch Dr. Erba's video", type: 'image', x: 87, y: 135, width: 150, height: 22,
        src: ASSET + 'cta.png', naturalWidth: 300, naturalHeight: 44,
        enterDelay: 13.9,
    },
    {
        // 0, 170, 300 × 2: orange rule above the PI bar.
        id: 'elz-line', name: 'Orange rule', type: 'image', x: 150, y: 171, width: 300, height: 2,
        src: ASSET + 'line.png', naturalWidth: 450, naturalHeight: 5,
    },
    {
        // The whole animated panel clicks through to clickTag1, like the
        // original. Transparent + locked, so canvas clicks pass through it.
        id: 'elz-click', name: 'Click area (clickTag1)', type: 'rect', x: 150, y: 86, width: 300, height: 172,
        fill: '#ffffff', opacity: 0, locked: true,
        linkUrl: VIDEO_URL, linkClickTag: 'clickTag1', linkTarget: '_blank',
    },
    {
        // 0, 172, 300 × 16 — padding 3px 10px, 7px / 9px bold black.
        id: 'elz-pi', name: 'Prescribing Information bar', type: 'piStrip', x: 150, y: 180, width: 300, height: 16,
        piPrefix: 'Please see Full ', text: 'Prescribing Information', piSuffix: ', including Boxed WARNING',
        fill: '#000000', fontSize: 7, fontWeight: 'bold',
        piBackground: '#DBF1EC', piPaddingTop: 3, piPaddingRight: 10, piPaddingBottom: 4, piPaddingLeft: 10,
        linkUrl: ELZONRIS_PI_URL, linkClickTag: 'clickTag2', linkTarget: '_blank',
    },
    {
        // 0, 187 to the bottom edge: the Elzonris_ISI content (copy + look).
        id: 'elz-isi', type: 'isiScroll', x: 0, y: 187, width: 300, height: 63,
        name: ELZONRIS_ISI.name, ...ELZONRIS_ISI.content,
        // Starts scrolling at 15s, slowly (100s top → bottom), back to top 3s after the end.
        isiAutoStart: true, isiStartDelay: 15, isiScrollDuration: 100, isiHoldDuration: 3,
    },
];

export const ELZONRIS_DR_ERBA_TEMPLATE: BannerTemplate = {
    id: 'elzonris-dr-erba-animated-300x250',
    name: 'ELZONRIS Dr. Erba CLS Animated',
    mode: 'animated',
    category: 'Animated / Medical',
    accent: ELZONRIS_GREEN,
    client: 'Elzonris',
    brandType: 'branded',
    width: 300,
    height: 250,
    totalDuration: 15,
    loop: false,
    // The banner's end frame, captured from its own HTML export.
    thumbnail: ASSET + 'thumbnail.jpg',
    elements,
};
