import type { AnimationKeyframe } from '../store/designStore';
import { CLICK_TAG_NAMES, STANDARD_CLICK_TAG_NAMES } from '../store/designStore';
import type { ClickTagName, DesignElement, LinkClickTag, LinkTarget } from '../store/designStore';
import type { ElementBaseState, SpinPlan } from './keyframes';
import { getLoopPlays } from './keyframes';
import { NO_CAST, castAfter, castShadowCss, hasCast, type CastShadow } from './castShadow';

/**
 * Pure string builders for the exported HTML banner package
 * (index.html + css/styles.css + js/main.js).
 *
 * Keeping the CSS keyframe rules and the JavaScript timeline snippets out of the
 * React component makes them unit-testable -- which matters because the emitted
 * `js/main.js` must always be *syntactically valid JavaScript*: a single bad
 * character there makes the whole file fail to parse, so `window.onload` never
 * runs and NOTHING in the banner animates.
 */

/**
 * A keyframe offset for CSS: two decimals, or up to four when needed. The cut
 * frames of a layer that appears / disappears at a set time are 1ms apart,
 * which two decimals of a long banner would merge (83.33% for both 9.999s and
 * 10s of 12s), turning the cut into a fade.
 */
export const keyframePct = (value: number): string =>
    value.toFixed(4).replace(/(\.\d\d\d?)0+$/, '$1').replace(/(\.\d\d)0$/, '$1');

/**
 * CSS timing functions approximating the GSAP eases used by the editor.
 * GSAP's power/sine/expo curves map well onto cubic-bezier; elastic and bounce
 * cannot be expressed exactly in CSS, so they fall back to the closest
 * overshoot / decelerating curve to keep the feel of the preset.
 */
const CSS_EASE_MAP: Record<string, string> = {
    none: 'linear',
    linear: 'linear',
    // power1 = quad
    'power1.in': 'cubic-bezier(0.11, 0, 0.5, 0)',
    'power1.out': 'cubic-bezier(0.5, 1, 0.89, 1)',
    'power1.inOut': 'cubic-bezier(0.45, 0, 0.55, 1)',
    // power2 = cubic
    'power2.in': 'cubic-bezier(0.32, 0, 0.67, 0)',
    'power2.out': 'cubic-bezier(0.33, 1, 0.68, 1)',
    'power2.inOut': 'cubic-bezier(0.65, 0, 0.35, 1)',
    // power3 = quart
    'power3.in': 'cubic-bezier(0.5, 0, 0.75, 0)',
    'power3.out': 'cubic-bezier(0.25, 1, 0.5, 1)',
    'power3.inOut': 'cubic-bezier(0.76, 0, 0.24, 1)',
    // power4 = quint
    'power4.in': 'cubic-bezier(0.64, 0, 0.78, 0)',
    'power4.out': 'cubic-bezier(0.22, 1, 0.36, 1)',
    'power4.inOut': 'cubic-bezier(0.83, 0, 0.17, 1)',
    // sine
    'sine.in': 'cubic-bezier(0.12, 0, 0.39, 0)',
    'sine.out': 'cubic-bezier(0.61, 1, 0.88, 1)',
    'sine.inOut': 'cubic-bezier(0.37, 0, 0.63, 1)',
    // expo
    'expo.in': 'cubic-bezier(0.7, 0, 0.84, 0)',
    'expo.out': 'cubic-bezier(0.16, 1, 0.3, 1)',
    'expo.inOut': 'cubic-bezier(0.87, 0, 0.13, 1)',
    // back (overshoot)
    'back.in': 'cubic-bezier(0.36, 0, 0.66, -0.56)',
    'back.out': 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    'back.inOut': 'cubic-bezier(0.68, -0.6, 0.32, 1.6)',
    // elastic / bounce have no exact CSS equivalent -> closest feel
    'elastic.in': 'cubic-bezier(0.36, 0, 0.66, -0.56)',
    'elastic.out': 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    'elastic.inOut': 'cubic-bezier(0.68, -0.6, 0.32, 1.6)',
    'bounce.in': 'cubic-bezier(0.11, 0, 0.5, 0)',
    'bounce.out': 'cubic-bezier(0.5, 1, 0.89, 1)',
    'bounce.inOut': 'cubic-bezier(0.45, 0, 0.55, 1)',
    // step-style helper eases used by the animation catalog
    'steppedEase.out': 'steps(6, end)',
    'rough.out': 'linear',
};

/**
 * Looks an ease id up in `CSS_EASE_MAP`, tolerating a capitalized first letter
 * ("Power2.out") and never falling back to inherited Object.prototype members
 * (a plain `CSS_EASE_MAP['constructor']` would return a function).
 */
const lookupCssEase = (key: string): string | undefined => {
    const candidates = [key, key.charAt(0).toLowerCase() + key.slice(1)];
    for (const candidate of candidates) {
        if (Object.prototype.hasOwnProperty.call(CSS_EASE_MAP, candidate)) {
            return CSS_EASE_MAP[candidate];
        }
    }
    return undefined;
};

/** Maps a GSAP ease id (e.g. "power2.out") to a CSS timing function. */
export const gsapEaseToCss = (ease?: string): string => {
    if (!ease) return 'linear';
    const key = ease.trim();
    const direct = lookupCssEase(key);
    if (direct) return direct;
    // Tolerate "Power2.easeOut" style ids as well.
    const normalized = key
        .replace(/\.easeOut$/i, '.out')
        .replace(/\.easeInOut$/i, '.inOut')
        .replace(/\.easeIn$/i, '.in');
    return lookupCssEase(normalized) || 'linear';
};

export interface ElementAnimationCssOptions {
    /** DOM id of the element in the exported document, e.g. "el-abc". */
    id: string;
    /** Keyframes in absolute timeline seconds (from getElementKeyframes). */
    frames: AnimationKeyframe[];
    /** Resting base state of the element. */
    base: ElementBaseState;
    /** Element x/y so keyframe positions can be emitted as relative offsets. */
    elX: number;
    elY: number;
    /** Master timeline length; keyframe times become percentages of it. */
    totalDuration: number;
    /**
     * Builds the full CSS `filter` for an animated blur value. Images pass
     * one so an animated blur keeps the image's own blur and drop shadow
     * (a keyframe `filter` replaces the element's static one while it runs).
     */
    filterForBlur?: (blur: number) => string;
}

export interface ElementAnimationCss {
    /** `@keyframes` name to apply from JS. */
    animationName: string;
    /** CSS lines for the `@keyframes` block. */
    css: string[];
    /** Delay (ms) before the animation is attached. Always 0: keyframe percentages are absolute master-timeline times, so attaching with the document keeps delayed elements in sync. */
    startDelayMs: number;
    /** Length (ms) of one full play-through (the master timeline). */
    durationMs: number;
    /** True when the element must stay hidden in CSS until its animation starts. */
    initialHidden: boolean;
}

/**
 * Builds the `@keyframes` rule + timing metadata for one element's animation.
 * Returns null when the element has no keyframes (nothing to animate).
 */
