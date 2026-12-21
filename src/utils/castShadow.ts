import type { AnimationKeyframe } from '../store/designStore';

/**
 * The animated cast shadow of the Shadow Drop / Shadow Pop presets: one
 * black drop shadow whose offset, softness and strength are keyframed.
 */
export interface CastShadow {
    x: number;
    y: number;
    blur: number;
    /** 0-1 */
    alpha: number;
}

export const NO_CAST: CastShadow = { x: 0, y: 0, blur: 0, alpha: 0 };

export const CAST_KEYS = ['castX', 'castY', 'castBlur', 'castAlpha'] as const;

/** Whether a frame sets any part of the cast shadow. */
export const setsCast = (f: AnimationKeyframe): boolean => CAST_KEYS.some((k) => f[k] !== undefined);

/** Whether any of `frames` animates a cast shadow. */
export const hasCast = (frames: AnimationKeyframe[]): boolean => frames.some(setsCast);

/** The shadow once `frame` is reached: channels it leaves unset keep `prev`. */
export const castAfter = (prev: CastShadow, frame: AnimationKeyframe): CastShadow => ({
    x: frame.castX ?? prev.x,
    y: frame.castY ?? prev.y,
    blur: frame.castBlur ?? prev.blur,
    alpha: frame.castAlpha ?? prev.alpha,
});

/** Shadows this faint draw nothing. */
export const castVisible = (c: CastShadow): boolean => c.alpha > 0.002;

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * CSS `drop-shadow()` for a cast shadow; '' when it is invisible, unless
 * `always` (keyframe steps need the same filter functions in every step, or
 * the browser jumps between them instead of tweening).
 */
export const castShadowCss = (c: CastShadow, always = false): string =>
    always || castVisible(c)
        ? `drop-shadow(${round(c.x)}px ${round(c.y)}px ${round(Math.max(0, c.blur))}px rgba(0, 0, 0, ${round(Math.min(1, Math.max(0, c.alpha)))}))`
        : '';
