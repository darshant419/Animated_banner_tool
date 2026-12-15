import JSZip from 'jszip';
import type { DesignElement } from '../store/designStore';
import { getElementBaseState, getElementKeyframes, getElementTransformOffset, getSpinPlan } from './keyframes';
import { escapeHtml, sanitizeRichText } from './richText';
import { shapeSvgMarkup } from './shapePaths';
import {
    applyIsiTextClickTags,
    buildAnimationStartEvent,
    buildBannerClickTagDeclaration,
    buildBannerClickTagEvent,
    buildClickHotspot,
    buildClickTagDeclarations,
    buildClickTagPlan,
    buildElementAnimationCss,
    buildSpinAnimationCss,
    buildIsiBulletCss,
    buildIsiBoxCss,
    buildIsiColorCss,
    buildIsiFontCss,
    getIsiThumbSize,
    splitAtIsiLogoMarker,
    buildIsiLineHeightCss,
    getIsiLineHeight,
    buildIsiScrollEvent,
    getPiStripStyle,
    hasPiExtras,
    buildLinkAttributes,
    buildMainJs,
    buildVideoAutoplayEvent,
    collectIsiTextAnchors,
    collectLinkSources,
    linkKey,
    type BannerClickTag,
    type ElementLinkAssignment,
    buildWordAnimationEvent,
    buildTextAnimationEvents,
} from './bannerExport';
import { TEXT_ANIMATION_BASE_CSS_LINES, buildTextAnimationExport, getTextAnimation } from './textAnimations';
import { buildWebFontLinkTags } from './webFonts';
import { getCssBackground } from './shapeFill';
import { getImageFilterCss, getTextShadowCss } from './imageEffects';
import { getCropBackgroundCss } from './imageCrop';
import { getCornerRadiusCss } from './cornerRadius';
import { getIsiScrollPlan } from './isiScrollPlan';

/**
 * Builds the exported HTML5 banner package (index.html + css/styles.css +
 * js/main.js + images/*) from plain design data.
 *
 * The logic lives here — instead of inside `DesignCanvas` — so it can be
 * reused by the per-banner page (live preview iframe), the ZIP download and
 * the editor export button, and so it stays unit-testable.
 */

export interface BannerPackageImage {
    /** File name written under `images/`, e.g. "bg.png" or "image-el-1.png". */
    name: string;
    /** Base64 data URL when the source is inline / was downloaded for preview. */
    dataUrl?: string;
    /** Original remote URL when the file was not inlined. */
    remoteUrl?: string;
    kind: 'background' | 'image' | 'video';
}

export interface BannerPackage {
    html: string;
    css: string;
    js: string;
    images: BannerPackageImage[];
}

export interface BuildBannerPackageOptions {
    canvasWidth: number;
    canvasHeight: number;
    canvasBackground: string;
    canvasBackgroundImage?: string;
    totalDuration: number;
    loop: boolean;
    elements: DesignElement[];
    /**
     * Banner-level click tag ("Use as click tag" + URL + target): declares the
     * standard `clickTag` variable in the exported HTML and makes the whole
     * banner clickable, while element hotspots keep their own destinations.
     */
    useAsClickTag?: boolean;
    clickTagUrl?: string;
    clickTagTarget?: '_blank' | '_self';
    /**
     * When true, remote images are downloaded and converted to data URLs so the
     * package can be previewed from an iframe `srcDoc` (no relative paths).
     */
    inlineRemoteImages?: boolean;
}

