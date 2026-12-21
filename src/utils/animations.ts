import gsap from 'gsap';
import type { AnimationKeyframe, DesignElement } from '../store/designStore';
import type { ElementBaseState } from './keyframes';
import { parseTransformOrigin } from './transformOrigin';

/**
 * Modern Animation Studio Catalog inspired by TheBrief AI AdStudio & Animista.
 * Expressed as keyframe definitions for this app's keyframe timeline model.
 */

export type AnimationType = 'in' | 'loop' | 'out';

export interface AnimistaDef {
    id: string;
    label: string;
    category: string;
    type?: AnimationType;
    description?: string;
    supportedDirections?: string[];
    defaultEasing?: string;
    /** Auto-loop these presets when selected (attention / background styles). */
    loop?: boolean;
    /**
     * The preset samples its own motion curve into many short linear steps
     * (easing already baked in), so a custom easing must not be stamped onto
     * each step — it is handed to `frames` to shape the curve instead.
     */
    sampled?: boolean;
    /**
     * Always plays at a constant speed (a continuous spin): any easing would
     * slow it down and speed it up again on every turn.
     */
    linear?: boolean;
    /** Duration (s) to start from when the preset is picked. */
    defaultDuration?: number;
    /** Plays to start from when the preset is picked (1 = once, then hold). */
    defaultPlays?: number;
    /**
     * Kept only so banners that already use it still play; not offered in the
     * pickers (a duplicate of another preset, or one that cannot do what its
     * name says).
     */
    hidden?: boolean;
    frames:(base: ElementBaseState, duration: number, delay: number, el: DesignElement, customEasing?: string) => AnimationKeyframe[];
}

let seq = 0;
const uid = () => `kf-a${++seq}`;

const kf = (time: number, partial: Partial<AnimationKeyframe> & { easing?: string }): AnimationKeyframe => ({
    id: uid(),
    time,
    easing: 'power1.inOut',
    ...partial,
});

const PX = 140;

export const DIRS: Record<string, [number, number]> = {
    center: [0, 0],
    top: [0, -70],
    bottom: [0, 70],
    left: [-70, 0],
    right: [70, 0],
    tl: [-70, -70],
    tr: [70, -70],
    bl: [-70, 70],
    br: [70, 70],
};

type Partial_kf = Partial<AnimationKeyframe>;

/** Entrance: from a hidden/offset state -> resting base state. */
const enterFrom = (
    base: ElementBaseState,
    d: number,
    delay: number,
    from: Partial_kf,
    opts: { mid?: Partial_kf; midAt?: number; extraEnd?: Partial_kf; easing?: string } = {},
): AnimationKeyframe[] => {
    const start = delay > 0 ? delay : 0;
    const end = delay + d;
    const defaultEase = opts.easing || 'power2.out';
    const frames: AnimationKeyframe[] = [
        kf(start, { ...base, ...from, opacity: from.opacity ?? 0, easing: defaultEase }),
    ];
    if (opts.mid) {
        frames.push(
            kf(start + (opts.midAt ?? 0.6) * d, {
                ...base,
                ...opts.mid,
                opacity: opts.mid.opacity ?? base.opacity,
                easing: defaultEase,
            }),
        );
    }
    frames.push(kf(end, { ...base, ...opts.extraEnd, opacity: base.opacity, easing: defaultEase }));
    return frames;
};

/** Exit: from resting base state -> hidden/offset state. */
const exitTo = (
    base: ElementBaseState,
    d: number,
    delay: number,
    to: Partial_kf,
    opts: { mid?: Partial_kf; midAt?: number; easing?: string } = {},
): AnimationKeyframe[] => {
    const defaultEase = opts.easing || 'power2.in';
    const frames: AnimationKeyframe[] = [kf(delay, { ...base, opacity: base.opacity, easing: defaultEase })];
    if (opts.mid) {
        frames.push(
            kf(delay + (opts.midAt ?? 0.6) * d, {
                ...base,
                ...opts.mid,
                opacity: opts.mid.opacity ?? base.opacity,
                easing: defaultEase,
            }),
        );
    }
    frames.push(kf(delay + d, { ...base, ...to, opacity: to.opacity ?? 0, easing: defaultEase }));
    return frames;
};

/** Attention loop: states spread evenly across one cycle (repeat via Loop toggle). */
const cycle = (base: ElementBaseState, d: number, delay: number, states: Partial_kf[], ease = 'power1.inOut'): AnimationKeyframe[] => {
    const n = Math.max(1, states.length);
    return states.map((s, i) => kf(delay + (d * i) / n, { ...base, ...s, opacity: s.opacity ?? base.opacity, easing: ease }));
};

const l = (el: DesignElement) => el.letterSpacing || 0;

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export const ANIMISTA_ANIMATIONS: Record<string, AnimistaDef> = {};

interface RegisterOptions {
    type?: AnimationType;
    description?: string;
    supportedDirections?: string[];
    defaultEasing?: string;
    loop?: boolean;
    sampled?: boolean;
    linear?: boolean;
    defaultDuration?: number;
    defaultPlays?: number;
    hidden?: boolean;
}

const register = (
    id: string,
    label: string,
    category: string,
    frames: AnimistaDef['frames'],
    options: RegisterOptions | boolean = false,
) => {
    const opts: RegisterOptions = typeof options === 'boolean' ? { loop: options } : options;
    const type: AnimationType =
        opts.type ||
        (category.includes('Loop') || category.includes('Background') || opts.loop
            ? 'loop'
            : category.includes('Out') || category.includes('Shrink')
            ? 'out'
            : 'in');

    ANIMISTA_ANIMATIONS[id] = {
        id,
        label,
        category,
        type,
        description: opts.description,
        supportedDirections: opts.supportedDirections,
        defaultEasing: opts.linear
            ? 'none'
            : opts.defaultEasing || (type === 'in' ? 'power2.out' : type === 'out' ? 'power2.in' : 'power1.inOut'),
        loop: opts.loop ?? false,
        sampled: opts.sampled,
        linear: opts.linear,
        defaultDuration: opts.defaultDuration,
        defaultPlays: opts.defaultPlays,
        hidden: opts.hidden,
        frames: (b, d, delay, el, customEasing) => {
            const result = frames(b, d, delay, el, customEasing);
            if (customEasing && !opts.sampled && !opts.linear) {
                return result.map((f) => ({ ...f, easing: customEasing }));
            }
            return result;
        },
    };
};

// ===========================================================================
// 1. ENTRANCE (IN) ANIMATIONS
// ===========================================================================

// ---- FADE IN ----
// Where the layer fades in FROM: "Top Right" comes from the top right.
// "Up" / "Down" name the motion (from below / from above); Top / Bottom
// (the same moves, named like every other direction) are what the pickers
// and the direction pad offer.
const FADE_IN_FROM: Record<string, [number, number]> = {
    'fade-in': [0, 0],
    'fade-in-top': [0, -PX],
    'fade-in-bottom': [0, PX],
    'fade-in-up': [0, PX],
    'fade-in-down': [0, -PX],
    'fade-in-left': [-PX, 0],
    'fade-in-right': [PX, 0],
    'fade-in-top-right': [PX, -PX],
    'fade-in-top-left': [-PX, -PX],
    'fade-in-bottom-right': [PX, PX],
    'fade-in-bottom-left': [-PX, PX],
};
const FADE_ALIASES = new Set(['fade-in-up', 'fade-in-down', 'fade-out-up', 'fade-out-down']);
const titleCase = (id: string) => id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
/** Direction codes spelled out for labels ("tl" -> "Top Left"). */
const DIR_NAME: Record<string, string> = {
    center: 'Center', top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right',
    tl: 'Top Left', tr: 'Top Right', bl: 'Bottom Left', br: 'Bottom Right',
};
const dirName = (dir: string) => DIR_NAME[dir] ?? titleCase(dir);
Object.entries(FADE_IN_FROM).forEach(([id, [dx, dy]]) => {
    register(id, titleCase(id), 'Fade', (b, d, delay) => enterFrom(b, d, delay, { opacity: 0, x: b.x + dx, y: b.y + dy }), {
        type: 'in',
        description: 'Smooth opacity reveal with subtle directional translation',
        hidden: FADE_ALIASES.has(id),
    });
});