export const buildElementAnimationCss = ({
    id,
    frames,
    base,
    elX,
    elY,
    totalDuration,
    filterForBlur,
}: ElementAnimationCssOptions): ElementAnimationCss | null => {
    if (frames.length === 0) return null;

    const animationName = 'anim-' + id;
    // Emitted in time order. Percentages are ABSOLUTE positions on the master
    // timeline (0% = the banner's first frame) and the animation is attached
    // with the document, so a keyframe at t seconds renders at t seconds in the
    // exported banner -- exactly what the editor preview scrubs to.
    const ordered = [...frames].sort((a, b) => a.time - b.time);
    const lastTime = Math.max(...ordered.map((f) => f.time));
    // Guard against a zero/negative master duration producing "Infinity%" keys.
    const span = totalDuration > 0 ? totalDuration : Math.max(lastTime, 0.001);

    const css: string[] = ['@keyframes ' + animationName + ' {'];

    // Preset keyframes carry the element's whole base state, so a fade-in would
    // otherwise emit "rotate(0deg) scaleX(1) scaleY(1)" and "filter: blur(0px)"
    // in every step. A property that is its identity value in EVERY keyframe adds
    // nothing -- and would then override whatever the page sets -- so it is
    // dropped. Dropping it everywhere (never just in some steps) keeps the CSS
    // interpolation of the remaining steps exact.
    const valueAt = (pick: (f: AnimationKeyframe) => number | undefined, fallback: number) =>
        frames.map((f) => {
            const value = pick(f);
            return value !== undefined ? value : fallback;
        });
    const isAlways = (values: number[], identity: number) => values.every((v) => v === identity);

    const skipRotation = isAlways(valueAt((f) => f.rotation, base.rotation), 0);
    const skipScaleX = isAlways(valueAt((f) => f.scaleX, base.scaleX), 1);
    const skipScaleY = isAlways(valueAt((f) => f.scaleY, base.scaleY), 1);
    const skipBlur = isAlways(valueAt((f) => f.blur, base.blur), 0);

    // Animated cast shadow (Shadow Drop / Pop): each step carries the shadow
    // as it stands there (channels a frame leaves unset hold their value), as
    // a drop-shadow() after any blur, in every step so it tweens smoothly.
    const withCast = hasCast(frames);
    const castAt = new Map<AnimationKeyframe, CastShadow>();
    if (withCast) {
        let running = NO_CAST;
        ordered.forEach((f) => {
            running = castAfter(running, f);
            castAt.set(f, running);
        });
    }

    const stepCss = (k: AnimationKeyframe): string => {
        const parts: string[] = [];
        const opacity = k.opacity !== undefined ? k.opacity : base.opacity;
        parts.push('opacity: ' + opacity / 100 + ';');

        const x = k.x !== undefined ? k.x - elX : 0;
        const y = k.y !== undefined ? k.y - elY : 0;
        let transformStr = 'translate(' + x + 'px, ' + y + 'px)';
        if (!skipRotation) transformStr += ' rotate(' + (k.rotation ?? base.rotation) + 'deg)';
        if (!skipScaleX) transformStr += ' scaleX(' + (k.scaleX ?? base.scaleX) + ')';
        if (!skipScaleY) transformStr += ' scaleY(' + (k.scaleY ?? base.scaleY) + ')';
        parts.push('transform: ' + transformStr + ';');

        if (k.letterSpacing !== undefined) parts.push('letter-spacing: ' + k.letterSpacing + 'px;');
        if (withCast) {
            const blur = k.blur ?? base.blur;
            const own = filterForBlur ? filterForBlur(skipBlur ? 0 : blur) : skipBlur ? '' : 'blur(' + blur + 'px)';
            const filter = [own === 'none' ? '' : own, castShadowCss(castAt.get(k) ?? NO_CAST, true)].filter(Boolean).join(' ');
            parts.push('filter: ' + filter + ';');
        } else if (k.blur !== undefined && !skipBlur) {
            const filter = filterForBlur ? filterForBlur(k.blur) || 'none' : 'blur(' + k.blur + 'px)';
            parts.push('filter: ' + filter + ';');
        }

        // Per-keyframe easing: the `animation` shorthand sets `linear`, and this
        // overrides the interpolation of the segment starting at this frame, so
        // the exported banner keeps the GSAP timing seen in the editor preview.
        const ease = gsapEaseToCss(k.easing);
        if (ease !== 'linear') parts.push('animation-timing-function: ' + ease + ';');

        return parts.join(' ');
    };

    const first = ordered[0];
    const firstPct = keyframePct((first.time / span) * 100);
    if (firstPct !== '0.00') {
        // The element starts after the banner begins: hold its first keyframe
        // from 0% so it neither flashes its resting state nor drifts towards
        // the first keyframe before its start time (the editor holds that
        // state from t=0 as well).
        css.push('  0.00% { ' + stepCss(first) + ' }');
    }
    ordered.forEach((k) => {
        css.push('  ' + keyframePct((k.time / span) * 100) + '% { ' + stepCss(k) + ' }');
    });
    // Hold the element's final state through the end of the banner. When no
    // 100% step is written the browser SYNTHESISES one from the element's own
    // computed style -- which is `opacity: 0` for anything that animates in --
    // so a "Stay on banner" layer would interpolate back to invisible across
    // the banner tail and freeze there (the reported "it disappears after the
    // animation" bug). An explicit terminal step pins the last keyframe's state
    // at 100%; "Disappear"/exit layers already land their opacity-0 frame at the
    // banner end, so this never overrides an intended fade-out.
    const last = ordered[ordered.length - 1];
    if ((last.time / span) * 100 < 99.995) {
        css.push('  100.00% { ' + stepCss(last) + ' }');
    }
    css.push('}');

    // An animation that begins from a hidden state also gets `opacity: 0` in
    // CSS, so the element neither flashes its resting state before the first
    // paint nor replays its entrance (the old "animation plays twice" bug).
    const firstOpacity = first.opacity !== undefined ? first.opacity : base.opacity;

    return {
        animationName,
        css,
        // Keyframe percentages carry the timeline position, so the animation is
        // attached as soon as the document loads; a delayed entrance simply
        // holds its first keyframe until its start time instead of playing the
        // whole timeline `startDelay` seconds late (which pushed the end-of-
        // banner fade past the end of the banner).
        startDelayMs: 0,
        durationMs: Math.max(1, Math.round(span * 1000)),
        initialHidden: firstOpacity / 100 < 0.02,
    };
};

/**
 * `@keyframes` for an element's continuous spin (see `getSpinPlan`). It runs
 * on the element INSIDE its motion wrapper, so it turns the element while the
 * wrapper's own animation moves / scales / fades it. Like the main animation
 * the percentages are absolute master-timeline positions.
 */
export const buildSpinAnimationCss = (opts: {
    id: string;
    plan: SpinPlan;
    totalDuration: number;
}): { animationName: string; css: string[]; durationMs: number } => {
    const { id, plan } = opts;
    const span = opts.totalDuration > 0 ? opts.totalDuration : Math.max(plan.stopEnd, 0.001);
    const animationName = 'spin-' + id;
    const pct = (t: number) => keyframePct((Math.min(t, span) / span) * 100) + '%';
    const deg = (d: number) => 'transform: rotate(' + Number(d.toFixed(3)) + 'deg);';
    const final = plan.degrees + plan.stopDegrees;
    const css = ['@keyframes ' + animationName + ' {'];
    css.push('  0.00% { ' + deg(0) + ' animation-timing-function: linear; }');
    if (plan.start > 0) css.push('  ' + pct(plan.start) + ' { ' + deg(0) + ' animation-timing-function: linear; }');
    if (plan.stopEnd > plan.end) {
        css.push('  ' + pct(plan.end) + ' { ' + deg(plan.degrees) + ' animation-timing-function: ' + gsapEaseToCss('power1.out') + '; }');
        css.push('  ' + pct(plan.stopEnd) + ' { ' + deg(final) + ' }');
    } else {
        css.push('  ' + pct(plan.end) + ' { ' + deg(plan.degrees) + ' }');
    }
    if ((plan.stopEnd / span) * 100 < 99.995) css.push('  100.00% { ' + deg(final) + ' }');
    css.push('}');
    return { animationName, css, durationMs: Math.max(1, Math.round(span * 1000)) };
};

