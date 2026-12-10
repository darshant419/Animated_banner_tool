import type { DesignElement } from '../store/designStore';
import { normalizeCrop } from './imageCrop';

/**
 * Image effects (blur, opacity, drop shadow) and aspect-ratio locking.
 *
 * The canvas and the exported HTML5 banner read the same values from here so
 * an image looks the same in both:
 * - blur   -> canvas `ctx.filter = blur()` / CSS `filter: blur()`
 * - shadow -> Konva shadow (follows the image's transparency) / CSS
 *             `filter: drop-shadow()` (also follows transparency)
 * - opacity is the element's ordinary `opacity` (0-100), already handled by
 *   the animation base state on both sides.
 */

export const IMAGE_BLUR_MAX = 40;

/** Shadow applied when the user switches the image shadow on. */
export const DEFAULT_IMAGE_SHADOW = {
    shadowColor: '#000000',
    shadowBlur: 12,
    shadowOffsetX: 0,
    shadowOffsetY: 6,
    shadowOpacity: 0.35,
} as const satisfies Partial<DesignElement>;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const finite = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** Image blur radius in px (0 = sharp). Only images carry a static blur. */
export const getImageBlur = (el: Pick<DesignElement, 'type' | 'blur'>): number =>
    el.type === 'image' ? clamp(finite(el.blur), 0, IMAGE_BLUR_MAX) : 0;

/** True when the element draws a visible drop shadow. */
export const hasElementShadow = (
    el: Pick<DesignElement, 'shadowColor' | 'shadowBlur' | 'shadowOffsetX' | 'shadowOffsetY' | 'shadowOpacity'>,
): boolean =>
    Boolean(el.shadowColor) &&
    (el.shadowOpacity ?? 1) > 0 &&
    (finite(el.shadowBlur) > 0 || finite(el.shadowOffsetX) !== 0 || finite(el.shadowOffsetY) !== 0);

/** `color` at `opacity` (0-1) as a CSS colour. Hex colours become rgba(). */
export const colorWithOpacity = (color: string, opacity: number): string => {
    const alpha = clamp(opacity, 0, 1);
    const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
        const digits = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
        const r = parseInt(digits.slice(0, 2), 16);
        const g = parseInt(digits.slice(2, 4), 16);
        const b = parseInt(digits.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, ${Math.round(alpha * 1000) / 1000})`;
    }
    if (alpha >= 1) return color;
    return `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
};

/** CSS `drop-shadow()` matching the Konva shadow, or '' when there is none. */
export const getDropShadowCss = (el: DesignElement): string => {
    if (!hasElementShadow(el)) return '';
    const x = finite(el.shadowOffsetX);
    const y = finite(el.shadowOffsetY);
    // Canvas shadowBlur and CSS drop-shadow blur both mean "2 x standard deviation".
    const blur = Math.max(0, finite(el.shadowBlur));
    return `drop-shadow(${x}px ${y}px ${blur}px ${colorWithOpacity(el.shadowColor as string, el.shadowOpacity ?? 1)})`;
};

type ShadowFields = Pick<DesignElement, 'shadowColor' | 'shadowBlur' | 'shadowOffsetX' | 'shadowOffsetY' | 'shadowOpacity'>;

/** Clears every shadow field (no shadow). */
export const NO_SHADOW: ShadowFields = {
    shadowColor: undefined,
    shadowBlur: undefined,
    shadowOffsetX: undefined,
    shadowOffsetY: undefined,
    shadowOpacity: undefined,
};

/** Shadow applied when the user switches a text shadow on. */
export const DEFAULT_TEXT_SHADOW = {
    shadowColor: '#000000',
    shadowBlur: 4,
    shadowOffsetX: 2,
    shadowOffsetY: 2,
    shadowOpacity: 0.5,
} as const satisfies ShadowFields;