// ---- SLIDE IN (Smooth, Spring & Blurred) ----
const SLIDE_DIRS: Record<string, [number, number]> = {
    top: [0, -PX],
    bottom: [0, PX],
    left: [-PX, 0],
    right: [PX, 0],
    tl: [-PX, -PX],
    tr: [PX, -PX],
    bl: [-PX, PX],
    br: [PX, PX],
};
Object.entries(SLIDE_DIRS).forEach(([dir, [dx, dy]]) => {
    const label = `Slide In ${dirName(dir)}`;
    register(`slide-in-${dir}`, label, 'Slide', (b, d, delay) =>
        enterFrom(b, d, delay, { x: b.x + dx, y: b.y + dy, opacity: 0 }, { easing: 'power3.out' }), {
        type: 'in',
        description: `Direct slide entrance from the ${dir}`,
    });
    register(`slide-in-blurred-${dir}`, `Slide In Blurred ${dirName(dir)}`, 'Slide', (b, d, delay) =>
        enterFrom(b, d, delay, { x: b.x + dx, y: b.y + dy, opacity: 0, blur: 8 }, { mid: { scaleX: 0.95, scaleY: 0.95, blur: 2 } }), {
        type: 'in',
        description: `Cinematic motion blur slide from the ${dir}`,
    });
});
// Forward: from far away towards the viewer (small -> full size); backward:
// from in front of the screen back into place (large -> full size). Depth
// only, no sideways move (Animista slide-in-fwd / slide-in-bck).
register('slide-in-blurred-forward', 'Slide In Forward', 'Slide', (b, d, delay) =>
    enterFrom(b, d, delay, { opacity: 0, scaleX: b.scaleX * 0.3, scaleY: b.scaleY * 0.3, blur: 6 }, { extraEnd: { blur: 0 }, easing: 'power3.out' }), {
    type: 'in',
    description: 'Comes towards you from far away',
});
register('slide-in-blurred-backward', 'Slide In Backward', 'Slide', (b, d, delay) =>
    enterFrom(b, d, delay, { opacity: 0, scaleX: b.scaleX * 2, scaleY: b.scaleY * 2, blur: 6 }, { extraEnd: { blur: 0 }, easing: 'power3.out' }), {
    type: 'in',
    description: 'Comes back into place from in front of the screen',
});

// ---- SCALE IN & POP ----
Object.entries(DIRS).forEach(([dir, [dx, dy]]) => {
    const key = dir === 'center' ? 'scale-in-center' : `scale-in-${dir}`;
    const label = dir === 'center' ? 'Pop In (Center)' : `Scale In ${dirName(dir)}`;
    register(key, label, 'Scale & Zoom', (b, d, delay) =>
        enterFrom(b, d, delay, { scaleX: 0, scaleY: 0, opacity: 0, x: b.x + dx, y: b.y + dy }, {
            mid: { scaleX: 1.12, scaleY: 1.12 },
            midAt: 0.6,
            easing: 'back.out',
        }), {
        type: 'in',
        description: 'Scales up with dynamic overshoot pop',
    });
});
register('drop-in', 'Drop In (Gravity)', 'Scale & Zoom', (b, d, delay) =>
    enterFrom(b, d, delay, { scaleX: 2.2, scaleY: 2.2, opacity: 0 }, { mid: { scaleX: 0.9, scaleY: 0.9 }, easing: 'bounce.out' }), {
    type: 'in',
    description: 'Dramatic drop from foreground into place',
});

// ---- 3D FLIP IN ----
const FLIP_DIRS: Record<string, [number, number]> = {
    tl: [-60, -60], tr: [60, -60], bl: [-60, 60], br: [60, 60],
};
['top', 'bottom'].forEach((pos) => {
    const dy = pos === 'top' ? -40 : 40;
    register(`flip-in-hor-${pos}`, `3D Flip In Horizontal (${pos})`, 'Flip & 3D', (b, d, delay) =>
        enterFrom(b, d, delay, { scaleY: 0.05, opacity: 0, y: b.y + dy }, { mid: { scaleY: 1.1 } }), { type: 'in' });
});
// Forward flips in from further away (smaller), backward from closer (larger).
['fwd', 'bck'].forEach((dir) => {
    const depth = dir === 'fwd' ? 0.7 : 1.3;
    register(`flip-in-hor-${dir}`, `3D Flip Horizontal (${dir})`, 'Flip & 3D', (b, d, delay) =>
        enterFrom(b, d, delay, { scaleX: b.scaleX * depth, scaleY: b.scaleY * 0.05, opacity: 0 }, { mid: { scaleX: b.scaleX, scaleY: b.scaleY * 1.1 } }), { type: 'in' });
});
['top', 'bottom', 'right', 'left'].forEach((pos) => {
    const offsets: Record<string, [number, number]> = { top: [0, -40], bottom: [0, 40], right: [40, 0], left: [-40, 0] };
    const [dx, dy] = offsets[pos];
    register(`flip-in-ver-${pos}`, `3D Flip In Vertical (${pos})`, 'Flip & 3D', (b, d, delay) =>
        enterFrom(b, d, delay, { scaleX: 0.05, opacity: 0, x: b.x + dx, y: b.y + dy }, { mid: { scaleX: 1.1 } }), { type: 'in' });
});
['fwd', 'bck'].forEach((dir) => {
    const depth = dir === 'fwd' ? 0.7 : 1.3;
    register(`flip-in-ver-${dir}`, `3D Flip Vertical (${dir})`, 'Flip & 3D', (b, d, delay) =>
        enterFrom(b, d, delay, { scaleX: b.scaleX * 0.05, scaleY: b.scaleY * depth, opacity: 0 }, { mid: { scaleX: b.scaleX * 1.1, scaleY: b.scaleY } }), { type: 'in' });
});
Object.entries(FLIP_DIRS).forEach(([dir, [dx, dy]]) => {
    register(`flip-in-diag-1-${dir}`, `3D Flip Diagonal 1 (${dir})`, 'Flip & 3D', (b, d, delay) =>
        enterFrom(b, d, delay, { scaleX: 0.1, scaleY: 0.1, opacity: 0, x: b.x + dx, y: b.y + dy }, { mid: { scaleX: 1.1, scaleY: 1.1 } }), { type: 'in' });
    register(`flip-in-diag-2-${dir}`, `3D Flip Diagonal 2 (${dir})`, 'Flip & 3D', (b, d, delay) =>
        enterFrom(b, d, delay, { rotation: b.rotation + 90, scaleX: 0.1, scaleY: 0.1, opacity: 0, x: b.x + dx, y: b.y + dy }), { type: 'in' });
});

// ---- ROTATE & ROLL IN ----
Object.entries(DIRS).forEach(([dir, [dx, dy]]) => {
    const key = dir === 'center' ? 'rotate-in-center' : `rotate-in-${dir}`;
    register(key, `Rotate In ${dirName(dir)}`, 'Rotate & Roll', (b, d, delay) =>
        enterFrom(b, d, delay, { rotation: b.rotation - 180, scaleX: 0.2, scaleY: 0.2, opacity: 0, x: b.x + dx, y: b.y + dy }, { easing: 'power2.out' }), { type: 'in' });
});
register('roll-in-left', 'Roll In (Left)', 'Rotate & Roll', (b, d, delay) =>
    enterFrom(b, d, delay, { x: b.x - PX, rotation: b.rotation - 360, opacity: 0 }), { type: 'in' });
register('roll-in-right', 'Roll In (Right)', 'Rotate & Roll', (b, d, delay) =>
    enterFrom(b, d, delay, { x: b.x + PX, rotation: b.rotation + 360, opacity: 0 }), { type: 'in' });
register('roll-in-blurred-left', 'Roll In Blurred (Left)', 'Rotate & Roll', (b, d, delay) =>
    enterFrom(b, d, delay, { x: b.x - PX, rotation: b.rotation - 360, opacity: 0, blur: 10 }, { mid: { scaleX: b.scaleX * 0.9, scaleY: b.scaleY * 0.9, blur: 3 }, extraEnd: { blur: 0 } }), { type: 'in' });
register('roll-in-blurred-right', 'Roll In Blurred (Right)', 'Rotate & Roll', (b, d, delay) =>
    enterFrom(b, d, delay, { x: b.x + PX, rotation: b.rotation + 360, opacity: 0, blur: 10 }, { mid: { scaleX: b.scaleX * 0.9, scaleY: b.scaleY * 0.9, blur: 3 }, extraEnd: { blur: 0 } }), { type: 'in' });