/**
 * Geometry of the ISI "Prescribing Information" strip.
 *
 * The strip is a separate end-to-end band above the scrolling body. It carries
 * its OWN padding and vertical margin so the tray's ISI padding — which applies
 * to the scrolling content only — never shifts or shrinks it.
 */
export interface IsiHeaderStripStyle {
    paddingTop: number;
    paddingRight: number;
    paddingBottom: number;
    paddingLeft: number;
    /** Gap between the top of the tray and the strip (0 = flush). */
    marginTop: number;
    /** Gap between the strip and the scrolling body (0 = flush). */
    marginBottom: number;
    /** Height of the strip band itself, excluding its margins. */
    height: number;
    /** Height the strip takes out of the tray: margins + band. */
    totalHeight: number;
}

const ISI_HEADER_PADDING_DEFAULT = 4;
const ISI_HEADER_HEIGHT_DEFAULT = 20;

/** Reads a non-negative number, falling back when the field is unset. */
const nonNegative = (value: number | undefined, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback;

/**
 * Resolves the PI strip's own box. Padding/margin/height are read from the
 * element only — the ISI tray padding is deliberately not consulted, which is
 * what keeps the strip independent of the scrolling content's spacing.
 */
export const getIsiHeaderStripStyle = (
    el: Pick<
        DesignElement,
        | 'isiHeaderPadding'
        | 'isiHeaderPaddingTop'
        | 'isiHeaderPaddingRight'
        | 'isiHeaderPaddingBottom'
        | 'isiHeaderPaddingLeft'
        | 'isiHeaderMarginTop'
        | 'isiHeaderMarginBottom'
        | 'isiHeaderHeight'
    >,
): IsiHeaderStripStyle => {
    const pad = nonNegative(el.isiHeaderPadding, ISI_HEADER_PADDING_DEFAULT);
    const marginTop = nonNegative(el.isiHeaderMarginTop, 0);
    const marginBottom = nonNegative(el.isiHeaderMarginBottom, 0);
    const height = nonNegative(el.isiHeaderHeight, ISI_HEADER_HEIGHT_DEFAULT);

    return {
        paddingTop: nonNegative(el.isiHeaderPaddingTop, pad),
        paddingRight: nonNegative(el.isiHeaderPaddingRight, pad),
        paddingBottom: nonNegative(el.isiHeaderPaddingBottom, pad),
        paddingLeft: nonNegative(el.isiHeaderPaddingLeft, pad),
        marginTop,
        marginBottom,
        height,
        // The body starts after the strip AND its margins, so subtracting only
        // `height` used to overlap the body with the strip's bottom margin.
        totalHeight: marginTop + height + marginBottom,
    };
};

/**
 * Scoped CSS for the PI strip: its own end-to-end band with its own padding and
 * margin, independent of the ISI tray padding that governs the scrolling body.
 *
 * `!important` because the shared base stylesheet (`.patient_link p`) hard-codes
 * a padding and a `margin: 5px 0 10px 0`; without this the strip would keep the
 * old gaps and could never be made flush.
 */
export const buildIsiHeaderCss = (scope: string, el: DesignElement): string[] => {
    const s = getIsiHeaderStripStyle(el);
    const sel = scope.startsWith('#') ? scope : '#' + scope;

    return [
        sel + ' .patient_link { margin: ' + s.marginTop + 'px 0 ' + s.marginBottom + 'px 0 !important; ' +
            'height: ' + s.height + 'px; width: 100%; box-sizing: border-box; display: flex; align-items: center; }',
        sel + ' .patient_link p { margin: 0 !important; padding: ' + s.paddingTop + 'px ' + s.paddingRight + 'px ' +
            s.paddingBottom + 'px ' + s.paddingLeft + 'px !important; width: 100%; box-sizing: border-box; }',
    ];
};

/**
 * Resolved geometry of the standalone PI strip element.
 *
 * The strip is its own layer: it is positioned and z-ordered independently of
 * the ISI tray and carries its own padding, so the tray's ISI padding never
 * touches it.
 */
export interface PiStripStyle {
    paddingTop: number;
    paddingRight: number;
    paddingBottom: number;
    paddingLeft: number;
    background: string;
    borderRadius: number;
    align: 'left' | 'center' | 'right';
}

const PI_STRIP_PADDING_DEFAULT = 4;
const PI_STRIP_BACKGROUND_DEFAULT = '#E8FFF9';

/** Reads the standalone PI strip's own box. */
export const getPiStripStyle = (
    el: Pick<DesignElement, 'piBackground' | 'piPadding' | 'piPaddingTop' | 'piPaddingRight' | 'piPaddingBottom' | 'piPaddingLeft' | 'piBorderRadius' | 'piAlign'>,
): PiStripStyle => {
    const pad = nonNegative(el.piPadding, PI_STRIP_PADDING_DEFAULT);

    return {
        paddingTop: nonNegative(el.piPaddingTop, pad),
        paddingRight: nonNegative(el.piPaddingRight, pad),
        paddingBottom: nonNegative(el.piPaddingBottom, pad),
        paddingLeft: nonNegative(el.piPaddingLeft, pad),
        background: el.piBackground || PI_STRIP_BACKGROUND_DEFAULT,
        borderRadius: nonNegative(el.piBorderRadius, 0),
        align: el.piAlign === 'center' || el.piAlign === 'right' ? el.piAlign : 'left',
    };
};

/** True when a PI strip has plain text before or after its linked label. */
export const hasPiExtras = (el: Pick<DesignElement, 'piPrefix' | 'piSuffix'>): boolean => !!(el.piPrefix || el.piSuffix);

/**
 * Default gap between ISI bullet items, matching the reference EMR banner.
 */
const ISI_BULLET_SPACING_DEFAULT = 4;
/**
 * Default left indent of the ISI bullet list: 0, so bullets sit flush with the
 * tray's own padding instead of being pushed in by an extra step.
 */
const ISI_BULLET_INDENT_DEFAULT = 0;
/** Default gap between the bullet glyph and the text, in px. */
const ISI_BULLET_GAP_DEFAULT = 4;
/**
 * Width reserved for the bullet glyph itself. The "2" glyph is drawn at a
 * fixed 12px bold Arial by the base stylesheets (about 4.2px wide), so this
 * does not depend on the ISI font size.
 */
const ISI_BULLET_GLYPH_WIDTH = 5;

/**
 * Resolved spacing values for an ISI bullet list.
 *
 * Exported by the same module that writes the CSS so the canvas preview, the
 * Properties panel read-out and the generated banner can never disagree about
 * what a bullet looks like.
 */
export interface IsiBulletSpacing {
    /** Vertical gap between list items (`li` margin-bottom). */
    spacing: number;
    /** Left indent of the list (`ul` padding-left). */
    indent: number;
    /** Gap between the bullet glyph and the text (hanging indent). */
    gap: number;
    /** Left offset of the item text (glyph + gap); wrapped lines line up with it. */
    itemIndent: number;
}

/**
 * Reads the ISI bullet spacing off an element, clamping negatives and falling
 * back to the reference banner's values when a field is unset.
 */
export const getIsiBulletSpacing = (el: Pick<DesignElement, 'isiBulletSpacing' | 'isiBulletIndent' | 'isiBulletGap'>): IsiBulletSpacing => {
    const clamp = (value: number | undefined, fallback: number): number =>
        typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback;

    const gap = clamp(el.isiBulletGap, ISI_BULLET_GAP_DEFAULT);

    return {
        spacing: clamp(el.isiBulletSpacing, ISI_BULLET_SPACING_DEFAULT),
        indent: clamp(el.isiBulletIndent, ISI_BULLET_INDENT_DEFAULT),
        gap,
        // The hanging indent: the bullet sits in a box of this width at the
        // start of the item, so the first word starts `gap` px after the glyph
        // and wrapped lines align under it.
        itemIndent: ISI_BULLET_GLYPH_WIDTH + gap,
    };
};

/**
 * CSS declarations overriding the default ISI bullet list for one element.
 * Used by both the exported banner and the canvas preview (ISIOverlay).
 *
 * The bullet is an inline-block `::before`, so it cannot be moved with
 * `left`. Instead it gets a fixed-width box (glyph + gap) and the item a
 * matching hanging indent (`padding-left` with a negative `text-indent`): the
 * text starts after a real gap and wrapped lines line up under the first
 * word. The `::before` resets `text-indent`, which it would otherwise inherit
 * and use to push the glyph out of its own box.
 *
 * `!important` is required, not cosmetic. The ISI templates tag their bullet
 * items with utility classes (`.mb-7`, `.mb-10`, ...) which are themselves
 * declared `!important`, so an ordinary declaration here would ALWAYS lose to
 * the template class and the Gap control would appear to do nothing. The ID
 * selector alone cannot outrank an `!important` declaration.
 */
export const buildIsiBulletCss = (id: string, el: Pick<DesignElement, 'isiBulletSpacing' | 'isiBulletIndent' | 'isiBulletGap'>): string[] => {
    const { spacing, indent, itemIndent } = getIsiBulletSpacing(el);

    return [
        '#' + id + ' .isi ul { padding-left: ' + indent + 'px !important; }',
        '#' + id + ' .isi ul li { margin-bottom: ' + spacing + 'px !important; margin-left: 0; text-indent: -' + itemIndent + 'px; padding-left: ' + itemIndent + 'px; }',
        // line-height: inherit keeps the bullet level with its text when a
        // paragraph or the whole ISI uses a taller line height.
        '#' + id + ' .isi ul li::before { width: ' + itemIndent + 'px; text-indent: 0; line-height: inherit; }',
    ];
};

/**
 * The ISI's own line height (unitless multiplier), or undefined when unset or
 * invalid so the base stylesheet's 14px lines apply unchanged.
 */
export const getIsiLineHeight = (el: Pick<DesignElement, 'isiLineHeight'>): number | undefined => {
    const value = el.isiLineHeight;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
    return Math.min(4, Math.max(0.5, value));
};

/**
 * CSS for the ISI "Line Height" setting. The base stylesheets give h2, p and
 * ul a fixed `line-height: 14px`, which overrides anything set on the tray,
 * so the setting is applied to those blocks directly (ID scope beats the
 * class rules in the canvas and the export). A line height set on a single
 * paragraph in the ISI editor is an inline style and still wins over this.
 */
export const buildIsiLineHeightCss = (id: string, el: Pick<DesignElement, 'isiLineHeight'>): string[] => {
    const lineHeight = getIsiLineHeight(el);
    if (lineHeight === undefined) return [];
    return ['#' + id + ' .isi h2, #' + id + ' .isi p, #' + id + ' .isi ul { line-height: ' + lineHeight + '; }'];
};

const CSS_COLOR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%]+\)|[a-z]+)$/i;
const cssColor = (value: string | undefined): string | undefined => {
    const v = (value || '').trim();
    return v && CSS_COLOR.test(v) ? v : undefined;
};

