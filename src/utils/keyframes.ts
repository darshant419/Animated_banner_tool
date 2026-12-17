import gsap from 'gsap';
import type { AnimationKeyframe, DesignElement } from '../store/designStore';
import { ANIMISTA_ANIMATIONS, animationLabel, isAnimistaLoop } from './animations';

/**
 * Parses a CSS transform-origin string (e.g. "50% 50%", "center", "top left",
 * "100% 0%", "right bottom") into pixel offsets (offsetX, offsetY) relative to
 * the element's width/height. Konva uses `offsetX`/`offsetY` as the pivot point
 * for rotation/scale, so this lets us rotate around any chosen center point.
 *
 * Supported keywords: center, top, bottom, left, right and their combos
 * (top-left, top-right, bottom-left, bottom-right). Percentages and plain
 * numbers are also supported. Defaults to 50% 50% (center).
 */
export const parseTransformOrigin = (
    origin: string | undefined,
    width: number,
    height: number,
): { offsetX: number; offsetY: number } => {
    const o = (origin || '50% 50%').trim();
    const parts = o.split(/\s+/);
    const hPart = parts[0] || '50%';
    const vPart = parts[1] || parts[0] || '50%';

    const resolve = (part: string, dim: number): number => {
        const p = part.trim().toLowerCase();
        if (p === 'center' || p === '50%') return dim * 0.5;
        if (p === 'left' || p === 'top' || p === '0%') return 0;
        if (p === 'right' || p === 'bottom' || p === '100%') return dim;
        const m = /^([\d.]+)%$/.exec(p);
        if (m) return (parseFloat(m[1]) / 100) * dim;
        const n = parseFloat(p);
        if (!Number.isNaN(n)) return n;
        return dim * 0.5;
    };

    return {
        offsetX: resolve(hPart, width),
        offsetY: resolve(vPart, height),
    };
};

/** Convenience: resolve offsetX/offsetY directly from a DesignElement. */
export const getElementTransformOffset = (el: DesignElement): { offsetX: number; offsetY: number } => {
    // The rich HTML ISI overlay uses x/y as its top-left, not as a Konva pivot.
    if (el.type === 'isiScroll') return { offsetX: 0, offsetY: 0 };
    const w = Number(el.width) || 300;
    const h = Number(el.height) || (el.type === 'text' ? 60 : 200);
    return parseTransformOrigin(el.transformOrigin, w, h);
};

export const EASINGS: Array<{ id: string; label: string; desc?: string }> = [
    { id: 'power1.inOut', label: 'Ease (default)', desc: 'Balanced acceleration & deceleration' },
    { id: 'linear', label: 'Linear', desc: 'Constant uniform velocity' },
    { id: 'power1.in', label: 'Ease In', desc: 'Slow start accelerating out' },
    { id: 'power1.out', label: 'Ease Out', desc: 'Standard deceleration' },
    { id: 'power2.inOut', label: 'Ease In/Out', desc: 'Pronounced ease curve' },
    { id: 'power2.out', label: 'Smooth Out', desc: 'Smooth deceleration' },
    { id: 'power3.inOut', label: 'Strong In/Out', desc: 'Fast middle with strong ease' },
    { id: 'power3.out', label: 'Strong Out', desc: 'Fast start with long tail' },
    { id: 'sine.inOut', label: 'Sine', desc: 'Ultra-gentle sinusoidal motion' },
    { id: 'back.out', label: 'Back Out', desc: 'Playful overshoot pop' },
    { id: 'back.inOut', label: 'Back In/Out', desc: 'Windup start with overshoot landing' },
    { id: 'elastic.out', label: 'Elastic', desc: 'Springy rubber band wobble' },
    { id: 'bounce.out', label: 'Bounce', desc: 'Bounces on landing' },
    { id: 'expo.out', label: 'Expo Out', desc: 'Extreme sudden deceleration' },
];

export const easingLabel = (id: string) =>
    EASINGS.find((e) => e.id === id)?.label || id;

export interface ElementBaseState {
    x: number;
    y: number;
    opacity: number;
    rotation: number;
    scaleX: number;
    scaleY: number;
    blur: number;
    transformOrigin: string;
}

export const getElementBaseState = (el: DesignElement): ElementBaseState => ({
    x: el.x,
    y: el.y,
    opacity: el.opacity !== undefined ? el.opacity : 100,
    rotation: el.rotation || 0,
    scaleX: el.scaleX || 1,
    scaleY: el.scaleY || 1,
    // Keyframe blur is an animated blur on top of the element's own look. It
    // used to start from shadowBlur, which blurred every shadowed element in
    // the export whenever it had an entrance animation.
    blur: 0,
    transformOrigin: el.transformOrigin || '50% 50%',
});