// ---- SWIRL IN ----
const SWIRL_POS: Record<string, [number, number]> = {
    top: [0, -80], bottom: [0, 80], left: [-80, 0], right: [80, 0],
    tl: [-80, -80], tr: [80, -80], bl: [-80, 80], br: [80, 80],
};
register('swirl-in-fwd', 'Swirl In Forward', 'Rotate & Roll', (b, d, delay) =>
    enterFrom(b, d, delay, { rotation: b.rotation - 540, scaleX: 0, scaleY: 0, opacity: 0 }), { type: 'in' });
register('swirl-in-bck', 'Swirl In Backward', 'Rotate & Roll', (b, d, delay) =>
    enterFrom(b, d, delay, { rotation: b.rotation - 540, scaleX: 2.5, scaleY: 2.5, opacity: 0 }), { type: 'in' });
Object.entries(SWIRL_POS).forEach(([pos, [dx, dy]]) => {
    register(`swirl-in-${pos}-fwd`, `Swirl In ${dirName(pos)} (Fwd)`, 'Rotate & Roll', (b, d, delay) =>
        enterFrom(b, d, delay, { rotation: b.rotation - 540, scaleX: 0, scaleY: 0, opacity: 0, x: b.x + dx, y: b.y + dy }), { type: 'in' });
    register(`swirl-in-${pos}-bck`, `Swirl In ${dirName(pos)} (Bck)`, 'Rotate & Roll', (b, d, delay) =>
        enterFrom(b, d, delay, { rotation: b.rotation - 540, scaleX: 2, scaleY: 2, opacity: 0, x: b.x + dx, y: b.y + dy }), { type: 'in' });
});

// ---- BOUNCE & JELLO IN ----
register('bounce-in-top', 'Bounce In Top', 'Bounce & Elastic', (b, d, delay) =>
    enterFrom(b, d, delay, { y: b.y - 180, opacity: 0 }, { mid: { y: b.y + 25, opacity: b.opacity }, midAt: 0.6, easing: 'bounce.out' }), { type: 'in' });
register('bounce-in-bottom', 'Bounce In Bottom', 'Bounce & Elastic', (b, d, delay) =>
    enterFrom(b, d, delay, { y: b.y + 180, opacity: 0 }, { mid: { y: b.y - 25, opacity: b.opacity }, midAt: 0.6, easing: 'bounce.out' }), { type: 'in' });
register('bounce-in-left', 'Bounce In Left', 'Bounce & Elastic', (b, d, delay) =>
    enterFrom(b, d, delay, { x: b.x - 180, opacity: 0 }, { mid: { x: b.x + 25, opacity: b.opacity }, midAt: 0.6, easing: 'bounce.out' }), { type: 'in' });
register('bounce-in-right', 'Bounce In Right', 'Bounce & Elastic', (b, d, delay) =>
    enterFrom(b, d, delay, { x: b.x + 180, opacity: 0 }, { mid: { x: b.x - 25, opacity: b.opacity }, midAt: 0.6, easing: 'bounce.out' }), { type: 'in' });
register('bounce-in-fwd', 'Bounce In Forward', 'Bounce & Elastic', (b, d, delay) =>
    enterFrom(b, d, delay, { scaleX: 0, scaleY: 0, opacity: 0 }, { mid: { scaleX: 1.25, scaleY: 1.25 }, midAt: 0.6 }), { type: 'in' });
register('bounce-in-bck', 'Bounce In Backward', 'Bounce & Elastic', (b, d, delay) =>
    enterFrom(b, d, delay, { scaleX: 1.8, scaleY: 1.8, opacity: 0 }, { mid: { scaleX: 0.8, scaleY: 0.8 }, midAt: 0.6 }), { type: 'in' });
register('jello-in', 'Jello Pop In', 'Bounce & Elastic', (b, d, delay) =>
    enterFrom(b, d, delay, { scaleX: 0.7, scaleY: 1.3, opacity: 0 }, {
        mid: { scaleX: 1.2, scaleY: 0.8, rotation: b.rotation - 6 },
        midAt: 0.5,
    }), { type: 'in' });

// ---- PUFF & SLIT IN ----
const PUFF_POS: Record<string, [number, number]> = {
    center: [0, 0], top: [0, -60], bottom: [0, 60], left: [-60, 0], right: [60, 0],
};
Object.entries(PUFF_POS).forEach(([pos, [dx, dy]]) => {
    const key = pos === 'center' ? 'puff-in-center' : `puff-in-${pos}`;
    register(key, `Puff In (${pos})`, 'Puff & Slit', (b, d, delay) =>
        // Puffs in out of a soft blur, like Animista's puff-in (blur 4px -> 0).
        enterFrom(b, d, delay, { scaleX: 2.2, scaleY: 2.2, opacity: 0, blur: 4, x: b.x + dx, y: b.y + dy }, { mid: { scaleX: 0.9, scaleY: 0.9, blur: 1 }, midAt: 0.5, extraEnd: { blur: 0 } }), { type: 'in' });
});
// Slit: appears far away as a thin slit (turned edge-on), then turns to face
// you and comes forward (Animista slit-in-vertical / -horizontal).
register('slit-in-vertical', 'Slit In Vertical', 'Puff & Slit', (b, d, delay) =>
    enterFrom(b, d, delay, { scaleX: 0, scaleY: b.scaleY * 0.5, opacity: 0 }, {
        mid: { scaleX: b.scaleX * 0.05, scaleY: b.scaleY * 0.8, opacity: b.opacity },
        midAt: 0.54,
        easing: 'power2.inOut',
    }), { type: 'in', description: 'Opens from a thin vertical slit' });
register('slit-in-horizontal', 'Slit In Horizontal', 'Puff & Slit', (b, d, delay) =>
    enterFrom(b, d, delay, { scaleX: b.scaleX * 0.5, scaleY: 0, opacity: 0 }, {
        mid: { scaleX: b.scaleX * 0.8, scaleY: b.scaleY * 0.05, opacity: b.opacity },
        midAt: 0.54,
        easing: 'power2.inOut',
    }), { type: 'in', description: 'Opens from a thin horizontal slit' });

// ---- SWING IN ----
// Swings open like a door hinged on the named edge (Animista swing-in-*-fwd):
// the edge stays put while the rest of the layer folds out from it,
// overshoots a little and settles.
type Edge = 'top' | 'bottom' | 'left' | 'right';
/** The pose that squashes the layer to `s` across `edge` while keeping that edge where it is. */
const hinged = (b: ElementBaseState, el: DesignElement, edge: Edge, s: number): Partial_kf => {
    const w = Number(el.width) || 300;
    const h = Number(el.height) || (el.type === 'text' ? 60 : 200);
    const { offsetX, offsetY } = parseTransformOrigin(el.transformOrigin, w, h);
    const vertical = edge === 'top' || edge === 'bottom';
    // Distance (unscaled, local px) from the pivot to the hinge edge.
    const reach = edge === 'top' ? -offsetY : edge === 'bottom' ? h - offsetY : edge === 'left' ? -offsetX : w - offsetX;
    // The edge sits at pivot + reach * scale; keep it at pivot + reach * base scale.
    const baseScale = vertical ? b.scaleY : b.scaleX;
    const shift = reach * baseScale * (1 - s);
    const rad = (b.rotation * Math.PI) / 180;
    const [lx, ly] = vertical ? [0, shift] : [shift, 0];
    return {
        x: b.x + lx * Math.cos(rad) - ly * Math.sin(rad),
        y: b.y + lx * Math.sin(rad) + ly * Math.cos(rad),
        ...(vertical ? { scaleY: b.scaleY * s } : { scaleX: b.scaleX * s }),
    };
};
(['top', 'bottom', 'left', 'right'] as Edge[]).forEach((edge) => {
    register(`swing-in-${edge}-fwd`, `Swing In ${dirName(edge)}`, 'Puff & Slit', (b, d, delay, el) =>
        enterFrom(b, d, delay, { ...hinged(b, el, edge, 0), opacity: 0 }, {
            mid: { ...hinged(b, el, edge, 1.08), opacity: b.opacity },
            midAt: 0.65,
            easing: 'power2.out',
        }), { type: 'in', description: `Swings open from its ${edge} edge, like a door on a hinge` });
});