/** A PI strip's font stack (Arial unless the strip has its own). */
const piFont = (el: DesignElement): string => {
    const family = (el.fontFamily || '').trim();
    return family && !/[{};<>"]/.test(family) ? family : 'Arial, Helvetica, sans-serif';
};
/** Underline of a PI strip's linked label (on unless switched off). */
const piDecoration = (el: DesignElement): string => (el.piUnderline === false ? 'none' : 'underline');

const BASE_CSS_LINES: string[] = [
    '* { box-sizing: border-box; margin: 0; padding: 0; }',
    'body { margin: 0; padding: 0; background: #f0f0f0; font-family: Arial, Helvetica, sans-serif; }',
    '.isi-main { position: absolute; overflow: hidden; display: flex; flex-direction: column; }',
    '.isi-main .patient_link { flex: 0 0 auto; width: 100%; }',
    '.isi-main * { pointer-events: all; }',
    '.patient_link p { font-size: 10px; padding: 3px 5px 5px 11px; background-color: #E8FFF9; font-family: Arial, Helvetica, sans-serif; font-weight: bold; margin: 5px 0 10px 0; }',
    '.patient_link a { color: #000000; text-decoration: underline; text-underline-offset: 1px; font-weight: bold; }',
    '.isi_wrapper { background-color: #fff; display: block; overflow: hidden; padding-right: 10px; position: relative; }',
    // flow-root: the first heading's top margin stays inside .isi (no margin
    // collapse), so scrollHeight covers all the copy and the scroll reaches the end.
    '.isi { display: flow-root; padding-left: 10px; padding-bottom: 10px; padding-right: 4px; }',
    '.isi h2 { font-weight: 700; font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 14px; color: #006937; margin: 0; }',
    '.isi p { font-size: 12px; font-family: Arial, Helvetica, sans-serif; line-height: 14px; margin: 0 0 6px 0; color: #000; }',
    '.isi ul { font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 14px; padding-left: 11px; color: #000; margin-top: 0; margin-bottom: 4px; }',
    '.isi ul li { list-style: none; text-indent: -2px; margin-left: -3px; margin-bottom: 4px; }',
    '.isi ul li::before { content: "\\2022"; display: inline-block; font-weight: 700; font-size: 12px; line-height: 13px; left: -4px; color: #61AE99; vertical-align: top; }',
    '.isi a { color: #000000; text-decoration: underline; }',
    '.isi .isi-logo { position: relative; width: 187px; height: auto; bottom: 0; left: 0; }',
    '.isi .mb-0 { margin-bottom: 0; }',
    '.isi .mb-2 { margin-bottom: 2px !important; }',
    '.isi .mb-7 { margin-bottom: 7px !important; }',
    '.isi .mb-10 { margin-bottom: 10px !important; }',
    '.isi .mb-10-title { margin-bottom: 4px !important; }',
    '.isi .mt-5 { margin-top: 5px; }',
    '.iScrollVerticalScrollbar { background-color: #006937; border-radius: 5px; border-top: 1px solid #006937; border-bottom: 1px solid #006937; top: 0px !important; right: 3px !important; height: 66% !important; width: 8px !important; position: absolute; z-index: 9999; overflow: visible !important; margin-top: 5px; padding: 0px; }',
    '.iScrollIndicator { border-radius: 5px; width: 6px !important; height: 13px !important; margin-top: 0px !important; right: 1px !important; position: absolute; background: #f2f2f2; cursor: pointer; display: block !important; }',
    // Transparent anchor over a linked element: the element's box is the click area.
    '.clicktag-area { position: absolute; display: block; cursor: pointer; text-decoration: none; }',
    // Bullet / number colour of text-layer lists (see utils/richText).
    '.element li::marker { color: var(--marker-color, currentColor); }',
    // Superscripts (ELZONRIS®, reference numbers) must not push their line
    // down: the same rule the canvas gets from its CSS reset.
    'sub, sup { font-size: 75%; line-height: 0; position: relative; vertical-align: baseline; }',
    'sup { top: -0.5em; }',
    'sub { bottom: -0.25em; }',

    // ── Word-by-word text animation (like "Real experiences. Real tips." stagger) ──
    // Each word is wrapped in <span class="word" style="--i:N"> and the
    // animate-words class triggers a staggered entrance via CSS keyframes.
    '.word { display: inline-block; opacity: 0; animation-play-state: paused; }',
    '.animate-words .word { animation-play-state: running; }',
    '@keyframes word-fade-up { 0% { opacity: 0; transform: translateY(20px); } 100% { opacity: 1; transform: translateY(0); } }',
    '@keyframes word-slide-up { 0% { opacity: 0; transform: translateY(1000px); } 100% { opacity: 1; transform: translateY(0); } }',
    '@keyframes word-moving-letters { 0% { transform: translateX(100px) rotate(-90deg); opacity: 0; } 100% { transform: translateX(0) rotate(0deg); opacity: 1; } }',
    '@keyframes word-slide-down { 0% { opacity: 0; transform: translateY(-1000px); } 100% { opacity: 1; transform: translateY(0); } }',
    '@keyframes word-slide-left { 0% { opacity: 0; transform: translateX(-1000px); } 100% { opacity: 1; transform: translateX(0); } }',
    '@keyframes word-slide-right { 0% { opacity: 0; transform: translateX(1000px); } 100% { opacity: 1; transform: translateX(0); } }',

    // ── Letter / word text effects (Moving Letters catalog, utils/textAnimations) ──
    ...TEXT_ANIMATION_BASE_CSS_LINES,
];

const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });

/** Downloads a remote file for inlined previews; returns undefined on failure. */
const tryInlineRemote = async (url: string): Promise<string | undefined> => {
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('Image request failed with status ' + response.status);
        const blob = await response.blob();
        return await blobToDataUrl(blob);
    } catch {
        return undefined;
    }
};