/** One-click text shadow looks. */
export const TEXT_SHADOW_PRESETS: Array<{ label: string; shadow: ShadowFields }> = [
    { label: 'Soft', shadow: { ...DEFAULT_TEXT_SHADOW } },
    { label: 'Hard', shadow: { shadowColor: '#000000', shadowBlur: 0, shadowOffsetX: 2, shadowOffsetY: 2, shadowOpacity: 0.8 } },
    { label: 'Lift', shadow: { shadowColor: '#000000', shadowBlur: 10, shadowOffsetX: 0, shadowOffsetY: 4, shadowOpacity: 0.35 } },
    { label: 'Glow', shadow: { shadowColor: '#ffffff', shadowBlur: 8, shadowOffsetX: 0, shadowOffsetY: 0, shadowOpacity: 1 } },
];

/**
 * CSS `text-shadow` matching the Konva text shadow (same blur meaning: 2 ×
 * standard deviation), or '' when there is none. Used by the rich-text and
 * text-effect overlays on the canvas, the inline editor and the export.
 */
export const getTextShadowCss = (el: ShadowFields): string => {
    if (!hasElementShadow(el)) return '';
    const x = finite(el.shadowOffsetX);
    const y = finite(el.shadowOffsetY);
    const blur = Math.max(0, finite(el.shadowBlur));
    return `${x}px ${y}px ${blur}px ${colorWithOpacity(el.shadowColor as string, el.shadowOpacity ?? 1)}`;
};

/**
 * The CSS `filter` for an exported image: its blur plus its drop shadow.
 * `extraBlur` adds an animated blur (keyframes) on top of the static one.
 */
export const getImageFilterCss = (el: DesignElement, extraBlur = 0): string => {
    const blur = getImageBlur(el) + Math.max(0, extraBlur);
    const parts: string[] = [];
    if (blur > 0) parts.push(`blur(${Math.round(blur * 100) / 100}px)`);
    const shadow = getDropShadowCss(el);
    if (shadow) parts.push(shadow);
    return parts.join(' ');
};

/** Images keep their proportions unless the user unlocks them. */
export const isAspectRatioLocked = (el: Pick<DesignElement, 'type' | 'lockAspectRatio'> | null | undefined): boolean =>
    Boolean(el && el.type === 'image' && el.lockAspectRatio !== false);

/**
 * New width/height when one side is typed in ({} when the value is empty / 0). With the ratio locked the other
 * side follows, keeping the image's current proportions.
 */
export const resizeElementBox = (
    el: Pick<DesignElement, 'type' | 'lockAspectRatio' | 'width' | 'height'>,
    side: 'width' | 'height',
    value: number,
): { width?: number; height?: number } => {
    // An emptied / zero field is ignored: with the ratio locked it would
    // otherwise collapse the image to 1x1 and lose its proportions.
    if (!(finite(value) > 0)) return {};
    const next = finite(value);
    const width = finite(el.width);
    const height = finite(el.height);
    if (!isAspectRatioLocked(el) || width <= 0 || height <= 0) return { [side]: next };
    const ratio = width / height;
    return side === 'width'
        ? { width: next, height: Math.max(1, Math.round((next / ratio) * 100) / 100) }
        : { height: next, width: Math.max(1, Math.round(next * ratio * 100) / 100) };
};

/**
 * Height that restores the image's original proportions at its current
 * width. For a cropped image that is the proportion of the cropped part.
 */
export const getOriginalRatioHeight = (
    el: Pick<DesignElement, 'width' | 'naturalWidth' | 'naturalHeight' | 'crop'>,
): number | null => {
    const crop = normalizeCrop(el.crop);
    const nw = finite(el.naturalWidth) * (crop ? crop.width : 1);
    const nh = finite(el.naturalHeight) * (crop ? crop.height : 1);
    const width = finite(el.width);
    if (nw <= 0 || nh <= 0 || width <= 0) return null;
    return Math.max(1, Math.round((width * nh) / nw * 100) / 100);
};