// ---- TYPOGRAPHY & TEXT IN ----
register('tracking-in-contract', 'Letter Tracking Contract', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return [
        kf(delay > 0 ? delay : 0, { ...b, letterSpacing: s + 12, opacity: 0 }),
        kf(delay + d * 0.6, { ...b, letterSpacing: s - 2, opacity: b.opacity }),
        kf(delay + d, { ...b, letterSpacing: s, opacity: b.opacity }),
    ];
}, { type: 'in', description: 'Letters fly in from expanded spacing' });
register('tracking-in-expand', 'Letter Tracking Expand', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return [
        kf(delay > 0 ? delay : 0, { ...b, letterSpacing: s - 10, opacity: 0 }),
        kf(delay + d * 0.6, { ...b, letterSpacing: s + 4, opacity: b.opacity }),
        kf(delay + d, { ...b, letterSpacing: s, opacity: b.opacity }),
    ];
}, { type: 'in', description: 'Letters expand outwards with smooth deceleration' });
register('text-focus-in', 'Text Focus In', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s - 8, opacity: 0, blur: 10 }, {
        mid: { letterSpacing: s + 3, blur: 2 },
        midAt: 0.5,
        extraEnd: { letterSpacing: s, blur: 0 },
    });
}, { type: 'in' });
register('text-pop-up-top', 'Text Pop Up Top', 'Text & Typography', (b, d, delay) =>
    enterFrom(b, d, delay, { scaleX: 0.3, scaleY: 0.3, opacity: 0, y: b.y - 20 }, { mid: { scaleX: 1.2, scaleY: 1.2, y: b.y + 6 }, midAt: 0.5 }), { type: 'in' });
register('text-flicker-in-glow', 'Text Neon Glow Flicker', 'Text & Typography', (b, d, delay) => {
    const start = delay > 0 ? delay : 0;
    const end = delay + d;
    return [
        kf(start, { ...b, opacity: 0 }),
        kf(start + d * 0.08, { ...b, opacity: 0.9, scaleX: 1.05, scaleY: 1.05 }),
        kf(start + d * 0.14, { ...b, opacity: 0.1 }),
        kf(start + d * 0.22, { ...b, opacity: 0.95, scaleX: 1.03, scaleY: 1.03 }),
        kf(start + d * 0.32, { ...b, opacity: 0.4 }),
        kf(start + d * 0.6, { ...b, opacity: 0.85 }),
        kf(end, { ...b, opacity: b.opacity, scaleX: 1, scaleY: 1 }),
    ];
}, { type: 'in' });

// ---- GLITCH & FLICKER IN ----
const flicker = (fast: boolean) => (b: ElementBaseState, d: number, delay: number) => {
    const start = delay > 0 ? delay : 0;
    const end = delay + d;
    const u = fast ? 0.03 : 0.06;
    const frames: AnimationKeyframe[] = [kf(start, { ...b, opacity: 0 })];
    let t = start;
    let on = true;
    let i = 0;
    while (t < start + d * 0.5) {
        t = start + d * (u * (i + 1));
        frames.push(kf(Math.min(t, end), { ...b, opacity: on ? 0.95 : 0.1 }));
        on = !on;
        i++;
    }
    frames.push(kf(start + d * 0.5, { ...b, opacity: 0.8 }));
    frames.push(kf(end, { ...b, opacity: b.opacity }));
    return frames;
};
register('flicker-in-1', 'Strobe Flicker In', 'Glitch & Blur', flicker(true), { type: 'in' });
register('flicker-in-2', 'Smooth Flicker In', 'Glitch & Blur', flicker(false), { type: 'in' });
register('blur-in', 'Camera Blur Focus In', 'Glitch & Blur', (b, d, delay) =>
    enterFrom(b, d, delay, { opacity: 0, scaleX: 0.88, scaleY: 0.88, blur: 15 }), { type: 'in' });
const glitch = (sep: number) => (b: ElementBaseState, d: number, delay: number) => {
    const start = delay > 0 ? delay : 0;
    const end = delay + d;
    return [
        kf(start, { ...b, opacity: 0 }),
        kf(start + d * 0.1, { ...b, opacity: 0.9, x: b.x - sep, y: b.y + sep / 2, rotation: b.rotation - 3 }),
        kf(start + d * 0.18, { ...b, opacity: 0.1, x: b.x + sep }),
        kf(start + d * 0.28, { ...b, opacity: 0.9, x: b.x, rotation: b.rotation + 2 }),
        kf(start + d * 0.38, { ...b, opacity: 0.3 }),
        kf(end, { ...b, opacity: b.opacity, x: b.x, y: b.y, rotation: b.rotation }),
    ];
};
register('glitch-in-1', 'Digital Glitch In 1', 'Glitch & Blur', glitch(10), { type: 'in' });
register('glitch-in-2', 'Digital Glitch In 2 (Hard)', 'Glitch & Blur', glitch(22), { type: 'in' });

// ---- BLINK IN (opacity strobe) ----
const blinkIn = (offs: number[]) => (b: ElementBaseState, d: number, delay: number): AnimationKeyframe[] => {
    const frames: AnimationKeyframe[] = [kf(delay, { ...b, opacity: 0 })];
    const n = offs.length;
    offs.forEach((o, i) => frames.push(kf(delay + (d * (i + 1)) / (n + 1), { ...b, opacity: o / 100 })));
    frames.push(kf(delay + d, { ...b, opacity: b.opacity }));
    return frames;
};
register('blink-1', 'Blink In (Hard)', 'Glitch & Blur', blinkIn([0, 100, 0, 100, 0, 100]), { type: 'in' });
register('blink-2', 'Blink In (Smooth)', 'Glitch & Blur', blinkIn([20, 100, 40, 100, 60, 100]), { type: 'in' });

// ---- FOCUS IN (beyond the base "text-focus-in") ----
register('focus-in-contract', 'Focus In Contract', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s + 12, opacity: 0, blur: 8 }, { mid: { letterSpacing: s - 2, blur: 1 }, extraEnd: { letterSpacing: s, blur: 0 } });
}, { type: 'in' });
register('focus-in-contract-bck', 'Focus In Contract (Back)', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s + 12, opacity: 0, scaleX: 2, scaleY: 2 }, { mid: { letterSpacing: s - 2, scaleX: 0.95, scaleY: 0.95 }, extraEnd: { letterSpacing: s } });
}, { type: 'in' });
register('focus-in-expand', 'Focus In Expand', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s - 12, opacity: 0, blur: 8 }, { mid: { letterSpacing: s + 2, blur: 1 }, extraEnd: { letterSpacing: s, blur: 0 } });
}, { type: 'in' });
register('focus-in-expand-fwd', 'Focus In Expand (Forward)', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s - 12, opacity: 0, scaleX: 0.8, scaleY: 0.8 }, { mid: { letterSpacing: s + 2, scaleX: 1.05, scaleY: 1.05 }, extraEnd: { letterSpacing: s } });
}, { type: 'in' });

// ---- TRACKING IN (remaining directional variants) ----
register('tracking-in-contract-bck', 'Tracking In Contract (Back)', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s + 14, opacity: 0, scaleX: 2, scaleY: 2 }, { mid: { letterSpacing: s - 2 }, extraEnd: { letterSpacing: s } });
}, { type: 'in' });
register('tracking-in-contract-bck-top', 'Tracking In Contract Back (Top)', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s + 14, opacity: 0, scaleX: 2, scaleY: 2, y: b.y - 40 }, { mid: { letterSpacing: s - 2 }, extraEnd: { letterSpacing: s } });
}, { type: 'in' });
register('tracking-in-contract-bck-bottom', 'Tracking In Contract Back (Bottom)', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s + 14, opacity: 0, scaleX: 2, scaleY: 2, y: b.y + 40 }, { mid: { letterSpacing: s - 2 }, extraEnd: { letterSpacing: s } });
}, { type: 'in' });
register('tracking-in-expand-fwd', 'Tracking In Expand (Forward)', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s - 14, opacity: 0, scaleX: 0.7, scaleY: 0.7 }, { mid: { letterSpacing: s + 2 }, extraEnd: { letterSpacing: s } });
}, { type: 'in' });
register('tracking-in-expand-fwd-top', 'Tracking In Expand Fwd (Top)', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s - 14, opacity: 0, scaleX: 0.7, scaleY: 0.7, y: b.y - 40 }, { mid: { letterSpacing: s + 2 }, extraEnd: { letterSpacing: s } });
}, { type: 'in' });
register('tracking-in-expand-fwd-bottom', 'Tracking In Expand Fwd (Bottom)', 'Text & Typography', (b, d, delay, el) => {
    const s = l(el);
    return enterFrom(b, d, delay, { letterSpacing: s - 14, opacity: 0, scaleX: 0.7, scaleY: 0.7, y: b.y + 40 }, { mid: { letterSpacing: s + 2 }, extraEnd: { letterSpacing: s } });
}, { type: 'in' });