export async function buildBannerPackage({
    canvasWidth,
    canvasHeight,
    canvasBackground,
    canvasBackgroundImage,
    totalDuration,
    loop = false,
    elements,
    useAsClickTag = false,
    clickTagUrl,
    clickTagTarget,
    inlineRemoteImages = false,
}: BuildBannerPackageOptions): Promise<BannerPackage> {
    const cssLines: string[] = [
        ...BASE_CSS_LINES,
        '#banner { position: relative; width: ' + canvasWidth + 'px; height: ' + canvasHeight + 'px; background: ' + canvasBackground + '; overflow: hidden; }',
        // The 1px frame is drawn over the layers (an inside stroke, as in Figma). A border on
        // #banner itself would shift every layer 1px right and down from its X / Y.
        '#banner::after { content: ""; position: absolute; left: 0; top: 0; right: 0; bottom: 0; border: 1px solid #000000; pointer-events: none; z-index: 2147483647; }',
    ];

    const htmlBodyParts: string[] = [];
    const timelineEvents: string[] = [];
    const images: BannerPackageImage[] = [];

    // Every link on the banner resolved against the clickTag1..3 variables the
    // exported HTML declares: element boxes become transparent hotspot anchors,
    // the ISI strip / logo go through the same variables.
    const linkPlan = buildClickTagPlan(collectLinkSources(elements));

    // Design-wide click tag: declared as the standard `clickTag` global and
    // wired to the whole banner (element hotspots still win inside their box).
    const bannerClickTag: BannerClickTag = {
        enabled: useAsClickTag,
        url: clickTagUrl,
        target: clickTagTarget === '_self' ? '_self' : '_blank',
    };
    // Only a real destination produces a `var clickTag = "…";` line; an
    // unconfigured banner omits it instead of emitting a `"#"` placeholder.
    const bannerClickTagDeclaration = buildBannerClickTagDeclaration(bannerClickTag);
    timelineEvents.push(buildBannerClickTagEvent(bannerClickTag));

    const htmlParts: string[] = [
        '<!DOCTYPE html>',
        '<html class="no-js" lang="en">',
        '',
        '<head>',
        '  <meta charset="utf-8" />',
        '  <meta http-equiv="X-UA-Compatible" content="IE=edge" />',
        '  <meta name="format-detection" content="telephone=no" />',
        '  <title>' + canvasWidth + 'x' + canvasHeight + '</title>',
        '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
        ...buildWebFontLinkTags(elements).map((line) => '  ' + line),
        '  <link rel="stylesheet" href="css/styles.css" />',
        '  <meta name="ad.size" content="width=' + canvasWidth + ',height=' + canvasHeight + '" />',
        '  <script type="text/javascript">',
        // The banner-level `var clickTag = "…";` is only emitted when a real
        // destination is configured; otherwise it is left out entirely (no "#"
        // placeholder), so ad platforms can still inject `window.clickTag`.
        ...(bannerClickTagDeclaration ? ['    ' + bannerClickTagDeclaration] : []),
        ...buildClickTagDeclarations(linkPlan.declarations).map((line) => '    ' + line),
        '  </script>',
        '  <script src="js/main.js"></script>',
        '</head>',
        '',
        '<body>',
        '  <div id="banner">',
    ];

    if (canvasBackgroundImage) {
        const bgImgName = 'bg.png';
        htmlBodyParts.push('    <div style="position:absolute; inset:0; background-image:url(\'images/' + bgImgName + '\'); background-size:100% 100%; z-index: 0;"></div>');

        if (canvasBackgroundImage.startsWith('data:')) {
            images.push({ name: bgImgName, dataUrl: canvasBackgroundImage, kind: 'background' });
        } else if (inlineRemoteImages) {
            const dataUrl = await tryInlineRemote(canvasBackgroundImage);
            images.push({ name: bgImgName, dataUrl, remoteUrl: canvasBackgroundImage, kind: 'background' });
        } else {
            images.push({ name: bgImgName, remoteUrl: canvasBackgroundImage, kind: 'background' });
        }
    }

    for (let index = 0; index < elements.length; index += 1) {
        const el = elements[index];
        const id = 'el-' + el.id;
        const base = getElementBaseState(el);
        const { offsetX, offsetY } = getElementTransformOffset(el);
        // Konva stores x/y at the transform pivot; CSS absolute positioning needs the box corner.
        const x = Number(el.x) || 0;
        const y = Number(el.y) || 0;
        const leftOffset = x - offsetX;
        const topOffset = y - offsetY;
        const left = Math.abs(leftOffset) < 1e-8 ? 0 : leftOffset;
        const top = Math.abs(topOffset) < 1e-8 ? 0 : topOffset;
        const z = index;

        // Hidden layers are skipped so the exported banner matches the canvas.
        if (el.visible === false) continue;

        // Where this element's markup starts, so a spinning element can be
        // wrapped in its motion box afterwards.
        const markupStart = htmlBodyParts.length;

        if (el.type === 'isiScroll') {
            const fontCol = el.fill || '#000000';
            const bgCol = el.isiBackgroundColor || '#ffffff';
            const scrollCol = el.isiScrollbarColor || '#006937';
            const indicatorCol = el.isiScrollbarTrackColor || '#f2f2f2';
            // Docked PI strip: a strip with dockedIsiId === this tray renders
            // INSIDE the tray as a pinned, full-bleed (.patient_link) header —
            // end-to-end across the top — while the .isi body scrolls beneath
            // it. Same geometry as the preview overlay: full tray width, the
            // strip's own height, padding, colours, type and click-through.
            const docked = elements.find((s) => s.type === 'piStrip' && s.dockedIsiId === el.id && s.visible !== false);
            const dockedCss = docked ? getPiStripStyle(docked) : null;
            const dockedHeight = docked ? (docked.height || 20) : 0;
            // The PI strip is its own element now, so the tray is nothing but the
            // scrolling text and always gets the element's full height — EXCEPT
            // when a strip is docked: then the tray keeps its full height but
            // the scrolling wrapper only gets the space BELOW the pinned header.
            const trayHeight = el.height || 200;
            const bodyHeight = Math.max(0, trayHeight - dockedHeight);
            const logoWidth = el.isiLogoWidth || 187;

            cssLines.push(
                '#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 300) + 'px; height: ' + (el.height || 200) + 'px; z-index: ' + z + '; background: ' + bgCol + '; color: ' + fontCol + '; font-size: ' + (el.fontSize || 12) + 'px; font-family: ' + (el.isiFontFamily || 'Arial, Helvetica, sans-serif') + '; font-weight: ' + (el.isiFontWeight || 'normal') + '; font-style: ' + (el.isiFontStyle || 'normal') + '; line-height: ' + (getIsiLineHeight(el) ?? 1.4) + '; letter-spacing: ' + (el.isiLetterSpacing || 0) + 'px; border: ' + (el.isiBorderWidth || 0) + 'px solid ' + (el.isiBorderColor || 'transparent') + '; }',
                '#' + id + ' .isi_wrapper { height: ' + bodyHeight + 'px; }',
                '#' + id + ' .iScrollVerticalScrollbar { background-color: ' + scrollCol + '; border-top: 1px solid ' + scrollCol + '; border-bottom: 1px solid ' + scrollCol + '; right: ' + (el.isiScrollbarMarginRight ?? 3) + 'px !important; width: ' + (el.isiScrollbarWidth ?? 8) + 'px !important; height: ' + (el.isiScrollbarHeight ?? 66) + '% !important; margin-top: ' + (el.isiScrollbarMarginTop ?? 5) + 'px !important; padding: ' + (el.isiScrollbarPadding ?? 0) + 'px !important; box-sizing: border-box; }',
                '#' + id + ' .iScrollIndicator { top: 0; background: ' + indicatorCol + '; width: ' + getIsiThumbSize(el).width + 'px !important; height: ' + getIsiThumbSize(el).height + 'px !important; }',
                '#' + id + ' .isi .isi-logo { width: ' + logoWidth + 'px; }',
                // Designer-controlled bullet spacing (gap / indent / hanging indent).
                ...buildIsiBulletCss(id, el),
                ...buildIsiLineHeightCss(id, el),
                ...buildIsiColorCss(id, el),
                ...buildIsiFontCss(id, el),
                ...buildIsiBoxCss(id, el),
            );

            // ISI sub-links resolved against the same clickTag variables, so the logo can
            // be labelled with a click tag like any hotspot.
            const isiLogoLink = linkPlan.byElementSlot[linkKey(el.id, 'isiLogo')];
            const isiLogoName = el.isiLogoSrc ? 'isi-logo-' + el.id + '.png' : '';
            if (el.isiLogoSrc) {
                if (el.isiLogoSrc.startsWith('data:')) {
                    images.push({ name: isiLogoName, dataUrl: el.isiLogoSrc, kind: 'image' });
                } else if (inlineRemoteImages) {
                    const dataUrl = await tryInlineRemote(el.isiLogoSrc);
                    images.push({ name: isiLogoName, dataUrl, remoteUrl: el.isiLogoSrc, kind: 'image' });
                } else {
                    images.push({ name: isiLogoName, remoteUrl: el.isiLogoSrc, kind: 'image' });
                }
            }
            // Anchors of the ISI rich text, keyed by their position in the HTML.
            const isiTextLinks: Record<number, ElementLinkAssignment> = {};
            for (const anchor of collectIsiTextAnchors(el.isiText)) {
                const assignment = linkPlan.byElementSlot[linkKey(el.id, 'isiText', anchor.index)];
                if (assignment) isiTextLinks[anchor.index] = assignment;
            }
            const logoImgTag = (className: string, extraStyle: string) =>
                '<img ' +
                (className ? 'class="' + className + '" ' : '') +
                'src="' +
                'images/' +
                isiLogoName +
                '" style="width: ' +
                logoWidth +
                'px; height: auto;' +
                extraStyle +
                '">';
            const logoMarkup = (className: string, extraStyle: string) =>
                isiLogoLink
                    ? '<a ' + buildLinkAttributes(isiLogoLink) + '>' + logoImgTag(className, extraStyle) + '</a>'
                    : logoImgTag(className, extraStyle);

            let inner = '';
            const isiCopy = applyIsiTextClickTags(el.isiText || '', isiTextLinks);
            // A logo marker in the copy puts the logo there instead of top / bottom.
            const inlineLogo = el.isiLogoSrc ? splitAtIsiLogoMarker(isiCopy) : null;
            if (el.isiLogoSrc && !inlineLogo && (el.isiLogoPosition || 'bottom') === 'top') {
                inner += logoMarkup('', ' display:block; margin-bottom:10px;');
            }
            // Every anchor of the ISI rich text (medwatch, Prescribing
            // Information, …) is resolved against the click-tag variables, so
            // the ISI section links click through like the rest of the banner
            // instead of shipping as hard-coded hrefs.
            inner += '<div>' + (inlineLogo ? inlineLogo[0] + logoMarkup('isi-logo', ' display: block;') + inlineLogo[1] : isiCopy) + '</div>';
            if (el.isiLogoSrc && !inlineLogo && (el.isiLogoPosition || 'bottom') !== 'top') {
                inner += logoMarkup('mb-10 isi-logo', '');
            }

            const isiElemId = 'isi-content-' + el.id;
            const isiIndicatorId = 'isi-indicator-' + el.id;

            // Click-through for the header + logo + ISI section links.
            const dockedLink = docked ? linkPlan.byElementSlot[linkKey(docked.id, 'box')] : undefined;
            const pinnedHeaderHtml = docked && dockedCss
                ? '          <div class="patient_link" style="flex: 0 0 auto; width: 100%; height: ' + dockedHeight + 'px; box-sizing: border-box; background: ' + dockedCss.background + '; border-radius: ' + dockedCss.borderRadius + 'px; padding: ' + dockedCss.paddingTop + 'px ' + dockedCss.paddingRight + 'px ' + dockedCss.paddingBottom + 'px ' + dockedCss.paddingLeft + 'px; display: flex; align-items: center; justify-content: ' + dockedCss.align + '; overflow: hidden;">' +
                (hasPiExtras(docked)
                    // "Please see Full [Prescribing Information], including…": only the label is linked.
                    ? '<span style="color: ' + (docked.fill || '#000000') + '; font-size: ' + (docked.fontSize || 10) + 'px; font-family: ' + piFont(docked) + '; font-weight: bold; white-space: pre-wrap;">' +
                      escapeHtml(docked.piPrefix || '') +
                      (dockedLink ? '<a ' + buildLinkAttributes(dockedLink) + ' style="color: inherit; text-decoration: ' + piDecoration(docked) + '; text-underline-offset: 1px;">' : '') +
                      (docked.text || '') +
                      (dockedLink ? '</a>' : '') +
                      escapeHtml(docked.piSuffix || '') +
                      '</span>'
                    : (dockedLink ? '<a ' + buildLinkAttributes(dockedLink) + '>' : '') +
                      '<span style="color: ' + (docked.fill || '#000000') + '; font-size: ' + (docked.fontSize || 10) + 'px; font-family: ' + piFont(docked) + '; font-weight: bold;' + (dockedLink ? ' text-decoration: ' + piDecoration(docked) + '; text-underline-offset: 1px;' : '') + '">' + (docked.text || '') + '</span>' +
                      (dockedLink ? '</a>' : '')) +
                '</div>'
                : '';
            const dockedCssLines = docked && dockedCss
                ? ['#' + id + ' .patient_link a { color: inherit;' + (docked.piUnderline === false ? ' text-decoration: none;' : '') + ' }']
                : [];

            // The ISI tray is ALWAYS wired for manual scrolling (mouse wheel over
            // the tray + dragging the scrollbar indicator), matching the in-app
            // preview. When "Auto ISI Scroll" is enabled (isiAutoStart) it ALSO
            // runs its OWN scroll clock (setTimeout + rAF loop), completely
            // independent of the banner's master animation timeline. When auto is
            // off the tray stays parked at the top until the user scrolls it.
            timelineEvents.push(
                buildIsiScrollEvent({
                    contentId: isiElemId,
                    indicatorId: isiIndicatorId,
                    startDelayMs: (el.isiStartDelay || 0) * 1000,
                    scrollDuration: el.isiScrollDuration,
                    holdDuration: el.isiHoldDuration,
                    autoScroll: el.isiAutoStart !== false,
                    ...getIsiScrollPlan(el),
                }),
            );

            htmlBodyParts.push(
                '          <div id="' + id + '" class="isi-main">',
                // Pinned header first (never scrolls), then the scrolling body.
                ...(pinnedHeaderHtml ? [pinnedHeaderHtml] : []),
                '          <div class="isi_wrapper">',
                '            <div class="isi" id="' + isiElemId + '">' + inner + '</div>',
                '            <div class="iScrollVerticalScrollbar" style="overflow: hidden;"><div class="iScrollIndicator" id="' + isiIndicatorId + '"></div></div>',
                '          </div>',
                '          </div>',
            );
            // No `continue` here: the ISI tray still runs the shared animation
            // pipeline below, so its entrance / exit and the "Disappear" end
            // behaviour are exported like any other layer.
            cssLines.push(...dockedCssLines);
        } else if (el.type === 'piStrip') {
            // Docked strips render pinned INSIDE their ISI tray (above), so
            // skip the standalone layer — otherwise they'd appear twice.
            if (el.dockedIsiId && elements.some((t) => t.id === el.dockedIsiId && t.type === 'isiScroll' && t.visible !== false)) continue;
            // The PI strip is an ordinary layer: it gets its own box, its own
            // z-index (its position in the layer order) and its own padding.
            const s = getPiStripStyle(el);
            const stripLink = linkPlan.byElementSlot[linkKey(el.id, 'box')];
            const linkedLabel =
                (stripLink ? '<a ' + buildLinkAttributes(stripLink) + '>' : '') +
                (el.text || '') +
                (stripLink ? '</a>' : '');
            htmlBodyParts.push(
                '          <div id="' + id + '" class="pi-strip">' +
                (hasPiExtras(el)
                    ? '<span class="pi-label">' + escapeHtml(el.piPrefix || '') + linkedLabel + escapeHtml(el.piSuffix || '') + '</span>'
                    : linkedLabel) +
                '</div>',
            );
            cssLines.push(
                '#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 300) + 'px; height: ' + (el.height || 20) + 'px; z-index: ' + z + '; }',
                '#' + id + '.pi-strip { box-sizing: border-box; display: flex; align-items: center; justify-content: ' + s.align + '; background: ' + s.background + '; border-radius: ' + s.borderRadius + 'px; padding: ' + s.paddingTop + 'px ' + s.paddingRight + 'px ' + s.paddingBottom + 'px ' + s.paddingLeft + 'px; overflow: hidden; color: ' + (el.fill || '#000000') + '; font-size: ' + (el.fontSize || 10) + 'px; font-family: ' + piFont(el) + '; font-weight: bold; }',
                '#' + id + '.pi-strip a { color: ' + (el.fill || '#000000') + '; font-size: ' + (el.fontSize || 10) + 'px; font-family: ' + piFont(el) + '; font-weight: bold; text-decoration: ' + piDecoration(el) + '; text-underline-offset: 1px; }',
                ...(hasPiExtras(el)
                    ? ['#' + id + '.pi-strip .pi-label { white-space: pre-wrap; }']
                    : []),
            );
        } else if ((el as any).type === 'rect') {
            htmlBodyParts.push('          <div id="' + id + '" class="element"></div>');
            cssLines.push('#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 300) + 'px; height: ' + (el.height || 200) + 'px; z-index: ' + z + '; background: ' + getCssBackground(el) + '; border-radius: ' + getCornerRadiusCss(el) + '; ' + (el.stroke ? 'border: ' + (el.strokeWidth || 1) + 'px solid ' + el.stroke + ';' : '') + (getTextShadowCss(el) ? ' box-shadow: ' + getTextShadowCss(el) + ';' : '') + ' transform-origin: ' + (el.transformOrigin || '50% 50%') + ' }');
        } else if ((el as any).type === 'circle') {
            htmlBodyParts.push('          <div id="' + id + '" class="element"></div>');
            cssLines.push('#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 100) + 'px; height: ' + (el.width || 100) + 'px; z-index: ' + z + '; background: ' + getCssBackground(el) + '; border-radius: 50%; ' + (el.stroke ? 'border: ' + (el.strokeWidth || 1) + 'px solid ' + el.stroke + ';' : '') + (getTextShadowCss(el) ? ' box-shadow: ' + getTextShadowCss(el) + ';' : '') + ' transform-origin: ' + (el.transformOrigin || '50% 50%') + ' }');
        } else if (el.type === 'line') {
            // A horizontal rule the size of the element box; rotation comes from
            // the shared transform CSS like every other element.
            const thickness = Math.max(1, el.strokeWidth || 2);
            const boxHeight = el.height || thickness;
            htmlBodyParts.push('          <div id="' + id + '" class="element"></div>');
            cssLines.push('#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 200) + 'px; height: ' + boxHeight + 'px; z-index: ' + z + '; display: flex; align-items: center; transform-origin: ' + (el.transformOrigin || '50% 50%') + '; }');
            cssLines.push('#' + id + '::before { content: ""; display: block; width: 100%; border-top: ' + thickness + 'px ' + (el.lineStyle || 'solid') + ' ' + (el.stroke || '#000000') + '; }');
        } else if (el.type === 'text') {
            const textContent = el.richText ? sanitizeRichText(el.richText) : escapeHtml(el.text || '');
            const wordAnim = (el as any).textWordAnimation;
            const wordStyle = (el as any).wordAnimationStyle || 'fade-up';
            const wordDur = (el as any).wordAnimationDuration || 0.8;
            const wordDelay = (el as any).wordAnimationDelay || 0;

            const textEffect = getTextAnimation((el as any).textAnimation);

            let innerHtml = textContent;
            if (textEffect) {
                const built = buildTextAnimationExport({
                    id,
                    effect: textEffect,
                    contentHtml: textContent,
                    speed: (el as any).textAnimationSpeed,
                });
                innerHtml = built.html;
                cssLines.push(...built.css);
                timelineEvents.push(
                    ...buildTextAnimationEvents({
                        id,
                        startDelayMs: Math.round(((el as any).textAnimationDelay || 0) * 1000),
                    }),
                );
            } else if (wordAnim && !el.richText) {
                const words = (el.text || '').split(/\s+/).filter((w: string) => w.length > 0);
                if (words.length > 0) {
                    const animName = 'word-' + wordStyle;
                    const wordSpans = words.map((w: string, i: number) =>
                        '<span class="word" style="--i:' + i + '; animation-name: ' + animName + '; animation-duration: ' + wordDur + 's; animation-delay: calc(var(--i) * ' + (wordDur / words.length) + 's + ' + wordDelay + 's);">' + escapeHtml(w) + '</span>'
                    ).join(' ');
                    innerHtml = wordSpans;
                }
            }
            htmlBodyParts.push('          <div id="' + id + '" class="element">' + innerHtml + '</div>');
            cssLines.push('#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 300) + 'px; height: ' + (el.height || 60) + 'px; z-index: ' + z + '; color: ' + (el.fill) + '; font-size: ' + (el.fontSize || 12) + 'px; font-family: ' + (el.fontFamily || 'Arial, sans-serif') + '; font-weight: ' + (el.fontWeight || 'normal') + '; font-style: ' + (el.fontStyle || 'normal') + '; text-decoration: ' + (el.textDecoration || 'none') + '; text-align: ' + (el.textAlign || 'left') + '; white-space: pre-wrap; line-height: ' + (el.lineHeight || 1.2) + '; letter-spacing: ' + (el.letterSpacing || 0) + 'px; overflow: hidden; transform-origin: ' + (el.transformOrigin || '50% 50%') + (getTextShadowCss(el) ? '; text-shadow: ' + getTextShadowCss(el) : '') + ' }');

            // Word-by-word text animation: trigger the animate-words class at the
            // configured delay so each word's staggered CSS animation starts on time.
            if (wordAnim && !el.richText && !textEffect) {
                timelineEvents.push(
                    buildWordAnimationEvent({
                        id,
                        startDelayMs: Math.round(wordDelay * 1000),
                    }),
                );
            }
        } else if (el.type === 'image' && el.src) {
            const imgName = 'image-' + el.id + '.png';
            images.push({ name: imgName, dataUrl: el.src.startsWith('data:') ? el.src : undefined, remoteUrl: el.src.startsWith('data:') ? undefined : el.src, kind: 'image' });
            const imgW = Number(el.width) || 300;
            const imgH = Number(el.height) || 200;
            // A cropped image is a box showing part of the picture as a
            // scaled, shifted background (see utils/imageCrop). It goes in
            // the inline style: a url() in css/styles.css would resolve from
            // the css folder, and the image path is rewritten in the HTML.
            const cropCss = getCropBackgroundCss({ ...el, width: imgW, height: imgH }, 'images/' + imgName);
            if (cropCss) {
                htmlBodyParts.push('          <div id="' + id + '" class="element" role="img" style="width: ' + imgW + 'px; height: ' + imgH + 'px; ' + cropCss.replace(/"/g, '&quot;') + ';"></div>');
            } else {
                htmlBodyParts.push('          <img id="' + id + '" class="element" src="images/' + imgName + '" style="width: ' + imgW + 'px; height: ' + imgH + 'px;">');
            }
            const imageFilter = getImageFilterCss(el);
            cssLines.push('#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + imgW + 'px; height: ' + imgH + 'px; z-index: ' + z + '; transform-origin: ' + (el.transformOrigin || '50% 50%') + (imageFilter ? '; filter: ' + imageFilter : '') + ' }');
        } else if (el.type === 'video' && el.src) {
            const videoName = 'video-' + el.id + '.mp4';
            images.push({ name: videoName, dataUrl: el.src.startsWith('data:') ? el.src : undefined, remoteUrl: el.src.startsWith('data:') ? undefined : el.src, kind: 'video' });
            htmlBodyParts.push('          <video id="' + id + '" class="element" src="images/' + videoName + '" style="width: ' + (el.width || 320) + 'px; height: ' + (el.height || 180) + 'px;" muted playsinline></video>');
            cssLines.push('#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 320) + 'px; height: ' + (el.height || 180) + 'px; z-index: ' + z + '; }');
            // Auto-play video on load
            timelineEvents.push(buildVideoAutoplayEvent(id));
        } else if (el.type === 'shape' && el.path) {
            htmlBodyParts.push(
                '          <div id="' + id + '" class="element">',
                '            ' + shapeSvgMarkup(el),
                '          </div>',
            );
            cssLines.push('#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 50) + 'px; height: ' + (el.height || 50) + 'px; z-index: ' + z + '; }');
        } else if (el.type === 'html' && el.htmlContent) {
            htmlBodyParts.push('          <div id="' + id + '" class="element">' + el.htmlContent + '</div>');
            cssLines.push('#' + id + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 300) + 'px; height: ' + (el.height || 200) + 'px; z-index: ' + z + '; overflow: hidden; }');
        } else {
            continue;
        }

        // A spinning element is wrapped in a "motion" box that takes over the
        // element's position, base transform and main animation, while the
        // element itself (now at 0,0 inside it) runs only the spin. Two
        // animations on two boxes = the spin layers on top of the motion.
        const spinPlan = getSpinPlan(el, totalDuration);
        const animId = spinPlan ? id + '-motion' : id;
        if (spinPlan) {
            htmlBodyParts.splice(markupStart, 0, '          <div id="' + animId + '" class="element spin-host">');
            htmlBodyParts.push('          </div>');
            cssLines.push(
                '#' + animId + ' { position: absolute; left: ' + left + 'px; top: ' + top + 'px; width: ' + (el.width || 0) + 'px; height: ' + (el.height || 0) + 'px; z-index: ' + z + '; }',
                '#' + id + ' { left: 0; top: 0; transform-origin: ' + base.transformOrigin + '; }',
            );
            const spinCss = buildSpinAnimationCss({ id, plan: spinPlan, totalDuration });
            cssLines.push(...spinCss.css);
            timelineEvents.push(
                buildAnimationStartEvent({
                    id,
                    startDelayMs: 0,
                    durationMs: spinCss.durationMs,
                    loop: false,
                    animationName: spinCss.animationName,
                }),
            );
        }

        const baseTransform = [
            'rotate(' + base.rotation + 'deg)',
            'scaleX(' + base.scaleX + ')',
            'scaleY(' + base.scaleY + ')',
        ].join(' ');
        cssLines.push(
            '#' + animId + ' { opacity: ' + base.opacity / 100 + '; transform: ' + baseTransform + '; transform-origin: ' + base.transformOrigin + '; }',
        );

        // Click tag: a transparent anchor over the element's exact box turns it
        // into the clickable area of the exported banner.
        const boxLink = linkPlan.byElementSlot[linkKey(el.id, 'box')];
        if (boxLink) {
            htmlBodyParts.push(
                buildClickHotspot({
                    id: 'link-' + el.id,
                    x: left,
                    y: top,
                    width: el.width || 0,
                    height: el.height || 0,
                    z,
                    link: boxLink,
                }),
            );
        }

        // Convert keyframes to a CSS @keyframes rule + a timeline event that
        // attaches the animation when the document loads (the keyframe
        // percentages already carry each element's position on the timeline).
        const kfs = getElementKeyframes(el, totalDuration);
        const loopAnim = el.anim?.loop === true || el.animationLoop === true;
        const animationCss = buildElementAnimationCss({
            id: animId,
            frames: kfs,
            base,
            elX: el.x,
            elY: el.y,
            totalDuration,
            // On the motion wrapper a plain blur is enough: the image keeps
            // its own filter inside it.
            filterForBlur: el.type === 'image' && !spinPlan ? (blur) => getImageFilterCss(el, blur) : undefined,
        });

        if (animationCss) {
            cssLines.push(...animationCss.css);

            // An element whose animation starts from a hidden state stays hidden
            // until the animation is attached, so it cannot flash its resting
            // state before its entrance runs.
            if (animationCss.initialHidden) {
                cssLines.push('#' + animId + ' { opacity: 0; }');
            }

            timelineEvents.push(
                buildAnimationStartEvent({
                    id: animId,
                    startDelayMs: animationCss.startDelayMs,
                    durationMs: animationCss.durationMs,
                    loop: loopAnim,
                    loopCount: el.animationLoopCount,
                    animationName: animationCss.animationName,
                }),
            );
        }
    }

    if (inlineRemoteImages) {
        // Materialize remote files as data URLs so the preview iframe is self-contained.
        for (let i = 0; i < images.length; i += 1) {
            const image = images[i];
            if (!image.dataUrl && image.remoteUrl) {
                image.dataUrl = await tryInlineRemote(image.remoteUrl);
            }
        }
    }

    return {
        html: [
            ...htmlParts,
            ...htmlBodyParts,
            '  </div>',
            '',
            '</body>',
            '',
            '</html>',
        ].join('\n'),
        css: cssLines.join('\n'),
        js: buildMainJs(timelineEvents, linkPlan.declarations, {
            loop,
            totalDurationSeconds: totalDuration,
        }),
        images,
    };
}