const uid = () => `kf-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

const kf = (time: number, partial: Omit<AnimationKeyframe, 'id' | 'time' | 'easing'> & { easing?: string }): AnimationKeyframe => ({
    id: uid(),
    time,
    easing: 'power1.inOut',
    ...partial,
});

/**
 * Converts a preset animation into keyframes.
 * Build-in animations start from a hidden/offset state and arrive at the resting state.
 * The optional overrides let callers reuse a preset (e.g. entrance/exit) with custom
 * timing without mutating the element.
 */
export const presetToKeyframes = (
    el: DesignElement,
    animationOverride?: string,
    delayOverride?: number,
    durationOverride?: number,
    easingOverride?: string,
): AnimationKeyframe[] => {
    const animation = animationOverride || el.animation || 'none';
    if (animation === 'none') return [];

    const base = getElementBaseState(el);
    const duration = durationOverride ?? el.animationDuration ?? 1;
    const delay = delayOverride ?? el.animationDelay ?? 0;

    const animista = ANIMISTA_ANIMATIONS[animation];
    if (animista) {
        return animista.frames(base, duration, delay, el, easingOverride);
    }

    const end = delay + duration;
    const px = 150;
    const ease = easingOverride || 'power2.out';

    const toKeyframes = (from: Partial<AnimationKeyframe>, loop?: boolean): AnimationKeyframe[] => {
        const frames: AnimationKeyframe[] = [
            kf(delay > 0 ? delay : 0, { ...base, ...from, opacity: from.opacity ?? 0, easing: ease }),
            kf(end, { ...base, opacity: base.opacity, easing: ease }),
        ];
        if (loop && frames.length >= 2) {
            const last = frames[frames.length - 1];
            frames.push(kf(end + duration / 2, { ...base, ...from, opacity: from.opacity ?? 0, easing: ease }));
            frames.push({ ...last, id: uid(), time: end + duration, easing: ease });
        }
        return frames;
    };

    switch (animation) {
        case 'slideInTop': return toKeyframes({ x: base.x, y: base.y - px });
        case 'slideInBottom': return toKeyframes({ x: base.x, y: base.y + px });
        case 'slideInLeft': return toKeyframes({ x: base.x - px, y: base.y });
        case 'slideInRight': return toKeyframes({ x: base.x + px, y: base.y });
        case 'slideInTopLeft': return toKeyframes({ x: base.x - px, y: base.y - px });
        case 'slideInTopRight': return toKeyframes({ x: base.x + px, y: base.y - px });
        case 'slideInBottomLeft': return toKeyframes({ x: base.x - px, y: base.y + px });
        case 'slideInBottomRight': return toKeyframes({ x: base.x + px, y: base.y + px });
        case 'fadeIn': return toKeyframes({ opacity: 0 });
        case 'fadeOut':
            return [
                kf(delay, { ...base, opacity: base.opacity, easing: ease }),
                kf(end, { ...base, opacity: 0, easing: ease }),
            ];
        case 'fadeInOut':
            return toKeyframes({ opacity: 0 }, true);
        case 'zoomIn': return toKeyframes({ scaleX: 0.1, scaleY: 0.1 });
        case 'zoomOut': return toKeyframes({ scaleX: 1.6, scaleY: 1.6 });
        case 'pulse':
            return [
                kf(0, { ...base, easing: ease }),
                kf(duration / 2, { ...base, scaleX: 1.12, scaleY: 1.12, easing: ease }),
                kf(duration, { ...base, easing: ease }),
            ];
        case 'spin':
        case 'rotate360':
            return [
                kf(0, { ...base, rotation: base.rotation - 360, opacity: 0, easing: ease }),
                kf(end, { ...base, easing: ease }),
            ];
        case 'flip':
            return [
                kf(0, { ...base, scaleX: 0.1, opacity: 0, easing: ease }),
                kf(end, { ...base, easing: ease }),
            ];
        case 'shake':
            return [
                kf(0, { ...base, x: base.x - 10 }),
                kf(0.1, { ...base, x: base.x + 10 }),
                kf(0.2, { ...base, x: base.x - 8 }),
                kf(0.3, { ...base, x: base.x + 6 }),
                kf(0.4, { ...base }),
            ];
        case 'skew':
            return [
                kf(0, { ...base, scaleX: 0.9, scaleY: 0.9, opacity: 0, easing: ease }),
                kf(end, { ...base, easing: ease }),
            ];
        case 'float':
            return [
                kf(0, { ...base, easing: 'sine.inOut' }),
                kf(duration / 2, { ...base, y: base.y - 15, easing: 'sine.inOut' }),
                kf(duration, { ...base, easing: 'sine.inOut' }),
            ];
        case 'bounce':
            return [
                kf(0, { ...base, easing: 'bounce.out' }),
                kf(duration / 2, { ...base, y: base.y - 20, easing: 'bounce.out' }),
                kf(duration, { ...base, easing: 'bounce.out' }),
            ];
        case 'swing':
            return [
                kf(0, { ...base, easing: 'sine.inOut' }),
                kf(duration / 2, { ...base, rotation: base.rotation + 12, easing: 'sine.inOut' }),
                kf(duration, { ...base, easing: 'sine.inOut' }),
            ];
        case 'continuousSlideX':
            return [
                kf(0, { ...base }),
                kf(duration, { ...base, x: base.x + 100 }),
            ];
        case 'continuousSlideY':
            return [
                kf(0, { ...base }),
                kf(duration, { ...base, y: base.y + 100 }),
            ];
        // ---- Aliases for the Properties Panel dropdown ids ----
        case 'fadeInTop':
            return toKeyframes({ x: base.x, y: base.y - px });
        case 'fadeInBottom':
            return toKeyframes({ x: base.x, y: base.y + px });
        case 'scaleInCenter':
            return toKeyframes({ scaleX: 0.1, scaleY: 0.1 });
        case 'scaleInTop':
            return toKeyframes({ scaleX: 0.1, scaleY: 0.1, y: base.y - px });
        case 'scaleInBottom':
            return toKeyframes({ scaleX: 0.1, scaleY: 0.1, y: base.y + px });
        case 'rotateIn':
            return toKeyframes({ rotation: base.rotation - 180, scaleX: 0.6, scaleY: 0.6 });
        case 'flipInHorTop':
            return toKeyframes({ scaleY: 0.1, y: base.y - 40 });
        case 'flipInHorBottom':
            return toKeyframes({ scaleY: 0.1, y: base.y + 40 });
        case 'blurIn':
            return toKeyframes({ blur: 20 });
        // ---- Exit aliases (reverse direction: rest state -> hidden state) ----
        case 'slideOutTop':
            return [
                kf(delay, { ...base, easing: ease }),
                kf(end, { ...base, y: base.y - px, opacity: 0, easing: ease }),
            ];
        case 'slideOutBottom':
            return [
                kf(delay, { ...base, easing: ease }),
                kf(end, { ...base, y: base.y + px, opacity: 0, easing: ease }),
            ];
        case 'slideOutLeft':
            return [
                kf(delay, { ...base, easing: ease }),
                kf(end, { ...base, x: base.x - px, opacity: 0, easing: ease }),
            ];
        case 'slideOutRight':
            return [
                kf(delay, { ...base, easing: ease }),
                kf(end, { ...base, x: base.x + px, opacity: 0, easing: ease }),
            ];
        case 'rotateOut':
            return [
                kf(delay, { ...base, easing: ease }),
                kf(end, { ...base, rotation: base.rotation + 360, opacity: 0, easing: ease }),
            ];
        default:
            return [];
    }
};

/**
 * Normalises a loop-count setting: a positive whole number of plays, or 0 for
 * "loop forever" (unset, 0, negative or invalid).
 */
export const getLoopPlays = (count?: number): number =>
    typeof count === 'number' && Number.isFinite(count) && count > 0 ? Math.max(1, Math.round(count)) : 0;

/**
 * Degrees a loop pattern turns per play when it is a spin, i.e. its last frame
 * ends a whole number of turns away from its first; otherwise 0.
 */
export const loopTurnPerPlay = (pattern: AnimationKeyframe[]): number => {
    const turning = pattern.filter((f) => typeof f.rotation === 'number').sort((a, b) => a.time - b.time);
    if (turning.length < 2) return 0;
    const drift = (turning[turning.length - 1].rotation as number) - (turning[0].rotation as number);
    const turns = drift / 360;
    return Math.abs(turns) >= 1 && Math.abs(turns - Math.round(turns)) < 1e-6 ? drift : 0;
};

const POSE_KEYS = ['x', 'y', 'opacity', 'rotation', 'scaleX', 'scaleY', 'blur', 'letterSpacing'] as const;
const samePose = (a: AnimationKeyframe, b: AnimationKeyframe) =>
    Math.abs(a.time - b.time) < 1e-9 && POSE_KEYS.every((k) => a[k] === b[k]);

/**
 * Repeats a loop pattern every `period` seconds while `from + offset < bound`,
 * for `plays` plays (0 = until the bound). A spin pattern carries its angle on
 * from play to play (0→360, 360→720…) instead of starting each play from the
 * same angle again: going from 360 back to 0 made every other stretch of the
 * loop rewind the other way. A frame that repeats the previous one exactly
 * (a play ending where the next begins) is dropped.
 */
const unrollLoop = (
    pattern: AnimationKeyframe[],
    period: number,
    from: number,
    bound: number,
    plays: number,
): AnimationKeyframe[] => {
    const turn = loopTurnPerPlay(pattern);
    const frames: AnimationKeyframe[] = [];
    let offset = 0;
    let played = 0;
    while (from + offset < bound && (plays === 0 || played < plays)) {
        const extra = turn * played;
        pattern.forEach((f) => {
            const next: AnimationKeyframe = {
                ...f,
                id: uid(),
                time: f.time + offset,
                ...(extra && typeof f.rotation === 'number' ? { rotation: f.rotation + extra } : {}),
            };
            const prev = frames[frames.length - 1];
            if (!prev || !samePose(prev, next)) frames.push(next);
        });
        offset += period;
        played++;
    }
    return frames;
};

/** Expands the element's additional timed animation blocks into absolute times. */
const buildTimedBlocks = (el: DesignElement, totalDuration?: number): AnimationKeyframe[] =>
    (el.animations || [])
        .filter((b) => b.preset && b.preset !== 'none')
        .map((b) => {
            const pattern = presetToKeyframes(el, b.preset, 0, b.duration, b.ease).map((f) => ({
                ...f,
                id: uid(),
                time: f.time + b.start + (b.delay || 0),
            }));
            let frames = pattern;
            if (b.loop && b.duration > 0) {
                const windowStart = b.start + (b.delay || 0);
                const bound = totalDuration && totalDuration > windowStart ? totalDuration : windowStart + b.duration;
                frames = unrollLoop(pattern, b.duration, windowStart, bound, getLoopPlays(b.loopCount));
            }
            // Sampled presets (Ken Burns) shaped their curve with b.ease already;
            // a spin always turns at a constant speed.
            const def = ANIMISTA_ANIMATIONS[b.preset];
            const easeOverride = def?.sampled || def?.linear ? undefined : b.ease;
            if (easeOverride) frames = frames.map((f) => ({ ...f, easing: easeOverride }));
            return frames;
        })
        .flat();

/** Unrolls a loop main animation (from `animation` + `animationLoop`) across totalDuration.
  *  The first cycle starts after the entrance animation ends (or at 0 if no entrance).
  *  Delay is applied once at the start, then cycles repeat.
  */
const buildLoopMainKeyframes = (el: DesignElement, totalDuration?: number): AnimationKeyframe[] => {
    if (!el.animationLoop) return [];
    if (el.anim && el.anim.keyframes.length > 0) return [];
    const animation = el.animation || 'none';
    if (animation === 'none') return [];
    const delay = el.animationDelay ?? 0;
    const duration = el.animationDuration ?? 1;
    const def = ANIMISTA_ANIMATIONS[animation];
    const pattern = presetToKeyframes(el, animation, delay, duration, el.enterEasing || def?.defaultEasing || 'power1.inOut');
    if (pattern.length === 0) return [];
    // The loop's absolute start position is computed by getElementKeyframes
    // (loopMainFrames are shifted by mainEnd there). We generate the pattern
    // starting at 0 so it is positioned correctly regardless of whether an
    // entrance or distinct main animation precedes it.
    const bound = totalDuration && totalDuration > 0 ? totalDuration : duration * 20;
    const frames = unrollLoop(pattern, duration, 0, bound, getLoopPlays(el.animationLoopCount));
    // A sampled preset already shaped its curve with this easing; stamping it
    // on every short step would restart the ease at each one. A spin always
    // turns at a constant speed (the shared entrance easing would make every
    // turn speed up and slow down).
    const easeOverride = def?.sampled || def?.linear ? undefined : el.enterEasing;
    if (easeOverride) {
        frames.forEach((f) => {
            f.easing = easeOverride;
        });
    }
    return frames;
};

/**
 * The entrance preset of an element, read the way the Properties panel shows
 * it: an explicit `enterAnimation`, or a lone non-loop preset on the legacy
 * `animation` field.
 */
export const getEntrancePreset = (el: DesignElement): string | undefined => {
    if (el.enterAnimation && el.enterAnimation !== 'none') return el.enterAnimation;
    const main = el.animation;
    if (!main || main === 'none' || el.animationLoop === true || isAnimistaLoop(main)) return undefined;
    return main;
};

/**
 * The entrance that plays ahead of hand-set keyframes: only an explicit
 * `enterAnimation`, since keyframes override a preset on the legacy field.
 */
const keyframeEntrance = (el: DesignElement): string | undefined =>
    el.enterAnimation && el.enterAnimation !== 'none' ? el.enterAnimation : undefined;

const entranceFrames = (el: DesignElement, preset: string): AnimationKeyframe[] =>
    presetToKeyframes(el, preset, el.enterDelay ?? el.animationDelay ?? 0, undefined, el.enterEasing);

/**
 * Seconds added to hand-set keyframe times when they play: keyframes chain
 * after the entrance preset, so their own times start where the entrance ends.
 * For an element without keyframes yet this is where its first one will land
 * (adding it turns a legacy entrance preset into an explicit `enterAnimation`).
 */
export const getKeyframeOffset = (el: DesignElement): number => {
    const hasKeyframes = !!el.anim && el.anim.keyframes.length > 0;
    const preset = hasKeyframes ? keyframeEntrance(el) : getEntrancePreset(el);
    if (!preset) return 0;
    const enter = entranceFrames(el, preset);
    return enter.length > 0 ? Math.max(...enter.map((f) => f.time)) : 0;
};

/** The element as it stands once `frames` have played (unset channels keep their previous value). */
const elementAfterFrames = (el: DesignElement, frames: AnimationKeyframe[]): DesignElement => {
    const state = [...frames]
        .sort((a, b) => a.time - b.time)
        .reduce<ElementBaseState>((s, f) => ({ ...s, ...lastDefined(f, s) }) as ElementBaseState, getElementBaseState(el));
    return {
        ...el,
        x: state.x,
        y: state.y,
        opacity: state.opacity,
        rotation: state.rotation,
        scaleX: state.scaleX,
        scaleY: state.scaleY,
        shadowBlur: state.blur,
    };
};

/**
 * The element at rest, i.e. where its entrance lands. With hand-set keyframes
 * that is the opening keyframe, so the entrance hands over without a jump.
 */
export const getRestingElement = (el: DesignElement): DesignElement => {
    const first = el.anim?.keyframes.reduce<AnimationKeyframe | undefined>(
        (earliest, f) => (!earliest || f.time < earliest.time ? f : earliest),
        undefined,
    );
    return first && first.time <= 0.04 ? elementAfterFrames(el, [first]) : el;
};

export interface DesignPose {
    state: ElementBaseState;
    /**
     * The hand-set keyframe the pose comes from, when it is not the one at 0s:
     * canvas edits made while the pose is shown go to that keyframe.
     */
    keyframeId?: string;
}

/**
 * How a layer is shown while designing (paused at 0s): every layer at once, at
 * rest, so text and pictures with transitions can be seen and edited even when
 * their animation starts them hidden.
 *
 * - Presets (entrance, exit, timed blocks): the element's own resting state.
 * - Hand-set keyframes after an entrance: where the entrance lands.
 * - Hand-set keyframes alone: the first keyframe at which the layer is fully
 *   shown, i.e. at its highest opacity and, when the canvas size is given, on
 *   the canvas. A fade / zoom in made of keyframes, or a slide in from off the
 *   banner, is therefore shown where it arrives.
 *
 * A layer whose own opacity is 0 (or that never becomes visible) stays hidden.
 */
export const getDesignPose = (el: DesignElement, canvas?: { width: number; height: number }): DesignPose => {
    const frames = el.anim?.keyframes?.length ? [...el.anim.keyframes].sort((a, b) => a.time - b.time) : [];
    if (frames.length === 0 || getKeyframeOffset(el) > 0) return { state: getElementBaseState(getRestingElement(el)) };
    const states = frames.map((_, i) => getElementBaseState(elementAfterFrames(el, frames.slice(0, i + 1))));
    const opacityOf = (s: ElementBaseState) => s.opacity ?? 100;
    const peak = Math.max(...states.map(opacityOf));
    const onCanvas = (s: ElementBaseState) => {
        if (!canvas) return true;
        const w = (Number(el.width) || 0) * Math.abs(s.scaleX || 1);
        const h = (Number(el.height) || 0) * Math.abs(s.scaleY || 1);
        const { offsetX, offsetY } = getElementTransformOffset(el);
        const left = s.x - offsetX * Math.abs(s.scaleX || 1);
        const top = s.y - offsetY * Math.abs(s.scaleY || 1);
        return left < canvas.width && top < canvas.height && left + w > 0 && top + h > 0;
    };
    let i = states.findIndex((s) => opacityOf(s) === peak && opacityOf(s) > 0 && onCanvas(s));
    if (i < 0) i = states.findIndex((s) => opacityOf(s) === peak && opacityOf(s) > 0);
    if (i < 0) return { state: states[0] };
    return frames[i].time <= 0.04 ? { state: states[i] } : { state: states[i], keyframeId: frames[i].id };
};

/**
 * Returns the effective keyframes for an element:
 * entrance animation (optional) + explicit/preset main animation +
 * additional timed animation blocks + exit animation (optional) +
 * the automatic end-fade of `endBehavior: 'hide'` (optional).
 * Frames are sorted by time so preview, timeline and export stay in sync.
 * `totalDuration` bounds how far a `loop`ed timed block repeats and fixes
 * where the automatic end-fade lands.
 */
export const getElementKeyframes = (el: DesignElement, totalDuration?: number): AnimationKeyframe[] => {
    const blocks = buildTimedBlocks(el, totalDuration);
    const loopMain = buildLoopMainKeyframes(el, totalDuration);
    let frames: AnimationKeyframe[];
    let mainEnd: number;
    // The exit preset departs from wherever the element's own animation left it.
    let exitFrom = el;

    // Manual keyframes play between the entrance and the exit preset: the
    // entrance lands on the opening keyframe and the exit departs from the
    // closing one, so a layer can enter, be moved / scaled by hand and leave.
    // They are also still subject to `endBehavior`.
    if (el.anim && el.anim.keyframes.length > 0) {
        const preset = keyframeEntrance(el);
        const enter = preset ? entranceFrames(getRestingElement(el), preset) : [];
        if (enter.length > 0) {
            const enterEnd = Math.max(...enter.map((f) => f.time));
            const shifted = el.anim.keyframes.map((f) => ({ ...f, id: uid(), time: f.time + enterEnd }));
            frames = [...enter, ...shifted];
        } else {
            frames = [...el.anim.keyframes];
        }
        mainEnd = frames.length > 0 ? Math.max(...frames.map((f) => f.time)) : 0;
        exitFrom = elementAfterFrames(el, el.anim.keyframes);
    } else {
        // A loop preset on `animation` is not an entrance: it plays from the
        // loop below, and counting it here too would add one extra play.
        const enterPreset = getEntrancePreset(el) || 'none';
        const enter = enterPreset !== 'none'
            ? presetToKeyframes(el, enterPreset, el.enterDelay ?? el.animationDelay ?? 0, undefined, el.enterEasing)
            : [];
        const enterEnd = enter.length > 0 ? Math.max(...enter.map((f) => f.time)) : 0;

        // Only chain main if it's explicitly distinct from enterAnimation
        const hasDistinctMain = el.enterAnimation && el.animation && el.animation !== 'none' && el.animation !== el.enterAnimation;
        const main = hasDistinctMain ? presetToKeyframes(el, el.animation) : [];
        const mainFrames = enterEnd > 0
            ? main.map((f) => ({ ...f, id: uid(), time: f.time + enterEnd }))
            : main;
        mainEnd = mainFrames.length > 0 ? Math.max(...mainFrames.map((f) => f.time)) : enterEnd;

        // Add loop main keyframes after the main animation (if loop is enabled)
        const loopMainFrames = loopMain.length > 0
            ? loopMain.map((f) => ({ ...f, id: uid(), time: f.time + mainEnd }))
            : [];

        frames = [...enter, ...mainFrames, ...loopMainFrames, ...blocks];
    }

    // Exit preset — scheduled right after the main animation ends (mainEnd).
    // For elements with a loop, the exit plays once the loop finishes; for
    // infinite loops the exit naturally never triggers because the element
    // never stops looping.
    const exit = el.exitAnimation && el.exitAnimation !== 'none'
        ? presetToKeyframes(exitFrom, el.exitAnimation, 0, undefined, el.exitEasing).map((f) => ({
            ...f,
            id: uid(),
            time: f.time + mainEnd + (el.exitDelay || 0),
        }))
        : [];

    let out = exit.length > 0 ? [...frames, ...exit] : frames;

    // `stay` (the default) needs no extra frames: the last keyframe already
    // leaves the element at its resting state, so it remains visible for the
    // rest of the banner. `hide` appends a short fade-out that ends on the
    // final frame of the banner, so the element disappears even though no exit
    // preset was chosen. The fade applies whenever a banner duration is known,
    // even when the banner is shorter than the entrance animation (in which
    // case the entrance is clamped and the terminal frame is hidden).
    if (el.endBehavior === 'hide' && exit.length === 0 && totalDuration) {
        out = appendEndHide(el, out, totalDuration);
    }

    out = applyShowAt(el, out);
    out = applyHideAt(el, out);
    return out.sort((a, b) => a.time - b.time);
};

/** When the layer cuts off screen (its `hideAt`), or null when it stays to the end. */
export const getHideAt = (el: DesignElement): number | null =>
    typeof el.hideAt === 'number' && el.hideAt > 0 && el.hideAt > getShowAt(el) ? el.hideAt : null;

/**
 * `hideAt`: the layer is on screen until then and cuts out at that moment.
 * The tween still running at the cut is resampled up to it, so the part that
 * is seen keeps its exact curve (an extra frame there would re-time it: every
 * channel tweens from the previous frame). Frames after the cut play hidden.
 */
const applyHideAt = (el: DesignElement, frames: AnimationKeyframe[]): AnimationKeyframe[] => {
    const at = getHideAt(el);
    if (at === null) return frames;
    const sorted = [...frames].sort((a, b) => a.time - b.time);
    const base = getElementBaseState(el);
    const pose = (t: number) => {
        const p = samplePoseAt(sorted, t, base);
        return { x: p.x, y: p.y, rotation: p.rotation, scaleX: p.scaleX, scaleY: p.scaleY, blur: p.blur, opacity: p.opacity };
    };
    const before = sorted.filter((f) => f.time < at);
    const after = sorted.filter((f) => f.time >= at);
    const out: AnimationKeyframe[] = [...before];
    const lastBefore = before.length ? before[before.length - 1].time : null;
    const cutFrom = Math.max(0, at - SHOW_AT_CUT);
    const next = after[0];
    if (next && lastBefore !== null && cutFrom - lastBefore > 1e-6) {
        // Linear pieces along the running tween, up to the cut.
        const span = cutFrom - lastBefore;
        const linear = !next.easing || next.easing === 'none' || next.easing === 'linear';
        const steps = linear ? 1 : Math.min(24, Math.max(2, Math.ceil(span / 0.05)));
        for (let k = 1; k <= steps; k++) {
            const t = lastBefore + (span * k) / steps;
            out.push({ ...pose(t), id: uid(), time: t, easing: 'none' });
        }
    } else if (lastBefore === null || cutFrom - lastBefore > 1e-6) {
        // Nothing running into the cut: hold the pose on screen until it.
        out.push({ ...pose(cutFrom), id: uid(), time: cutFrom, easing: 'none' });
    }
    out.push({ ...pose(at), id: uid(), time: at, opacity: 0, easing: 'none' });
    after.forEach((f) => out.push({ ...f, opacity: 0 }));
    return out;
};

/** Layers whose start is their entrance (it already hides them until then). */
export const hasEntrance = (el: DesignElement): boolean =>
    !!(el.anim && el.anim.keyframes.length > 0 ? keyframeEntrance(el) : getEntrancePreset(el));

/** When a layer without an entrance first appears (its `showAt`), or 0. */
export const getShowAt = (el: DesignElement): number =>
    !hasEntrance(el) && typeof el.showAt === 'number' && el.showAt > 0 ? el.showAt : 0;

/**
 * `showAt`: the layer is hidden until then and cuts in at that moment, in
 * the pose its own animation has there. Expressed as frames, so the canvas
 * and the exported banner play it the same way.
 */
const SHOW_AT_CUT = 0.001;
const applyShowAt = (el: DesignElement, frames: AnimationKeyframe[]): AnimationKeyframe[] => {
    const at = getShowAt(el);
    if (at <= 0) return frames;
    const base = getElementBaseState(el);
    const pose = (t: number) => {
        const p = samplePoseAt(frames, t, base);
        return { x: p.x, y: p.y, rotation: p.rotation, scaleX: p.scaleX, scaleY: p.scaleY, blur: p.blur, opacity: p.opacity };
    };
    const hiddenBefore = frames.map((f) => (f.time < at ? { ...f, opacity: 0 } : f));
    const gate: AnimationKeyframe[] = [
        { ...pose(0), id: uid(), time: 0, opacity: 0, easing: 'none' },
        { ...pose(at - SHOW_AT_CUT), id: uid(), time: Math.max(0, at - SHOW_AT_CUT), opacity: 0, easing: 'none' },
        { ...pose(at), id: uid(), time: at, easing: 'none' },
    ];
    return [...hiddenBefore, ...gate];
};

export type PinTab = 'in' | 'loop' | 'out' | 'text';

/**
 * Where a layer's own motion ends before its loop and exit take over: the
 * loop and the exit are both timed as a delay after this point.
 */
const motionEndBeforeLoop = (el: DesignElement): number => {
    const core: DesignElement = {
        ...el,
        animationLoop: false,
        animation: el.animationLoop === true || (el.animation && isAnimistaLoop(el.animation)) ? undefined : el.animation,
        exitAnimation: undefined,
        endBehavior: undefined,
        animations: undefined,
        showAt: undefined,
        hideAt: undefined,
    };
    const frames = getElementKeyframes(core);
    return frames.length > 0 ? Math.max(...frames.map((f) => f.time)) : 0;
};

/**
 * The timing patch that makes an animation of `tab` start at `time` (the
 * pinned playhead) — entrance / text effect directly, loop and exit as the
 * delay after the layer's own motion. `start` is where it really starts: a
 * loop or exit can't begin before the entrance has finished.
 */
export const pinAnimationStart = (
    el: DesignElement,
    tab: PinTab,
    time: number,
): { patch: Partial<DesignElement>; start: number } => {
    const t = Math.max(0, Math.round(time * 100) / 100);
    if (tab === 'in') {
        const lone = !el.enterAnimation && !!el.animation && el.animationLoop !== true && !isAnimistaLoop(el.animation);
        return { patch: lone ? { enterDelay: t, animationDelay: t } : { enterDelay: t }, start: t };
    }
    if (tab === 'text') return { patch: { textAnimationDelay: t }, start: t };
    const end = Math.round(motionEndBeforeLoop(el) * 100) / 100;
    const delay = Math.max(0, Math.round((t - end) * 100) / 100);
    return { patch: tab === 'loop' ? { animationDelay: delay } : { exitDelay: delay }, start: end + delay };
};

/** Visual channels a keyframe can animate (what canvas edits and sampling care about). */
export const POSE_CHANNELS = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity', 'blur'] as const;
export type PoseChannel = (typeof POSE_CHANNELS)[number];

const easeAt = (easing: string | undefined, progress: number): number => {
    const ease = gsap.parseEase(easing || 'power1.inOut');
    return typeof ease === 'function' ? ease(progress) : progress;
};

/**
 * The element's pose at time `t` of `frames`, exactly as the canvas timeline
 * plays it (see buildElementTimeline): before the first frame the element holds
 * that frame; each later frame tweens the channels it sets, from the previous
 * frame's time to its own, with its own easing; channels a frame leaves unset
 * hold. Used so canvas edits record what is actually on screen.
 */
export const samplePoseAt = (frames: AnimationKeyframe[], t: number, base: ElementBaseState): ElementBaseState => {
    const sorted = [...frames].sort((a, b) => a.time - b.time);
    const state: ElementBaseState = { ...base };
    if (sorted.length === 0) return state;
    POSE_CHANNELS.forEach((ch) => {
        const v = sorted[0][ch];
        if (v !== undefined) state[ch] = v;
    });
    for (let i = 1; i < sorted.length; i++) {
        const from = sorted[i - 1].time;
        if (t <= from) break;
        const frame = sorted[i];
        const span = frame.time - from;
        const progress = span <= 0 ? 1 : Math.min(1, (t - from) / span);
        const k = progress >= 1 ? 1 : easeAt(frame.easing, progress);
        POSE_CHANNELS.forEach((ch) => {
            const target = frame[ch];
            if (target !== undefined) state[ch] = state[ch] + (target - state[ch]) * k;
        });
        if (progress < 1) break;
    }
    return state;
};

/** The pose the element shows at banner time `t` (entrance, keyframes, exit and all). */
export const getElementPoseAt = (el: DesignElement, t: number, totalDuration?: number): ElementBaseState =>
    samplePoseAt(getElementKeyframes(el, totalDuration), t, getElementBaseState(el));

/**
 * Turns the element's entrance preset into hand-set keyframes on the banner's
 * own clock (the entrance frames, then the existing keyframes shifted to play
 * after it), so a keyframe can be recorded in the middle of the entrance.
 * Returns the element unchanged when it has no entrance. `bakedIds` lists the
 * keyframes that came from the entrance.
 */
export const bakeEntrance = (el: DesignElement): { element: DesignElement; bakedIds: string[] } => {
    const hasKeyframes = !!el.anim && el.anim.keyframes.length > 0;
    const preset = hasKeyframes ? keyframeEntrance(el) : getEntrancePreset(el);
    if (!preset) return { element: el, bakedIds: [] };
    const enter = entranceFrames(hasKeyframes ? getRestingElement(el) : el, preset).map((f) => ({ ...f, id: uid() }));
    if (enter.length === 0) return { element: el, bakedIds: [] };
    const enterEnd = Math.max(...enter.map((f) => f.time));
    const shifted = (el.anim?.keyframes || []).map((f) => ({ ...f, time: Math.round((f.time + enterEnd) * 100) / 100 }));
    const keyframes = [...enter, ...shifted].sort((a, b) => a.time - b.time);
    return {
        element: {
            ...el,
            enterAnimation: 'none',
            // The entrance pickers mirror the entrance onto `animation`.
            animation: el.animation === preset ? 'none' : el.animation,
            enterDelay: undefined,
            animationDelay: undefined,
            anim: { ...(el.anim || { keyframes: [] }), keyframes },
        },
        bakedIds: enter.map((f) => f.id),
    };
};

/** Reads the visual channels of a keyframe, falling back to the element's base state. */
const lastDefined = (
    frame: AnimationKeyframe,
    base: ElementBaseState,
): Partial<AnimationKeyframe> => ({
    x: frame.x ?? base.x,
    y: frame.y ?? base.y,
    rotation: frame.rotation ?? base.rotation,
    scaleX: frame.scaleX ?? base.scaleX,
    scaleY: frame.scaleY ?? base.scaleY,
    opacity: frame.opacity ?? base.opacity,
    blur: frame.blur ?? base.blur,
});;

/** Length of the automatic end-fade used by `endBehavior: 'hide'`. */
export const endHideFadeDuration = (el: DesignElement): number =>
    el.animationDuration && el.animationDuration > 0 ? el.animationDuration : 1;

/**
 * Appends the automatic end-fade of `endBehavior: 'hide'`: the element holds
 * its last state until `totalDuration - fadeDuration`, then fades to opacity 0
 * exactly when the banner ends -- a short "disappears when the banner ends"
 * window instead of a fade stretched across the whole banner tail.
 */
const appendEndHide = (el: DesignElement, frames: AnimationKeyframe[], totalDuration: number): AnimationKeyframe[] => {
    const rest = getElementBaseState(el);
    // Clamp every keyframe to the banner end: an entrance animation that is
    // longer than `totalDuration` would otherwise emit percentages past 100%
    // (an element animating over 1s inside a 0.5s banner lands at 200%).
    const clamped = frames.map((f) =>
        f.time > totalDuration ? { ...f, time: totalDuration } : f
    );
    const last = clamped.length > 0 ? clamped[clamped.length - 1] : undefined;
    const lastTime = last ? last.time : 0;
    const from = last ? { ...rest, ...lastDefined(last, rest) } : rest;
    const ease = el.exitEasing || 'power1.in';
    const out = [...clamped];

    const fadeStart = Math.max(lastTime, totalDuration - endHideFadeDuration(el));
    if (fadeStart > lastTime && fadeStart < totalDuration) {
        out.push(kf(fadeStart, { ...from, easing: ease }));
    }

    // A frame already sitting exactly at the banner end (a looped timed block,
    // say) becomes the terminal frame instead of being duplicated: a second
    // frame at the same time would render after the master timeline stops and
    // the element would never reach opacity 0.
    const terminal = out.findIndex((f) => Math.abs(f.time - totalDuration) < 1e-6);
    if (terminal >= 0) {
        out[terminal] = { ...out[terminal], opacity: 0, easing: ease };
    } else {
        out.push(kf(totalDuration, { ...from, opacity: 0, easing: ease }));
    }

    return out.sort((a, b) => a.time - b.time);
};

/**
 * Timing of an element's continuous spin (see `DesignElement.spin`): the angle
 * is 0 until `start`, turns at a constant speed to `degrees` at `end`, then
 * (with a stop ease) glides on by `stopDegrees` until `stopEnd`. The glide is
 * a power1.out (quadratic) curve whose starting speed equals the spin speed, so the stop
 * has no jolt. Angles are signed: negative = anti-clockwise.
 */
export interface SpinPlan {
    start: number;
    end: number;
    stopEnd: number;
    degrees: number;
    stopDegrees: number;
}

/** Element types that can spin (the ISI tray and PI strip are HTML overlays). */
export const canSpin = (el: DesignElement): boolean => el.type !== 'isiScroll' && el.type !== 'piStrip';

export const getSpinPlan = (el: DesignElement, totalDuration?: number): SpinPlan | null => {
    const spin = el.spin;
    if (!spin || !canSpin(el)) return null;
    const turn = Number(spin.turnDuration);
    if (!Number.isFinite(turn) || turn <= 0) return null;
    const start = Math.max(0, Number(spin.start) || 0);
    const bannerEnd = totalDuration && totalDuration > 0 ? totalDuration : undefined;
    let end = spin.end !== undefined && Number.isFinite(spin.end) ? spin.end : (bannerEnd ?? start + turn * 20);
    if (bannerEnd !== undefined) end = Math.min(end, bannerEnd);
    if (end <= start) return null;
    const sign = spin.direction === 'ccw' ? -1 : 1;
    const speed = 360 / turn;
    let stopEase = Math.max(0, Number(spin.stopEase) || 0);
    if (bannerEnd !== undefined) stopEase = Math.min(stopEase, Math.max(0, bannerEnd - end));
    return {
        start,
        end,
        stopEnd: end + stopEase,
        degrees: sign * speed * (end - start),
        // power1.out starts at twice its average speed: half the distance at
        // full speed keeps the hand-over seamless.
        stopDegrees: stopEase > 0 ? sign * speed * stopEase / 2 : 0,
    };
};

/** The spin angle (degrees, signed) at time `t`; matches the GSAP / CSS curves. */
export const spinAngleAt = (plan: SpinPlan, t: number): number => {
    if (t <= plan.start) return 0;
    if (t < plan.end) return plan.degrees * (t - plan.start) / (plan.end - plan.start);
    if (t < plan.stopEnd) {
        const p = (t - plan.end) / (plan.stopEnd - plan.end);
        return plan.degrees + plan.stopDegrees * (1 - (1 - p) * (1 - p));
    }
    return plan.degrees + plan.stopDegrees;
};

/** A colored segment describing one animation block's timeframe on the timeline. */
export interface ElementAnimationSegment {
    id: string;
    start: number;
    end: number;
    label: string;
    color: string;
}

/**
 * Computes the timeframe segments (entrance, main, timed blocks, exit,
 * automatic end-fade) for an element. `totalDuration` enables the end-fade
 * segment of `endBehavior: 'hide'`.
 */
export const getElementAnimationSegments = (el: DesignElement, totalDuration?: number): ElementAnimationSegment[] => {
    const segments: ElementAnimationSegment[] = [];

    // Hand-set keyframes are drawn as diamonds, not as a block; they only
    // push the exit (and the automatic end-fade) past their last keyframe.
    const manual = el.anim && el.anim.keyframes.length > 0 ? el.anim.keyframes : undefined;
    const manualEnd = manual ? Math.max(...manual.map((f) => f.time)) : 0;

    const hasExplicitEnter = !!el.enterAnimation && el.enterAnimation !== 'none';
    const enterPreset = manual ? keyframeEntrance(el) || 'none' : el.enterAnimation || el.animation || 'none';
    const enter = enterPreset !== 'none'
        ? presetToKeyframes(el, enterPreset, el.enterDelay ?? el.animationDelay ?? 0)
        : [];
    const enterEnd = enter.length > 0 ? Math.max(...enter.map((f) => f.time)) : 0;

    const hasDistinctMain = !manual && el.enterAnimation && el.animation && el.animation !== 'none' && el.animation !== el.enterAnimation;
    const main = hasDistinctMain ? presetToKeyframes(el, el.animation) : [];
    const mainEnd = main.length > 0 ? Math.max(...main.map((f) => f.time)) : 0;

    if (enter.length > 0) {
        const s = Math.min(...enter.map((f) => f.time));
        // A lone preset on `animation` is the element's main animation;
        // only an explicit `enterAnimation` renders as an entrance segment.
        segments.push({
            id: hasExplicitEnter ? 'enter' : 'main',
            start: s,
            end: enterEnd,
            label: animationLabel(enterPreset),
            // TheBrief palette: teal for entrance, blue for main
            color: hasExplicitEnter ? '#1bbfa7' : '#4d9de0',
        });
    }
    if (main.length > 0) {
        // TheBrief palette: blue for main animation track
        segments.push({ id: hasExplicitEnter ? 'main' : 'loop', start: enterEnd, end: enterEnd + mainEnd, label: 'Main', color: '#4d9de0' });
    }

    // Add loop main segment if animationLoop is enabled
    if (el.animationLoop && el.animation && el.animation !== 'none') {
        const loopStart = enterEnd + mainEnd;
        // For infinite loop, stretch to totalDuration; for finite, calculate based on loopCount
        const loopDuration = el.animationDuration ?? 1;
        const plays = getLoopPlays(el.animationLoopCount);
        let loopEnd: number;
        if (plays === 0) {
            // Infinite: stretch to totalDuration or a generous default
            loopEnd = totalDuration && totalDuration > loopStart ? totalDuration : loopStart + loopDuration * 20;
        } else {
            // Finite: plays * loopDuration after the main end
            loopEnd = loopStart + loopDuration * plays;
        }
        segments.push({
            id: 'loop-main',
            start: loopStart,
            end: loopEnd,
            label: 'Loop',
            color: '#9b7df8',
        });
    }
    (el.animations || [])
        .filter((b) => b.preset && b.preset !== 'none')
        .forEach((b) => {
            segments.push({
                id: b.id,
                start: b.start + (b.delay || 0),
                end: b.start + (b.delay || 0) + b.duration,
                label: animationLabel(b.preset),
                // TheBrief palette: purple for loop/timed blocks
                color: '#9b7df8',
            });
        });
    if (el.exitAnimation && el.exitAnimation !== 'none') {
        const exit = presetToKeyframes(el, el.exitAnimation, 0);
        const exitDur = exit.length > 0 ? Math.max(...exit.map((f) => f.time)) : 1;
        const s = (main.length > 0 ? enterEnd + mainEnd : enterEnd + manualEnd) + (el.exitDelay || 0);
        // TheBrief palette: pink/rose for exit segments
        segments.push({ id: 'exit', start: s, end: s + exitDur, label: animationLabel(el.exitAnimation), color: '#e4567d' });
    }

    // `endBehavior: 'hide'` without an exit preset: the automatic end-fade gets
    // its own segment so the disappearance is visible on the timeline and
    // matches the frames the preview and the export actually play.
    if (
        totalDuration &&
        totalDuration > 0 &&
        el.endBehavior === 'hide' &&
        totalDuration > mainEnd &&
        !segments.some((s) => s.id === 'exit')
    ) {
        const lastEnd = Math.max(enterEnd + manualEnd, ...segments.map((s) => s.end));
        const start = Math.max(lastEnd, totalDuration - endHideFadeDuration(el));
        if (start < totalDuration) {
            segments.push({ id: 'hide', start, end: totalDuration, label: 'Disappear', color: '#e4567d' });
        }
    }

    // The spin layers on top of everything above, so it never moves them.
    const spin = getSpinPlan(el, totalDuration);
    if (spin) {
        segments.push({ id: 'spin', start: spin.start, end: spin.stopEnd, label: 'Spin', color: '#f59e0b' });
    }
    return segments;
};

/** End time of an element's animation (0 if none). */
export const elementEndTime = (el: DesignElement): number => {
    const frames = getElementKeyframes(el);
    if (frames.length === 0) return 0;
    return Math.max(...frames.map((f) => f.time));
};

/** Suggested total duration for a set of elements (max end time rounded up to 0.5). */
export const suggestedDuration = (elements: DesignElement[]): number => {
    const end = Math.max(1, ...elements.map(elementEndTime));
    return Math.max(3, Math.ceil(end * 2) / 2);
};

/** Returns the duration of an element's entrance + main animation (excluding exit). */
export const getElementAnimationDuration = (el: DesignElement): number => {
    const enter = el.enterAnimation
        ? presetToKeyframes(el, el.enterAnimation, el.enterDelay || 0)
        : [];
    const enterEnd = enter.length > 0 ? Math.max(...enter.map((f) => f.time)) : 0;

    const main = el.anim && el.anim.keyframes.length > 0 ? el.anim.keyframes : presetToKeyframes(el);
    const mainEnd = main.length > 0 ? Math.max(...main.map((f) => f.time)) : 0;

    return enterEnd + mainEnd;
};

export type StaggerOrder = 'bottomToTop' | 'topToBottom' | 'centerOut' | 'random';

/** Applies staggered delays to elements based on chosen ordering. */
export const applyStaggeredDelays = (
    elements: DesignElement[],
    gap: number = 0.2,
    useEnterDelay: boolean = true,
    order: StaggerOrder = 'bottomToTop',
): Partial<DesignElement>[] => {
    let sorted = [...elements];
    if (order === 'bottomToTop') {
        sorted.sort((a, b) => elements.indexOf(a) - elements.indexOf(b));
    } else if (order === 'topToBottom') {
        sorted.sort((a, b) => elements.indexOf(b) - elements.indexOf(a));
    } else if (order === 'centerOut') {
        const mid = Math.floor(elements.length / 2);
        sorted.sort((a, b) => {
            const da = Math.abs(elements.indexOf(a) - mid);
            const db = Math.abs(elements.indexOf(b) - mid);
            return da - db;
        });
    } else if (order === 'random') {
        sorted = [...elements].sort(() => Math.random() - 0.5);
    }

    let currentTime = 0;

    return sorted.map((el) => {
        const duration = getElementAnimationDuration(el) || 0.6;
        const delay = Math.round(currentTime * 100) / 100;
        currentTime += Math.min(duration, 0.8) + gap;

        if (useEnterDelay) {
            return { id: el.id, enterDelay: delay };
        }
        return { id: el.id, animationDelay: delay };
    });
};