register('vibrate-3', 'Hard Vibration Alert', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [{ x: b.x }, { x: b.x - 9 }, { x: b.x + 9 }, { x: b.x - 9 }, { x: b.x + 9 }, { x: b.x - 9 }, { x: b.x }]), { loop: true, type: 'loop' });

// ---- SHADOW DROP / POP ----
// The layer fades in and a shadow drops in behind it (Animista shadow-drop-*):
// soft, cast towards the named side (Center: all round). 2X casts it twice as
// far and strong. Pop: a hard "3D" shadow grows out on the named side while
// the layer moves away from it into place (Animista shadow-pop-*). TB / LR
// (shadows on two opposite sides) cannot be drawn with one shadow; they are
// kept for old banners as an all-round shadow but no longer offered.
const SHADOW_DIR: Record<string, [number, number]> = {
    tl: [-1, -1], top: [0, -1], tr: [1, -1],
    left: [-1, 0], center: [0, 0], right: [1, 0],
    bl: [-1, 1], bottom: [0, 1], br: [1, 1],
    tb: [0, 0], lr: [0, 0],
};
const SHADOW_LABEL: Record<string, string> = {
    tl: 'Top Left', top: 'Top', tr: 'Top Right', left: 'Left', center: 'Center', right: 'Right',
    bl: 'Bottom Left', bottom: 'Bottom', br: 'Bottom Right', tb: 'Top & Bottom', lr: 'Left & Right',
};
const SHADOW_TWO_SIDED = new Set(['tb', 'lr']);
const NO_SHADOW_KF = { castX: 0, castY: 0, castBlur: 0, castAlpha: 0 };
/** Layer fades in over the first part while the shadow grows to `cast` over the whole play. */
const shadowDrop = (b: ElementBaseState, d: number, delay: number, cast: { x: number; y: number; blur: number; alpha: number }): AnimationKeyframe[] => {
    const start = delay > 0 ? delay : 0;
    return [
        kf(start, { ...b, opacity: 0, ...NO_SHADOW_KF, easing: 'power2.out' }),
        kf(start + d * 0.3, { ...b, opacity: b.opacity, castX: cast.x * 0.15, castY: cast.y * 0.15, castBlur: cast.blur * 0.3, castAlpha: cast.alpha * 0.2, easing: 'power2.out' }),
        kf(delay + d, { ...b, opacity: b.opacity, castX: cast.x, castY: cast.y, castBlur: cast.blur, castAlpha: cast.alpha, easing: 'power2.out' }),
    ];
};
Object.entries(SHADOW_DIR).forEach(([dir, [ux, uy]]) => {
    const name = SHADOW_LABEL[dir];
    const hidden = SHADOW_TWO_SIDED.has(dir);
    const round = ux === 0 && uy === 0;
    register(`shadow-drop-${dir}`, `Shadow Drop (${name})`, 'Shadow', (b, d, delay) =>
        shadowDrop(b, d, delay, round ? { x: 0, y: 0, blur: 20, alpha: 0.35 } : { x: ux * 10, y: uy * 10, blur: 16, alpha: 0.35 }), {
        type: 'in',
        description: round ? 'Fades in as a soft shadow drops in all round it' : `Fades in as a soft shadow drops in towards the ${name.toLowerCase()}`,
        hidden,
    });
    register(`shadow-drop-2-${dir}`, `Shadow Drop 2X (${name})`, 'Shadow', (b, d, delay) =>
        shadowDrop(b, d, delay, round ? { x: 0, y: 0, blur: 36, alpha: 0.5 } : { x: ux * 20, y: uy * 20, blur: 28, alpha: 0.45 }), {
        type: 'in',
        description: `Shadow Drop with a shadow twice as deep`,
        hidden,
    });
});
Object.entries(SHADOW_DIR).forEach(([dir, [ux, uy]]) => {
    const name = SHADOW_LABEL[dir];
    const round = ux === 0 && uy === 0;
    register(`shadow-pop-${dir}`, `Shadow Pop (${name})`, 'Shadow', (b, d, delay) => {
        const start = delay > 0 ? delay : 0;
        if (round) {
            // No side to extrude to: the layer pops up off the page instead.
            return [
                kf(start, { ...b, opacity: 0, scaleX: b.scaleX * 0.9, scaleY: b.scaleY * 0.9, ...NO_SHADOW_KF, easing: 'back.out' }),
                kf(start + d * 0.3, { ...b, opacity: b.opacity, easing: 'back.out' }),
                kf(delay + d, { ...b, opacity: b.opacity, castX: 0, castY: 6, castBlur: 14, castAlpha: 0.45, easing: 'back.out' }),
            ];
        }
        // The layer slides 8px away from the named side while a hard shadow
        // fills the gap, so the shadow's far edge stays where the layer began.
        const depth = 8;
        return [
            kf(start, { ...b, opacity: 0, x: b.x + ux * depth, y: b.y + uy * depth, ...NO_SHADOW_KF, easing: 'power2.out' }),
            kf(start + d * 0.25, { ...b, opacity: b.opacity, x: b.x + ux * depth, y: b.y + uy * depth, easing: 'power2.out' }),
            kf(delay + d, { ...b, opacity: b.opacity, x: b.x, y: b.y, castX: ux * depth, castY: uy * depth, castBlur: 0, castAlpha: 0.55, easing: 'power2.out' }),
        ];
    }, {
        type: 'in',
        description: round ? 'Pops up off the page with a shadow under it' : `A solid 3D shadow grows out towards the ${name.toLowerCase()}`,
        hidden: SHADOW_TWO_SIDED.has(dir),
    });
});

// ---- TEXT POP UP (full directional set) ----
// Pops up out of the named side (TB / LR were duplicates of Top / Left).
const TEXT_POP_FROM: Record<string, [number, number]> = {
    tl: [-1, -1], top: [0, -1], tr: [1, -1], left: [-1, 0], center: [0, 0], right: [1, 0],
    bl: [-1, 1], bottom: [0, 1], br: [1, 1], tb: [0, -1], lr: [-1, 0],
};
Object.entries(TEXT_POP_FROM).forEach(([dir, [ux, uy]]) => {
    register(`text-pop-up-${dir}`, `Text Pop Up (${SHADOW_LABEL[dir]})`, 'Text & Typography', (b, d, delay) =>
        enterFrom(b, d, delay, { scaleX: b.scaleX * 0.3, scaleY: b.scaleY * 0.3, opacity: 0, x: b.x + ux * 14, y: b.y + uy * 14 }, { mid: { scaleX: b.scaleX * 1.2, scaleY: b.scaleY * 1.2 }, midAt: 0.5 }), {
        type: 'in',
        hidden: SHADOW_TWO_SIDED.has(dir),
    });
});

// ===========================================================================
// 2. LOOP & EMPHASIS ANIMATIONS
// ===========================================================================

register('heartbeat', 'Heartbeat Pulse', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [
        { scaleX: 1, scaleY: 1 },
        { scaleX: 1.18, scaleY: 1.18 },
        { scaleX: 1, scaleY: 1 },
        { scaleX: 1.14, scaleY: 1.14 },
        { scaleX: 1, scaleY: 1 },
    ]), { loop: true, type: 'loop', description: 'Dual thump pulse ideal for CTA buttons and badges' });

register('pulse', 'Soft Breathe Pulse', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [
        { scaleX: 1, scaleY: 1 },
        { scaleX: 1.08, scaleY: 1.08 },
        { scaleX: 1, scaleY: 1 },
    ]), { loop: true, type: 'loop', description: 'Subtle continuous breathing effect' });

register('float', 'Floating / Bobbing', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [
        { y: b.y },
        { y: b.y - 14 },
        { y: b.y },
    ], 'sine.inOut'), { loop: true, type: 'loop', description: 'Weightless floating motion' });