/**
 * CSS for the ISI copy colours (headings, body text, bullets, links). Only the
 * colours that are set produce a rule, so a tray without them keeps the base
 * stylesheet's look. The ID scope beats the base `.isi h2 / p / ul` rules in
 * both the canvas overlay and the export; an inline `style="color:…"` inside
 * the ISI text still wins, as in a hand-coded banner.
 */
export const buildIsiColorCss = (
    id: string,
    el: Pick<DesignElement, 'isiHeadingColor' | 'isiTextColor' | 'isiBulletColor' | 'isiLinkColor'>,
): string[] => {
    const scope = '#' + id + ' .isi';
    const heading = cssColor(el.isiHeadingColor);
    const text = cssColor(el.isiTextColor);
    const bullet = cssColor(el.isiBulletColor);
    const link = cssColor(el.isiLinkColor);
    const rules: string[] = [];
    if (heading) rules.push(scope + ' h2 { color: ' + heading + '; }');
    if (text) rules.push(scope + ' p, ' + scope + ' ul { color: ' + text + '; }');
    if (bullet) rules.push(scope + ' ul li::before { color: ' + bullet + '; }');
    if (link) rules.push(scope + ' a { color: ' + link + '; }');
    return rules;
};

/** Scrollbar thumb size of an ISI tray (6 × 13 unless the tray sets its own). */
export const getIsiThumbSize = (el: Pick<DesignElement, 'isiScrollbarThumbWidth' | 'isiScrollbarThumbHeight'>): { width: number; height: number } => {
    const size = (v: number | undefined, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback);
    return { width: size(el.isiScrollbarThumbWidth, 6), height: size(el.isiScrollbarThumbHeight, 13) };
};

/**
 * The ISI font on the copy itself. The base stylesheets give `.isi h2 / p / ul`
 * their own Arial, so a font set on the tray alone never reached the text.
 * Unset = no rule (Arial as before).
 */
export const buildIsiFontCss = (id: string, el: Pick<DesignElement, 'isiFontFamily'>): string[] => {
    const family = (el.isiFontFamily || '').trim();
    if (!family || /[{};<>]/.test(family)) return [];
    const scope = '#' + id + ' .isi';
    return [scope + ' h2, ' + scope + ' p, ' + scope + ' ul { font-family: ' + family + '; }'];
};

/**
 * Where the ISI logo goes when the copy says so: put this marker in the ISI
 * text (e.g. before the copyright lines) and the logo is drawn there instead
 * of at the top or bottom of the copy.
 */
export const ISI_LOGO_MARKER = '<!--isi-logo-->';

/** The ISI text split around the logo marker, or null when it has none. */
export const splitAtIsiLogoMarker = (html: string): [string, string] | null => {
    const at = html.indexOf(ISI_LOGO_MARKER);
    return at < 0 ? null : [html.slice(0, at), html.slice(at + ISI_LOGO_MARKER.length)];
};

/**
 * The ISI copy box (width + padding) exactly as the canvas overlay lays it out:
 * `.isi` is the tray width minus 14px, with the tray's own padding. Emitted
 * only when the tray sets a padding, so older banners keep the base
 * stylesheet's box and export exactly as before.
 */
export const buildIsiBoxCss = (
    id: string,
    el: Pick<DesignElement, 'width' | 'isiPadding' | 'isiPaddingTop' | 'isiPaddingRight' | 'isiPaddingBottom' | 'isiPaddingLeft'>,
): string[] => {
    const set = [el.isiPadding, el.isiPaddingTop, el.isiPaddingRight, el.isiPaddingBottom, el.isiPaddingLeft].some(
        (v) => typeof v === 'number' && Number.isFinite(v),
    );
    if (!set) return [];
    const side = (v: number | undefined) => Math.max(0, (typeof v === 'number' && Number.isFinite(v) ? v : undefined) ?? el.isiPadding ?? 10);
    const width = el.width ? el.width - 14 : 280;
    return [
        '#' + id + ' .isi { box-sizing: border-box; width: ' + width + 'px; padding: ' +
            side(el.isiPaddingTop) + 'px ' + side(el.isiPaddingRight) + 'px ' + side(el.isiPaddingBottom) + 'px ' + side(el.isiPaddingLeft) + 'px; }',
    ];
};

/** Safely embeds a value as a JavaScript string literal (never breaks parsing). */
export const jsStringLiteral = (value: string): string => JSON.stringify(String(value ?? ''));

/** Escapes a value so it can sit inside a double-quoted HTML attribute. */
export const escapeHtmlAttribute = (value: string): string =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