/**
 * Inlines CSS, JS and image data URLs into the exported HTML so it can be shown
 * in an iframe `srcDoc` (used by the per-banner preview page).
 */
export const buildPreviewHtml = (pkg: BannerPackage): string => {
    let html = pkg.html
        .replace('<link rel="stylesheet" href="css/styles.css" />', `<style>\n${pkg.css}\n</style>`)
        .replace('<script src="js/main.js"></script>', `<script>\n${pkg.js}\n</script>`);

    for (const image of pkg.images) {
        const replacement = image.dataUrl || image.remoteUrl;
        if (!replacement) continue;
        html = html.split(`images/${image.name}`).join(replacement);
    }

    return html;
};

/** Packages the banner as a downloadable ZIP (index.html + css + js + images). */
export async function zipBannerPackage(pkg: BannerPackage): Promise<Blob> {
    const zip = new JSZip();
    const imgFolder = zip.folder('images');
    const cssFolder = zip.folder('css');
    const jsFolder = zip.folder('js');
    let html = pkg.html;

    for (const image of pkg.images) {
        if (image.dataUrl) {
            const base64 = image.dataUrl.split(',')[1];
            if (base64) imgFolder?.file(image.name, base64, { base64: true });
        } else if (image.remoteUrl) {
            try {
                const response = await fetch(image.remoteUrl);
                if (!response.ok) throw new Error('Image request failed with status ' + response.status);
                const blob = await response.blob();
                imgFolder?.file(image.name, blob);
            } catch (error) {
                console.warn(
                    'Could not bundle banner asset "' + image.name + '"; the exported HTML will load it from its source URL.',
                    error,
                );
                html = html.split('images/' + image.name).join(image.remoteUrl);
            }
        }
    }

    cssFolder?.file('styles.css', pkg.css);
    jsFolder?.file('main.js', pkg.js);
    zip.file('index.html', html);

    return zip.generateAsync({ type: 'blob' });
}