register('vibrate-1', 'Micro Vibration', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [{ x: b.x }, { x: b.x - 3 }, { x: b.x + 3 }, { x: b.x - 3 }, { x: b.x }]), { loop: true, type: 'loop' });
register('vibrate-2', 'High Vibration Alert', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [{ x: b.x }, { x: b.x - 6 }, { x: b.x + 6 }, { x: b.x - 6 }, { x: b.x + 6 }, { x: b.x - 6 }, { x: b.x }]), { loop: true, type: 'loop' });

register('jello-horizontal', 'Jello Wobble (Horiz)', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [
        { scaleX: 1, scaleY: 1 },
        { scaleX: 1.2, scaleY: 0.8, rotation: b.rotation - 3 },
        { scaleX: 1, scaleY: 1 },
        { scaleX: 0.9, scaleY: 1.1, rotation: b.rotation + 3 },
        { scaleX: 1, scaleY: 1 },
    ]), { loop: true, type: 'loop' });

register('jello-vertical', 'Jello Wobble (Vert)', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [
        { scaleX: 1, scaleY: 1 },
        { scaleX: 0.8, scaleY: 1.2, rotation: b.rotation - 3 },
        { scaleX: 1, scaleY: 1 },
        { scaleX: 1.1, scaleY: 0.9, rotation: b.rotation + 3 },
        { scaleX: 1, scaleY: 1 },
    ]), { loop: true, type: 'loop' });

register('swing', 'Pendulum Swing', 'Emphasis & Loop', (b, d, delay) =>
    cycle(b, d, delay, [
        { rotation: b.rotation },
        { rotation: b.rotation + 12 },
        { rotation: b.rotation },
        { rotation: b.rotation - 12 },
        { rotation: b.rotation },
    ], 'sine.inOut'), { loop: true, type: 'loop' });

/**
 * One full turn across the whole play, at a constant speed. (`cycle` would
 * put the second state half-way through the play, so the layer turned in half
 * the time and the next play rewound it the other way.) The loop unroller
 * carries the angle on from play to play, so turns follow on seamlessly.
 */
const fullTurn = (b: ElementBaseState, d: number, delay: number, degrees: number): AnimationKeyframe[] => [
    kf(delay, { ...b, easing: 'none' }),
    kf(delay + d, { ...b, rotation: b.rotation + degrees, easing: 'none' }),
];

// The same turn as Clockwise Spin, kept for banners that use it.
register('spin', 'Continuous 360° Spin', 'Emphasis & Loop', (b, d, delay) => fullTurn(b, d, delay, 360), {
    loop: true,
    type: 'loop',
    linear: true,
    hidden: true,
});

// ---- DIRECTIONAL SPINS ----

register('spin-cw', 'Clockwise Spin', 'Emphasis & Loop', (b, d, delay) => fullTurn(b, d, delay, 360), {
    loop: true,
    type: 'loop',
    linear: true,
    description: 'Continuous clockwise rotation',
});

register('spin-ccw', 'Anti-Clockwise Spin', 'Emphasis & Loop', (b, d, delay) => fullTurn(b, d, delay, -360), {
    loop: true,
    type: 'loop',
    linear: true,
    description: 'Continuous anti-clockwise rotation',
});

// ---- KEN BURNS & BACKGROUND LOOPS ----
/**
 * Animista's Ken Burns (animista.net/play/background/ken-burns), verbatim:
 *   0%   { transform: scale(1)    translate(0, 0);   transform-origin: <from> }
 *   100% { transform: scale(1.25) translate(tx, ty); transform-origin: <to> }
 * played `5s ease-out both` — a slow push-in toward one edge that holds.
 * Origins are fractions of the box; translate is in px, as in the CSS.
 */
const KEN_BURNS: Record<string, { from: [number, number]; to: [number, number]; t: [number, number] }> = {
    top: { from: [0.5, 0.16], to: [0.5, 0], t: [0, -15] },
    right: { from: [0.84, 0.5], to: [1, 0.5], t: [20, 0] },
    bottom: { from: [0.5, 0.84], to: [0.5, 1], t: [0, 15] },
    left: { from: [0.16, 0.5], to: [0, 0.5], t: [-20, 15] },
    'top-right': { from: [0.84, 0.16], to: [1, 0], t: [20, -15] },
    'bottom-right': { from: [0.84, 0.84], to: [1, 1], t: [20, 15] },
    'bottom-left': { from: [0.16, 0.84], to: [0, 1], t: [-20, 15] },
    'top-left': { from: [0.16, 0.16], to: [0, 0], t: [-20, -15] },
};
export const KEN_BURNS_SCALE = 1.25;
/** CSS `ease-out` (Animista's default timing for Ken Burns). */
export const KEN_BURNS_EASE = 'ease-out';
const KEN_BURNS_STEPS = 20;

/** y of a CSS cubic-bezier(x1, y1, x2, y2) at time x (0..1). */
const cubicBezierAt = (x1: number, y1: number, x2: number, y2: number, x: number): number => {
    const bez = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (bez(x1, x2, mid) < x) lo = mid;
        else hi = mid;
    }
    return bez(y1, y2, (lo + hi) / 2);
};

/** Progress curve for a sampled preset: CSS keywords exactly, anything else through GSAP. */
const progressCurve = (easing: string | undefined): ((t: number) => number) => {
    switch (easing || KEN_BURNS_EASE) {
        case 'ease-out': return (t) => cubicBezierAt(0, 0, 0.58, 1, t);
        case 'ease-in': return (t) => cubicBezierAt(0.42, 0, 1, 1, t);
        case 'ease-in-out': return (t) => cubicBezierAt(0.42, 0, 0.58, 1, t);
        case 'ease': return (t) => cubicBezierAt(0.25, 0.1, 0.25, 1, t);
        case 'linear':
        case 'none': return (t) => t;
        default: {
            const ease = gsap.parseEase(easing as string);
            return typeof ease === 'function' ? ease : (t) => t;
        }
    }
};

/**
 * The layer's pose at Ken Burns progress `p` (0..1, already eased). x/y are
 * the layer's centre, so the CSS transform about a moving origin becomes a
 * centre offset: Δ = (s − 1)(centre − origin) + s·translate, turned with the
 * layer's rotation.
 */