/**
 * Adds the `https://` scheme when the designer typed a bare domain
 * ("www.example.com/cta" is what people actually paste). Anything else is
 * returned untouched so validation can reject it.
 */
export const normalizeLinkUrl = (raw?: string): string => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    // Junk that must never be turned into a link.
    if (/^(javascript|data|vbscript):/i.test(trimmed)) return trimmed;
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
    // A relative / fragment destination is fine as-is.
    if (/^([/#]|\.{1,2}\/)/.test(trimmed)) return trimmed;
    // "example.com", "example.com/path?q=1" -> https://…
    if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(trimmed)) return 'https://' + trimmed;
    return trimmed;
};

/**
 * Only http(s), mailto, tel and same-origin relative destinations are exported.
 * Anything else (`javascript:`, `data:`, …) is dropped so a design can never
 * ship a clickable XSS payload inside the exported banner or its preview.
 */
export const isSafeLinkUrl = (url?: string): boolean => {
    const trimmed = (url || '').trim();
    if (!trimmed) return false;
    if (/^(https?|mailto|tel):/i.test(trimmed)) return true;
    return /^([/#]|\.{1,2}\/)/.test(trimmed);
};

/** Where a link lives inside an element: the element box, or an ISI sub-link. */
export type LinkSlot = 'box' | 'isiLogo' | 'isiText';

/** One clickable location found on the banner. */
export interface LinkSource {
    elementId: string;
    slot: LinkSlot;
    /**
     * Position of the link inside the slot. Only `isiText` needs it, because
     * the ISI rich text can hold any number of anchors.
     */
    index?: number;
    url: string;
    target: LinkTarget;
    clickTag?: LinkClickTag;
}

/** What the exporter finally does with one link. */
export interface ElementLinkAssignment {
    /** Click-tag variable driving the click; absent = plain `href`. */
    name?: ClickTagName;
    url: string;
    target: LinkTarget;
}

/** One `var clickTagN = "…";` declaration of the exported banner. */
export interface ClickTagDeclaration {
    name: ClickTagName;
    url: string;
}

/** Result of resolving every link on the banner against the click-tag variables. */
export interface ClickTagPlan {
    /** Variables to declare (only the ones actually used). */
    declarations: ClickTagDeclaration[];
    /** Resolved link per `elementId:slot`. */
    byElementSlot: Record<string, ElementLinkAssignment>;
}

/** Map key for `ClickTagPlan.byElementSlot`. */
export const linkKey = (elementId: string, slot: LinkSlot, index?: number): string =>
    index === undefined ? elementId + ':' + slot : elementId + ':' + slot + ':' + index;

/** One `<a>` found inside the ISI rich text. */
export interface IsiTextAnchor {
    /** Position of the anchor in `el.isiText`, counting every anchor. */
    index: number;
    /** Normalized destination of the anchor (empty when it has no usable href). */
    url: string;
    /** The anchor's full opening tag, used to rebuild it with click-tag wiring. */
    openTag: string;
    /** Visible label of the anchor, for the Properties panel read-out. */
    text: string;
}

/** Opening tags of the anchors inside the ISI rich text, in document order. */
const ISI_ANCHOR_PATTERN = /<a\b[^>]*>/gi;

/** Removes any markup from a fragment, leaving its visible text. */
const stripHtml = (html: string): string =>
    html
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");
/** `href="…"` (single, double or unquoted) inside an anchor opening tag. */
const HREF_ATTRIBUTE_PATTERN = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

/**
 * Extracts every `<a>` of the ISI rich text so each one can be assigned a
 * click-tag variable instead of shipping as a hard-coded `href`.
 *
 * Section links such as `www.fda.gov/medwatch` and the Prescribing Information
 * link live inside this HTML, so without this they would bypass the click-tag
 * variables entirely.
 */
export const collectIsiTextAnchors = (isiText?: string): IsiTextAnchor[] => {
    const anchors: IsiTextAnchor[] = [];
    if (!isiText) return anchors;

    const pattern = new RegExp(ISI_ANCHOR_PATTERN.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(isiText)) !== null) {
        const openTag = match[0];
        const hrefMatch = new RegExp(HREF_ATTRIBUTE_PATTERN.source, 'i').exec(openTag);
        const rawHref = hrefMatch ? (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '') : '';
        const url = normalizeLinkUrl(rawHref);

        // Label = whatever sits between this opening tag and its closing tag,
        // with any nested markup stripped, so the panel can name the link.
        const innerStart = match.index + openTag.length;
        const closeIndex = isiText.toLowerCase().indexOf('</a', innerStart);
        const inner = isiText.slice(innerStart, closeIndex === -1 ? undefined : closeIndex);
        const text = stripHtml(inner).replace(/\s+/g, ' ').trim();

        anchors.push({
            index: anchors.length,
            url: isSafeLinkUrl(url) ? url : '',
            openTag,
            text,
        });
    }
    return anchors;
};

/** Strips `href` / `target` / `onclick` so the click-tag attributes can replace them. */
const stripAnchorNavigationAttributes = (openTag: string): string =>
    openTag
        .replace(/\s(?:href|target|onclick)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        // Removing the attributes can leave a doubled space after `<a`.
        .replace(/<a\s+/i, '<a ')
        .replace(/\s+>/, '>');

/**
 * Rebuilds the ISI rich text with each anchor wired to its click-tag variable.
 * `byIndex` maps the anchor's position in `el.isiText` to its assignment; an
 * anchor without an entry (unsafe or unassigned) keeps its original tag.
 */
export const applyIsiTextClickTags = (
    isiText: string,
    byIndex: Record<number, ElementLinkAssignment>,
): string => {
    if (!isiText) return '';

    let result = '';
    let cursor = 0;
    let index = 0;
    const pattern = new RegExp(ISI_ANCHOR_PATTERN.source, 'gi');
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(isiText)) !== null) {
        const start = match.index;
        const openTag = match[0];
        result += isiText.slice(cursor, start);

        const assignment = byIndex[index];
        result += assignment
            ? stripAnchorNavigationAttributes(openTag).replace(/^<a\s*/i, '<a ' + buildLinkAttributes(assignment) + ' ')
            : openTag;

        cursor = start + openTag.length;
        index += 1;
    }

    return result + isiText.slice(cursor);
};

/**
 * Collects every clickable location on the banner, in DOM (z-order) order:
 * for each element its box, then the ISI header strip, the ISI logo and every
 * `<a>` inside the ISI rich text.
 *
 * The ISI tray itself never gets a box hotspot — it would swallow the tray's
 * own scrolling and hover-to-pause behaviour — so its links are the strip, the
 * logo and its rich-text anchors (the ISI section links such as the medwatch
 * and Prescribing Information references).
 */
export const collectLinkSources = (elements: DesignElement[]): LinkSource[] => {
    const sources: LinkSource[] = [];

    for (const el of elements) {
        if (el.visible === false) continue;

        if (el.type === 'isiScroll') {
            const logoUrl = normalizeLinkUrl(el.isiLogoLink);
            if (el.isiLogoSrc && isSafeLinkUrl(logoUrl)) {
                sources.push({
                    elementId: el.id,
                    slot: 'isiLogo',
                    url: logoUrl,
                    target: '_blank',
                    clickTag: el.isiLogoClickTag,
                });
            }
            // Section links inside the ISI rich text, e.g. "www.fda.gov/medwatch"
            // and the Prescribing Information link. They share the click-tag
            // variables with the rest of the banner instead of exporting as
            // hard-coded hrefs, and each one can be pinned to a specific
            // variable from the Properties panel.
            for (const anchor of collectIsiTextAnchors(el.isiText)) {
                if (!anchor.url) continue;
                sources.push({
                    elementId: el.id,
                    slot: 'isiText',
                    index: anchor.index,
                    url: anchor.url,
                    target: '_blank',
                    clickTag: el.isiTextClickTags?.[anchor.index],
                });
            }
            continue;
        }

        const url = normalizeLinkUrl(el.linkUrl);
        if (!isSafeLinkUrl(url)) continue;

        sources.push({
            elementId: el.id,
            slot: 'box',
            url,
            target: el.linkTarget === '_self' ? '_self' : '_blank',
            clickTag: el.linkClickTag,
        });
    }

    return sources;
};

/**
 * Resolves every link against the three click-tag variables:
 *
 * - an explicit `clickTagN` keeps that variable while it is free; if the same
 *   URL already owns it the link reuses it, otherwise the link is re-assigned
 *   so two different destinations can never overwrite each other,
 * - `auto` / undefined reuses a variable already pointing at the very same
 *   destination (an ISI section link pointing at the same PI document as a
 *   hotspot must not burn a second variable), then takes the next free one
 *   (clickTag1 -> 2 -> 3),
 * - `none` exports a plain `href`,
 * - once all three variables are taken the remaining links fall back to a plain
 *   `href` as well, so a link is never silently dropped.
 */
export const buildClickTagPlan = (sources: LinkSource[]): ClickTagPlan => {
    const declarations: ClickTagDeclaration[] = [];
    const byElementSlot: Record<string, ElementLinkAssignment> = {};

    for (const source of sources) {
        const key = linkKey(source.elementId, source.slot, source.index);
        const requested = source.clickTag;

        if (requested === 'none') {
            byElementSlot[key] = { url: source.url, target: source.target };
            continue;
        }

        if (requested && requested !== 'auto') {
            const owner = declarations.find((d) => d.name === requested);
            if (!owner || owner.url === source.url) {
                if (!owner) declarations.push({ name: requested, url: source.url });
                byElementSlot[key] = { name: requested, url: source.url, target: source.target };
                continue;
            }
            // Requested variable belongs to another destination -> next free one.
        } else {
            // Same destination as an existing variable: reuse it instead of
            // consuming another one, so the three variables stay available for
            // genuinely different destinations.
            const sameUrl = declarations.find((d) => d.url === source.url);
            if (sameUrl) {
                byElementSlot[key] = { name: sameUrl.name, url: source.url, target: source.target };
                continue;
            }
        }

        // Auto links share clickTag1-3; a link that asked for a named variable
        // which another destination owns may also move on to clickTag4.
        const pool = requested && requested !== 'auto' ? CLICK_TAG_NAMES : STANDARD_CLICK_TAG_NAMES;
        const free = pool.find((name) => !declarations.some((d) => d.name === name));
        if (!free) {
            byElementSlot[key] = { url: source.url, target: source.target };
            continue;
        }

        declarations.push({ name: free, url: source.url });
        byElementSlot[key] = { name: free, url: source.url, target: source.target };
    }

    return { declarations, byElementSlot };
};

/** Plan straight from the element list (shared by the exporter and the UI). */
export const buildClickTagPlanForElements = (elements: DesignElement[]): ClickTagPlan =>
    buildClickTagPlan(collectLinkSources(elements));

/**
 * Emits the `var clickTagN = …;` lines the exported banner declares: always
 * clickTag1-3 (unused ones keep the conventional `"#"` placeholder, so ad
 * platforms always find the same set of globals), plus clickTag4 when a link
 * uses it.
 */
export const buildClickTagDeclarations = (declarations: ClickTagDeclaration[]): string[] =>
    CLICK_TAG_NAMES.filter((name) => STANDARD_CLICK_TAG_NAMES.includes(name) || declarations.some((d) => d.name === name)).map((name) => {
        const used = declarations.find((d) => d.name === name);
        return 'var ' + name + ' = ' + jsStringLiteral(used ? used.url : '#') + ';';
    });

/**
 * Banner-level click tag — the design-wide "Use as click tag" switch, its
 * click-through URL and where a click opens. This is the standard `clickTag`
 * global ad platforms look for and overwrite at serve time (same behaviour as
 * The Brief's HTML5 export); element links keep their own `clickTag1..3`.
 */
export interface BannerClickTag {
    /** When true the URL is declared as `clickTag` and the whole banner opens it. */
    enabled: boolean;
    url?: string;
    target: LinkTarget;
}

/**
 * The URL the exported banner declares as its click tag: the configured
 * destination when the switch is on and it passes the safety check, otherwise
 * empty (the declaration then keeps the conventional `"#"` placeholder).
 */
export const resolveBannerClickTagUrl = (banner?: BannerClickTag): string => {
    if (!banner?.enabled) return '';
    const url = normalizeLinkUrl(banner.url);
    return isSafeLinkUrl(url) ? url : '';
};

/**
 * `var clickTag = "…";` — emitted once in the `<head>` of the exported HTML,
 * but ONLY when a real destination is configured. Ad platforms rewrite this
 * declaration or set `window.clickTag` themselves, so when the design never
 * configured one we emit nothing rather than a `"#"` placeholder: the click
 * handler still reads `window.clickTag` behind a `typeof` guard at click time,
 * so an absent declaration simply leaves the banner non-clickable until a
 * platform fills it in.
 */
export const buildBannerClickTagDeclaration = (banner?: BannerClickTag): string => {
    const url = resolveBannerClickTagUrl(banner);
    return url ? 'var clickTag = ' + jsStringLiteral(url) + ';' : '';
};

/**
 * JS timeline entry that makes the whole banner the click area of the
 * banner-level click tag, mirroring The Brief's runtime:
 *
 * - the destination is resolved AT CLICK TIME from, in order: a `?clickTag=`
 *   query parameter (what ad tags append), `window.clickTag` (what ad
 *   platforms overwrite) and finally the URL declared in the HTML head — so a
 *   served ad can retarget the creative without editing any exported file;
 * - clicks on element hotspots / ISI links (any anchor) keep their own
 *   destination and never open the banner click tag;
 * - with no resolvable destination the banner stays non-clickable.
 */
export const buildBannerClickTagEvent = (banner?: BannerClickTag): string =>
    '      { time: 0, action: () => {\n' +
    '        var el = document.getElementById("banner");\n' +
    '        if (!el) return;\n' +
    '        var defaultUrl = ' + jsStringLiteral(resolveBannerClickTagUrl(banner)) + ';\n' +
    '        var target = ' + jsStringLiteral(banner?.target === '_self' ? '_self' : '_blank') + ';\n' +
    '        var readParam = function (name) {\n' +
    '          var query = window.location && window.location.search ? window.location.search.substring(1) : "";\n' +
    '          var parts = query.split(name + "=");\n' +
    '          if (!parts[1]) return "";\n' +
    '          var value = parts[1].replace(/&.+$/, "");\n' +
    '          try { value = decodeURIComponent(value); } catch (err) { return ""; }\n' +
    '          return /^(https?:\\/\\/|mailto:|\\/)/i.test(value) ? value : "";\n' +
    '        };\n' +
    '        var resolve = function () {\n' +
    '          var param = readParam("clickTag") || readParam("clickTAG");\n' +
    '          if (param) return param;\n' +
    '          if (typeof window.clickTag === "string" && window.clickTag && window.clickTag !== "#") return window.clickTag;\n' +
    '          return defaultUrl;\n' +
    '        };\n' +
    '        if (resolve()) el.style.cursor = "pointer";\n' +
    '        window.getClickTagValue = function (name) { return readParam(name || "clickTag"); };\n' +
    '        el.addEventListener("click", function (event) {\n' +
    '          var node = event.target;\n' +
    '          if (node && typeof node.closest === "function" && node.closest("a")) return;\n' +
    '          var url = resolve();\n' +
    '          if (!url) return;\n' +
    '          window.open(url, target);\n' +
    '        });\n' +
    '      } },';

/**
 * `href` / `onclick` / `target` attributes for one exported link. Click-tagged
 * links go through `window.open(window.clickTagN, …)` exactly like the
 * hand-written reference banners, which is what ad platforms look for.
 */
export const buildLinkAttributes = (link: ElementLinkAssignment): string => {
    const target = link.target === '_self' ? '_self' : '_blank';
    if (link.name) {
        return (
            'href="#" onclick="window.open(window.' +
            link.name +
            ", '" +
            target +
            "'); return false;\" target=\"" +
            target +
            '"'
        );
    }
    return 'href="' + escapeHtmlAttribute(link.url) + '" target="' + target + '"';
};

/**
 * Transparent anchor placed over a linked element, so the element's box (its
 * exact position and size on the banner) becomes the clickable area. Sharing
 * the element's z-index keeps it directly above that element, and below any
 * layer stacked on top of it.
 */
export const buildClickHotspot = (opts: {
    /** DOM id, e.g. "link-el-hero". */
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    z: number;
    link: ElementLinkAssignment;
}): string =>
    '          <a id="' +
    opts.id +
    '" class="clicktag-area" ' +
    buildLinkAttributes(opts.link) +
    ' style="left: ' +
    opts.x +
    'px; top: ' +
    opts.y +
    'px; width: ' +
    opts.width +
    'px; height: ' +
    opts.height +
    'px; z-index: ' +
    opts.z +
    ';"></a>';

/**
 * JS timeline entry that attaches the CSS animation to one element.
 *
 * The animation is detached first and the element is forced to reflow before it
 * is attached again. Re-assigning an identical `animation` shorthand is a no-op
 * in every browser, so without this reset a looping banner would play each
 * element's entrance once and then freeze on its final frame instead of
 * restarting every cycle.
 */
export const buildAnimationStartEvent = (opts: {
    id: string;
    startDelayMs: number;
    durationMs: number;
    loop: boolean;
    /** With `loop`: number of plays (unset / 0 = infinite). */
    loopCount?: number;
    animationName: string;
}): string =>
    '      { time: ' + opts.startDelayMs + ', action: () => {\n' +
    '        var el = document.getElementById(' + jsStringLiteral(opts.id) + ');\n' +
    '        if (el) {\n' +
    // Restart-safe: drop the previous animation, flush layout, re-attach.
    '          el.style.animation = "none";\n' +
    '          void el.offsetWidth;\n' +
    '          el.style.animation = ' + jsStringLiteral(
        opts.durationMs + 'ms linear' +
        (opts.loop ? ' ' + (getLoopPlays(opts.loopCount) || 'infinite') : '') +
        ' ' + opts.animationName,
    ) + ';\n' +
    // Must come after the shorthand, which resets animation-fill-mode to none.
    '          el.style.animationFillMode = "forwards";\n' +
    '        }\n' +
    '      } },';

/** JS timeline entry that starts a background/inline video as soon as the banner loads. */
export const buildVideoAutoplayEvent = (id: string): string =>
    '      { time: 0, action: () => {\n' +
    '        var v = document.getElementById(' + jsStringLiteral(id) + ');\n' +
    '        if (v) v.play().catch(() => {});\n' +
    '      } },';

/**
 * JS timeline entry that triggers word-by-word text animation on one element.
 * Adds the `animate-words` class to the container so each <span class="word">
 * starts its staggered CSS keyframe animation. The per-word animation-delay
 * (already written inline on each span) creates the stagger between words.
 */
export const buildWordAnimationEvent = (opts: {
    id: string;
    startDelayMs: number;
}): string =>
    '      { time: ' + opts.startDelayMs + ', action: () => {\n' +
    '        var el = document.getElementById(' + jsStringLiteral(opts.id) + ');\n' +
    '        if (el) el.classList.add("animate-words");\n' +
    '      } },';

/**
 * JS timeline entries for a letter/word text effect (utils/textAnimations).
 * Re-assigning innerHTML recreates the unit spans, which resets every CSS
 * animation to its first (hidden) frame — so a looping banner replays the
 * effect from scratch each cycle. A reset at time 0 hides the text again
 * before a delayed effect starts.
 */
export const buildTextAnimationEvents = (opts: {
    id: string;
    startDelayMs: number;
}): string[] => {
    const idLit = jsStringLiteral(opts.id);
    const events: string[] = [];
    if (opts.startDelayMs > 0) {
        events.push(
            '      { time: 0, action: () => {\n' +
            '        var el = document.getElementById(' + idLit + ');\n' +
            '        if (el && el.classList.contains("ta-run")) { el.classList.remove("ta-run"); el.innerHTML = el.innerHTML; }\n' +
            '      } },',
        );
    }
    events.push(
        '      { time: ' + opts.startDelayMs + ', action: () => {\n' +
        '        var el = document.getElementById(' + idLit + ');\n' +
        '        if (!el) return;\n' +
        '        el.classList.remove("ta-run");\n' +
        '        el.innerHTML = el.innerHTML;\n' +
        '        void el.offsetWidth;\n' +
        '        el.classList.add("ta-run");\n' +
        '      } },',
    );
    return events;
};

/**
 * JS timeline entry wiring the ISI tray's scrolling in the exported banner.
 *
 * The tray is ALWAYS manually scrollable, matching the in-app preview:
 *  - the mouse wheel scrolls it up/down while the pointer is over the tray, and
 *  - the iScroll-style scrollbar indicator can be dragged (or its track clicked)
 *    to scroll by hand.
 *
 * When `autoScroll` is set (the "Auto ISI Scroll" toggle) the tray ALSO runs its
 * own scroll clock — independent of the banner timeline: it waits `startDelayMs`,
 * then scrolls the content top -> bottom over `scrollDuration` seconds, holds at
 * the bottom for `holdDuration` seconds, then snaps back to the top and repeats.
 * Hovering pauses that clock (leaving resumes it from the same spot), and any
 * manual wheel / drag hands the clock back at the newly scrolled position.
 */
/** Seconds, rounded to the millisecond, for the generated script. */
const round3 = (v: number): number => Math.round(v * 1000) / 1000;

export const buildIsiScrollEvent = (opts: {
    contentId: string;
    indicatorId: string;
    startDelayMs: number;
    /** Seconds for one full top -> bottom pass (defaults to 60). */
    scrollDuration?: number;
    /** Seconds to hold at the bottom before resetting (defaults to 3). */
    holdDuration?: number;
    /**
     * When false the tray is not auto-scrolled — it stays parked at the top until
     * the user scrolls it — but the manual wheel / scrollbar handlers remain.
     */
    autoScroll?: boolean;
    /** Passes top -> bottom; 0 / unset = loop forever (see getIsiScrollPlan). */
    plays?: number;
    /** After the last pass: back to the top after the hold (default) or stay at the end. */
    ending?: 'top' | 'stay';
}): string => {
    const plays = Math.max(0, Math.round(opts.plays || 0));
    const ending = opts.ending ?? 'top';
    const scrollDuration = Math.max(1, opts.scrollDuration || 60);
    const holdDuration = Math.max(0, opts.holdDuration ?? 3);
    const autoScroll = opts.autoScroll !== false;
    const cycleSeconds = scrollDuration + holdDuration;
    // Manual handlers attach immediately when there is no auto pass to wait for.
    const time = autoScroll ? Math.max(0, Math.round(opts.startDelayMs)) : 0;
    // Re-point the auto clock at a manual position so the pass resumes smoothly.
    // Keeps the pass number: only the position inside the current pass moves.
    const resyncClock = autoScroll
        ? 'elapsed = Math.floor(elapsed / ' + cycleSeconds + ') * ' + cycleSeconds + ' + (maxScroll() > 0 ? (scrollY / maxScroll()) * ' + scrollDuration + ' : 0);'
        : '';

    const lines: string[] = [
        '      { time: ' + time + ', action: () => {',
        '        const content = document.getElementById(' + jsStringLiteral(opts.contentId) + ');',
        '        const indicator = document.getElementById(' + jsStringLiteral(opts.indicatorId) + ');',
        // Set up once: a looping banner re-runs every timeline entry each cycle,
        // which would stack scroll clocks and handlers on the tray.
        '        if (content && content.parentElement && !content.getAttribute("data-isi-scroll")) {',
        '          content.setAttribute("data-isi-scroll", "on");',
        '          const parent = content.parentElement;',
        // Measured live: the logo and web fonts can finish loading after the
        // pass starts and change the copy's height, so a value taken once would
        // leave the copy and the thumb out of step.
        '          const maxScroll = () => Math.max(0, content.scrollHeight - parent.clientHeight);',
        '          {',
        '            const track = parent.querySelector(".iScrollVerticalScrollbar");',
        '            const tray = content.closest(".isi-main") || parent;',
        '            var scrollY = 0;',
    ];
    if (autoScroll) {
        lines.push('            var elapsed = 0;', '            var last = null;', '            var paused = false;');
    }
    lines.push(
        // One writer for the tray position: it clamps to the scrollable range and
        // keeps the content and the indicator in lockstep. The auto clock, the
        // mouse wheel and the scrollbar drag all funnel through here.
        '            const applyScroll = (px) => {',
        '              const max = maxScroll();',
        '              scrollY = Math.max(0, Math.min(max, px));',
        '              content.style.transform = "translateY(" + (-scrollY) + "px)";',
        '              if (indicator && track) {',
        '                const travel = Math.max(0, track.clientHeight - (indicator.offsetHeight || 13));',
        '                const indicatorY = max > 0 ? (scrollY / max) * travel : 0;',
        '                indicator.style.transform = "translateY(" + indicatorY + "px)";',
        '              }',
        '            };',
        // Keep the thumb in place when the copy's height changes (late fonts / logo).
        '            if (typeof ResizeObserver !== "undefined") new ResizeObserver(function () { applyScroll(scrollY); }).observe(content);',
    );

    if (autoScroll) {
        lines.push(
            '            // Hover freezes the tray; leaving resumes from the same spot.',
            '            tray.addEventListener("mouseenter", function () { paused = true; });',
            '            tray.addEventListener("mouseleave", function () { paused = false; });',
        );
    }
    lines.push(
        // Mouse wheel over the tray scrolls it by hand (and never scrolls the page).
        '            tray.addEventListener("wheel", function (e) {',
        '              if (maxScroll() <= 0) return;',
        '              e.preventDefault();',
        '              applyScroll(scrollY + e.deltaY * 0.5);',
    );
    if (autoScroll) lines.push('              ' + resyncClock);
    lines.push(
        '            }, { passive: false });',
        // Scrollbar indicator drag: pointer-drag the indicator (or click the
        // track) to scroll up/down manually — user-driven, never automated.
        '            if (track) {',
        '              var dragging = false;',
        '              const dragScrollTo = (clientY) => {',
        '                const rect = track.getBoundingClientRect();',
        '                if (rect.height <= 0) return;',
        // The thumb's centre follows the pointer (same mapping as the editor).
        '                const thumb = indicator ? indicator.offsetHeight || 13 : 0;',
        '                const ratio = Math.max(0, Math.min(1, (clientY - rect.top - thumb / 2) / Math.max(1, rect.height - thumb)));',
        '                applyScroll(ratio * maxScroll());',
    );
    if (autoScroll) lines.push('                ' + resyncClock);
    lines.push(
        '              };',
        '              track.addEventListener("pointerdown", function (e) {',
        '                dragging = true;',
        '                if (track.setPointerCapture) { try { track.setPointerCapture(e.pointerId); } catch (err) {} }',
        '                e.preventDefault();',
        '                dragScrollTo(e.clientY);',
        '              });',
        '              track.addEventListener("pointermove", function (e) {',
        '                if (dragging) dragScrollTo(e.clientY);',
        '              });',
        '              const endDrag = function (e) {',
        '                if (!dragging) return;',
        '                dragging = false;',
        '                if (track.releasePointerCapture) { try { track.releasePointerCapture(e.pointerId); } catch (err) {} }',
        '              };',
        '              track.addEventListener("pointerup", endDrag);',
        '              track.addEventListener("pointercancel", endDrag);',
        '            }',
    );
    if (autoScroll) {
        lines.push(
            '            const animate = (timestamp) => {',
            '              if (last === null) last = timestamp;',
            '              const dt = (timestamp - last) / 1000;',
            '              last = timestamp;',
            '              if (paused) { requestAnimationFrame(animate); return; }',
            '              elapsed += dt;',
            '              // ISI own clock: scroll top->bottom, hold at the bottom, then reset' +
                (plays > 0 ? ' (' + plays + ' pass' + (plays === 1 ? '' : 'es') + ', then ' + (ending === 'top' ? 'rest at the top).' : 'stay at the end).') : ', forever.'),
            // Counted passes: stop once the last pass is over (after its hold
            // for 'top'; as soon as it reaches the bottom for 'stay').
            ...(plays > 0
                ? ['              if (elapsed >= ' + round3(ending === 'top' ? plays * cycleSeconds : (plays - 1) * cycleSeconds + scrollDuration) + ') { applyScroll(' + (ending === 'top' ? '0' : 'maxScroll()') + '); return; }']
                : []),
            '              const cycle = ' + cycleSeconds + ';',
            '              const phase = elapsed % cycle;',
            '              const progress = phase < ' + scrollDuration + ' ? phase / ' + scrollDuration + ' : 1;',
            '              applyScroll(maxScroll() * progress);',
            '              requestAnimationFrame(animate);',
            '            };',
            '            requestAnimationFrame(animate);',
        );
    }
    lines.push('          }', '        }', '      } },');
    return lines.join('\n');
};


/**
 * Assembles the exported `js/main.js`: clickTags + the animation timeline.
 *
 * Every entry runs through `setTimeout` once the window has finished loading.
 * When the banner loops, the whole timeline is re-armed on every cycle so each
 * element replays its entrance / "Disappear" exactly like the editor preview.
 */
export const buildMainJs = (
    events: string[],
    clickTags: ClickTagDeclaration[] = [],
    options: { loop?: boolean; totalDurationSeconds?: number } = {},
): string => {
    const lines: string[] = [];
    lines.push('// Banner animation timeline');
    lines.push(...buildClickTagDeclarations(clickTags));
    lines.push('');
    lines.push('var animationTimeline = [');
    lines.push(...events);
    lines.push('];');
    lines.push('');
    lines.push('function runAnimationTimeline() {');
    lines.push('  animationTimeline.forEach(function(event) {');
    lines.push('    setTimeout(event.action, event.time);');
    lines.push('  });');
    lines.push('}');
    lines.push('');
    lines.push('window.onload = function() {');
    if (options.loop && (options.totalDurationSeconds ?? 0) > 0) {
        const cycleMs = Math.max(1, Math.round((options.totalDurationSeconds as number) * 1000));
        lines.push('  runAnimationTimeline();');
        lines.push('  // Looping banner: restart the timeline every cycle. Re-running the');
        lines.push('  // start events re-attaches each CSS animation from its first frame,');
        lines.push('  // so "Stay on banner" and "Disappear" layers reset every loop.');
        lines.push('  window.setInterval(runAnimationTimeline, ' + cycleMs + ');');
    } else {
        lines.push('  runAnimationTimeline();');
    }
    lines.push('};');
    return lines.join('\n');
};