export const kenBurnsPose = (b: ElementBaseState, el: DesignElement, pos: string, p: number) => {
    const spec = KEN_BURNS[pos];
    const w = (el.width || 0) * Math.abs(b.scaleX || 1);
    const h = (el.height || 0) * Math.abs(b.scaleY || 1);
    const s = 1 + (KEN_BURNS_SCALE - 1) * p;
    const ox = spec.from[0] + (spec.to[0] - spec.from[0]) * p;
    const oy = spec.from[1] + (spec.to[1] - spec.from[1]) * p;
    const dx = (s - 1) * (0.5 - ox) * w + s * spec.t[0] * p;
    const dy = (s - 1) * (0.5 - oy) * h + s * spec.t[1] * p;
    const rad = ((b.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
        x: b.x + dx * cos - dy * sin,
        y: b.y + dx * sin + dy * cos,
        scaleX: b.scaleX * s,
        scaleY: b.scaleY * s,
    };
};

Object.keys(KEN_BURNS).forEach((pos) => {
    register(`kenburns-${pos}`, `Ken Burns (${pos.replace('-', ' ')})`, 'Ken Burns (Background)', (b, d, delay, el, easing) => {
        const curve = progressCurve(easing);
        return Array.from({ length: KEN_BURNS_STEPS + 1 }, (_, i) => {
            const t = i / KEN_BURNS_STEPS;
            return kf(delay + d * t, { ...b, ...kenBurnsPose(b, el, pos, curve(t)), easing: 'none' });
        });
    }, {
        loop: true,
        type: 'loop',
        sampled: true,
        defaultEasing: KEN_BURNS_EASE,
        defaultDuration: 5,
        defaultPlays: 1,
        description: 'Slow cinematic push-in toward one edge, then holds (Animista Ken Burns)',
    });
});

// ===========================================================================
// 3. EXIT (OUT) ANIMATIONS
// ===========================================================================

// ---- FADE OUT ----
// Where the layer fades out TO: "Fade Out Up" / "Top" rise as they fade,
// "Bottom Left" leaves towards the bottom left.
const FADE_OUT_TO: Record<string, [number, number]> = {
    'fade-out': [0, 0],
    'fade-out-top': [0, -PX],
    'fade-out-bottom': [0, PX],
    'fade-out-up': [0, -PX],
    'fade-out-down': [0, PX],
    'fade-out-left': [-PX, 0],
    'fade-out-right': [PX, 0],
    'fade-out-top-right': [PX, -PX],
    'fade-out-top-left': [-PX, -PX],
    'fade-out-bottom-right': [PX, PX],
    'fade-out-bottom-left': [-PX, PX],
};
Object.entries(FADE_OUT_TO).forEach(([id, [dx, dy]]) => {
    register(id, titleCase(id), 'Exit & Fade Out', (b, d, delay) => exitTo(b, d, delay, { opacity: 0, x: b.x + dx, y: b.y + dy }), {
        type: 'out',
        description: 'Smooth fade transition out of view',
        hidden: FADE_ALIASES.has(id),
    });
});
register('fade-out-blurred', 'Fade Out Blurred', 'Exit & Fade Out', (b, d, delay) =>
    exitTo(b, d, delay, { opacity: 0, scaleX: 0.9, scaleY: 0.9, blur: 10 }), { type: 'out' });

// ---- SLIDE OUT ----
Object.entries(SLIDE_DIRS).forEach(([dir, [dx, dy]]) => {
    // A slide accelerates away (the mirror of Slide In's power3.out); a fade
    // out drifts the same way more gently.
    register(`slide-out-${dir}`, `Slide Out ${dirName(dir)}`, 'Exit & Slide Out', (b, d, delay) =>
        exitTo(b, d, delay, { x: b.x + dx, y: b.y + dy, opacity: 0 }, { easing: 'power3.in' }), { type: 'out' });
    register(`slide-out-blurred-${dir}`, `Slide Out Blurred ${dirName(dir)}`, 'Exit & Slide Out', (b, d, delay) =>
        exitTo(b, d, delay, { x: b.x + dx, y: b.y + dy, opacity: 0, scaleX: 0.9, scaleY: 0.9, blur: 8 }), { type: 'out' });
});

// ---- SCALE OUT & PUFF ----
Object.entries(DIRS).forEach(([dir, [dx, dy]]) => {
    const key = dir === 'center' ? 'scale-out-center' : `scale-out-${dir}`;
    register(key, `Scale Out ${dirName(dir)}`, 'Exit & Scale Out', (b, d, delay) =>
        exitTo(b, d, delay, { scaleX: 0, scaleY: 0, opacity: 0, x: b.x + dx, y: b.y + dy }, { mid: { scaleX: 1.1, scaleY: 1.1 }, midAt: 0.5 }), { type: 'out' });
});
register('puff-out-center', 'Puff & Dissolve Out', 'Exit & Scale Out', (b, d, delay) =>
    exitTo(b, d, delay, { scaleX: 2.2, scaleY: 2.2, opacity: 0, blur: 4 }), { type: 'out' });
register('shrink-out-vertical', 'Shrink Out (Vertical)', 'Exit & Scale Out', (b, d, delay) =>
    exitTo(b, d, delay, { scaleY: 0, opacity: 0 }), { type: 'out' });
register('shrink-out-horizontal', 'Shrink Out (Horizontal)', 'Exit & Scale Out', (b, d, delay) =>
    exitTo(b, d, delay, { scaleX: 0, opacity: 0 }), { type: 'out' });
register('drop-out', 'Drop Fall Out', 'Exit & Scale Out', (b, d, delay) =>
    exitTo(b, d, delay, { y: b.y + 200, scaleX: 0.2, scaleY: 0.2, opacity: 0 }), { type: 'out' });

// ---- 3D FLIP OUT ----
['top', 'bottom'].forEach((pos) => {
    const dy = pos === 'top' ? -40 : 40;
    register(`flip-out-hor-${pos}`, `3D Flip Out Horiz (${pos})`, 'Exit & 3D Flip', (b, d, delay) =>
        exitTo(b, d, delay, { scaleY: 0, opacity: 0, y: b.y + dy }), { type: 'out' });
});
['top', 'bottom', 'right', 'left'].forEach((pos) => {
    const offsets: Record<string, [number, number]> = { top: [0, -40], bottom: [0, 40], right: [40, 0], left: [-40, 0] };
    const [dx, dy] = offsets[pos];
    register(`flip-out-ver-${pos}`, `3D Flip Out Vert (${pos})`, 'Exit & 3D Flip', (b, d, delay) =>
        exitTo(b, d, delay, { scaleX: 0, opacity: 0, x: b.x + dx, y: b.y + dy }), { type: 'out' });
});

// ---- ROTATE & ROLL OUT ----
register('roll-out-left', 'Roll Out (Left)', 'Exit & Rotate Out', (b, d, delay) =>
    exitTo(b, d, delay, { x: b.x - PX, rotation: b.rotation - 360, opacity: 0 }), { type: 'out' });
register('roll-out-right', 'Roll Out (Right)', 'Exit & Rotate Out', (b, d, delay) =>
    exitTo(b, d, delay, { x: b.x + PX, rotation: b.rotation + 360, opacity: 0 }), { type: 'out' });
register('swirl-out-fwd', 'Swirl Out Forward', 'Exit & Rotate Out', (b, d, delay) =>
    exitTo(b, d, delay, { rotation: b.rotation + 540, scaleX: 0, scaleY: 0, opacity: 0 }), { type: 'out' });
register('swirl-out-bck', 'Swirl Out Backward', 'Exit & Rotate Out', (b, d, delay) =>
    exitTo(b, d, delay, { rotation: b.rotation + 540, scaleX: 2.2, scaleY: 2.2, opacity: 0 }), { type: 'out' });

// ===========================================================================
// Legacy presets kept for backward compatibility
// ===========================================================================
const LEGACY: Record<string, string> = {
    fadeIn: 'Fade In', fadeOut: 'Fade Out', fadeInOut: 'Fade In/Out (Loop)',
    slideInTop: 'Slide In Top', slideInBottom: 'Slide In Bottom', slideInLeft: 'Slide In Left',
    slideInRight: 'Slide In Right', slideInTopLeft: 'Slide In Top-Left', slideInTopRight: 'Slide In Top-Right',
    slideInBottomLeft: 'Slide In Bottom-Left', slideInBottomRight: 'Slide In Bottom-Right',
    zoomIn: 'Zoom In', zoomOut: 'Zoom Out', pulse: 'Pulse (Loop)', spin: 'Spin', spinCw: 'Clockwise Spin', spinCcw: 'Anti-Clockwise Spin', rotate360: 'Rotate 360°',
    flip: 'Flip', shake: 'Shake', skew: 'Skew', float: 'Float (Loop)', bounce: 'Bounce (Loop)',
    swing: 'Swing (Loop)', continuousSlideX: 'Slide Horizontal (Loop)', continuousSlideY: 'Slide Vertical (Loop)',
};

export const LEGACY_ANIMATIONS = Object.entries(LEGACY).map(([id, label]) => ({ value: id, label }));

// ---- OLD "CHAR / WORD" PRESETS ----
// These animated the whole layer, never single letters or words (the old
// frames just made it pop on at the end of the first letter's slot, and Up /
// Down did exactly the same). Real letter-by-letter and word-by-word effects
// are on the Text Animation tab, so these are no longer offered; banners
// that use them get the whole-layer move their name suggests.
register('text-char-fade-up', 'Char Fade Up', 'Text & Typography', (b, d, delay) =>
    enterFrom(b, d, delay, { opacity: 0, y: b.y + 20 }), { type: 'in', hidden: true });
register('text-char-fade-down', 'Char Fade Down', 'Text & Typography', (b, d, delay) =>
    enterFrom(b, d, delay, { opacity: 0, y: b.y - 20 }), { type: 'in', hidden: true });
register('text-word-fade', 'Word Fade', 'Text & Typography', (b, d, delay) =>
    enterFrom(b, d, delay, { opacity: 0 }), { type: 'in', hidden: true });
register('text-char-scale', 'Char Scale In', 'Text & Typography', (b, d, delay) =>
    enterFrom(b, d, delay, { opacity: 0, scaleX: 0, scaleY: 0 }, { easing: 'back.out' }), { type: 'in', hidden: true });

/** Human-readable label for any animation id (Animista catalog or legacy). */
export const animationLabel = (id: string): string => {
    if (!id || id === 'none') return 'None';
    const def = ANIMISTA_ANIMATIONS[id];
    if (def) return def.label;
    return LEGACY[id] || id;
};

export const ANIMISTA_CATEGORIES: string[] = (() => {
    const cats = Object.values(ANIMISTA_ANIMATIONS).map((a) => a.category);
    return [...new Set(cats)];
})();

export const getAnimistaDef = (id: string): AnimistaDef | undefined => ANIMISTA_ANIMATIONS[id];

export const animistaKeyframes = (
    animation: string,
    el: DesignElement,
    duration: number,
    delay: number,
    customEasing?: string,
): AnimationKeyframe[] => {
    const def = ANIMISTA_ANIMATIONS[animation];
    if (!def) return [];
    const base = getElementBaseStateRef(el);
    return def.frames(base, duration, delay, el, customEasing);
};

/** Used to avoid a circular import: mirrors getElementBaseState from keyframes. */
export const getElementBaseStateRef = (el: DesignElement): ElementBaseState => ({
    x: el.x,
    y: el.y,
    opacity: el.opacity !== undefined ? el.opacity : 100,
    rotation: el.rotation || 0,
    scaleX: el.scaleX || 1,
    scaleY: el.scaleY || 1,
    // Keyframe blur is an animated blur on top of the layer's own look (as in
    // keyframes.getElementBaseState), not its shadow.
    blur: 0,
    transformOrigin: el.transformOrigin || '50% 50%',
});

export const isAnimistaLoop = (animation: string): boolean => ANIMISTA_ANIMATIONS[animation]?.loop === true;

export const getAnimationOptionGroups = () => {
    const groups: Array<{ label: string; options: Array<{ value: string; label: string; loop?: boolean }> }> = [];
    const byCat = new Map<string, Array<{ value: string; label: string; loop?: boolean }>>();
    Object.values(ANIMISTA_ANIMATIONS).forEach((a) => {
        if (a.hidden) return;
        if (!byCat.has(a.category)) byCat.set(a.category, []);
        byCat.get(a.category)!.push({ value: a.id, label: a.label, loop: a.loop });
    });
    ANIMISTA_CATEGORIES.forEach((cat) => {
        groups.push({ label: cat, options: byCat.get(cat) || [] });
    });
    groups.push({ label: 'Legacy', options: LEGACY_ANIMATIONS });
    return groups;
};

export const getEntranceAnimationGroups = () => {
    return getAnimationOptionGroups().filter(
        (g) =>
            !g.label.includes('Exit') &&
            !g.label.includes('Out') &&
            !g.label.includes('Background') &&
            g.label !== 'Legacy',
    );
};

export const getExitAnimationGroups = () => {
    return getAnimationOptionGroups().filter((g) => g.label.includes('Exit') || g.label.includes('Out'));
};

export const getLoopAnimationGroups = () => {
    return getAnimationOptionGroups().filter((g) => g.label.includes('Emphasis') || g.label.includes('Loop') || g.label.includes('Background'));
};

/**
 * Tabs that surface a preset picker. `sequence` shows the whole catalog,
 * `loop` shows the Emphasis & Loop presets (spin, pulse, float, ken burns…).
 */
export type AnimationTab = 'in' | 'out' | 'loop' | 'sequence';

/**
 * The single source of truth for "which presets belong on this tab".
 * Shared by the Animation Studio and the Properties panel so both surfaces
 * always offer the same ids and can therefore highlight each other's choice.
 */
export const matchesAnimationTab = (def: AnimistaDef, tab: AnimationTab): boolean => {
    if (tab === 'in') return def.type === 'in' || (!def.type && !def.loop);
    if (tab === 'out') return def.type === 'out';
    if (tab === 'loop') return def.type === 'loop' || def.loop === true;
    return true;
};

/** Presets shown for a tab, in catalog order. */
export const getPresetsForTab = (tab: AnimationTab): AnimistaDef[] =>
    Object.values(ANIMISTA_ANIMATIONS).filter((def) => !def.hidden && matchesAnimationTab(def, tab));

/**
 * Option groups for a preset `<select>`, grouped by category.
 * Used by the Properties panel so it lists exactly what the Studio lists.
 */
export const getAnimationGroupsForTab = (tab: 'in' | 'out' | 'loop') => {
    const byCategory = new Map<string, AnimistaDef[]>();
    getPresetsForTab(tab).forEach((def) => {
        const bucket = byCategory.get(def.category);
        if (bucket) bucket.push(def);
        else byCategory.set(def.category, [def]);
    });
    return [...byCategory.entries()].map(([label, defs]) => ({
        label,
        options: defs.map((d) => ({ value: d.id, label: d.label })),
    }));
};

/**
 * Directions offered by the Animation Studio's direction pad.
 * Each direction may exist in more than one spelling in the catalog
 * (e.g. `slide-in-top-left` and `slide-in-tl`), so every alias is tried.
 */
export const ANIMATION_DIRECTIONS = ['center', 'top', 'bottom', 'left', 'right', 'tl', 'tr', 'bl', 'br'] as const;

export type AnimationDirection = (typeof ANIMATION_DIRECTIONS)[number];

const DIRECTION_TOKENS: Record<AnimationDirection, string[]> = {
    center: ['center'],
    top: ['top'],
    bottom: ['bottom'],
    left: ['left'],
    right: ['right'],
    tl: ['top-left', 'tl'],
    tr: ['top-right', 'tr'],
    bl: ['bottom-left', 'bl'],
    br: ['bottom-right', 'br'],
};

/** Longest first, so `slide-in-bottom-left` strips `-bottom-left`, not `-left`. */
const ALL_DIRECTION_TOKENS = Object.values(DIRECTION_TOKENS)
    .flat()
    .sort((a, b) => b.length - a.length);

const directionForToken = (token: string): AnimationDirection | undefined =>
    (Object.keys(DIRECTION_TOKENS) as AnimationDirection[]).find((k) => DIRECTION_TOKENS[k].includes(token));

/** Splits a preset id into its base name and direction, e.g. `slide-in-top-left` -> `slide-in` + `bl`. */
export const splitDirection = (id: string): { base: string; direction: AnimationDirection } | null => {
    for (const token of ALL_DIRECTION_TOKENS) {
        if (!id.endsWith(`-${token}`)) continue;
        const base = id.slice(0, -(token.length + 1));
        if (!base) continue;
        const direction = directionForToken(token);
        if (direction) return { base, direction };
    }
    return null;
};

/**
 * Resolves which catalog ids exist for each direction of a preset.
 *
 * Derived from the real catalog rather than guessed from the id, because the
 * catalog only defines directional variants for *some* presets — a direction
 * with no sibling must be disabled in the UI instead of silently doing nothing.
 *
 *   getDirectionVariants('slide-in-top') -> { top: 'slide-in-top', left: 'slide-in-left', ... }
 */
export const getDirectionVariants = (id: string): Partial<Record<AnimationDirection, string>> => {
    const out: Partial<Record<AnimationDirection, string>> = {};
    if (!ANIMISTA_ANIMATIONS[id]) return out;

    // A directional preset keeps its base; a bare preset (`fade-in`) is its own base.
    const parts = splitDirection(id);
    const bases = parts ? [parts.base] : [id];

    for (const base of bases) {
        for (const direction of ANIMATION_DIRECTIONS) {
            if (out[direction]) continue;
            for (const token of DIRECTION_TOKENS[direction]) {
                const candidate = `${base}-${token}`;
                if (ANIMISTA_ANIMATIONS[candidate]) {
                    out[direction] = candidate;
                    break;
                }
            }
            if (!out[direction] && direction === 'center' && ANIMISTA_ANIMATIONS[base]) {
                out.center = base;
            }
        }
    }
    return out;
};

/** The direction a preset currently represents, or null if it has none. */
export const getActiveDirection = (id: string): AnimationDirection | null => splitDirection(id)?.direction ?? null;

/** Target preset id for a direction click, or null when the catalog has no such variant. */
export const resolvePresetForDirection = (id: string, direction: AnimationDirection): string | null =>
    getDirectionVariants(id)[direction] ?? null;

/**
 * Filter presets by high-level type ('in' | 'loop' | 'out' | 'hover')
 */
export const getPresetsByType = (type: AnimationType): AnimistaDef[] => {
    return Object.values(ANIMISTA_ANIMATIONS).filter((def) => def.type === type);
};