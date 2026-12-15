import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { ANIMISTA_ANIMATIONS, KEN_BURNS_SCALE, animistaKeyframes, getElementBaseStateRef, kenBurnsPose } from './animations';
import { getElementKeyframes } from './keyframes';

const image = (extra: Partial<DesignElement> = {}): DesignElement =>
    ({ id: 'bg', type: 'image', x: 150, y: 125, width: 300, height: 250, ...extra }) as DesignElement;

/**
 * Where the box centre lands under Animista's CSS at linear progress p:
 * transform: scale(s) translate(t) about transform-origin o, i.e.
 * centre' = o + s · (centre − o + t), with o, s, t interpolated.
 */
const cssCentre = (from: [number, number], to: [number, number], t: [number, number], p: number, w = 300, h = 250) => {
    const s = 1 + (KEN_BURNS_SCALE - 1) * p;
    const o = [(from[0] + (to[0] - from[0]) * p) * w, (from[1] + (to[1] - from[1]) * p) * h];
    return [o[0] + s * (w / 2 - o[0] + t[0] * p), o[1] + s * (h / 2 - o[1] + t[1] * p)];
};

// Copied from animista.net's stylesheet (@keyframes kenburns-*).
const ANIMISTA: Record<string, [[number, number], [number, number], [number, number]]> = {
    top: [[0.5, 0.16], [0.5, 0], [0, -15]],
    right: [[0.84, 0.5], [1, 0.5], [20, 0]],
    bottom: [[0.5, 0.84], [0.5, 1], [0, 15]],
    left: [[0.16, 0.5], [0, 0.5], [-20, 15]],
    'top-right': [[0.84, 0.16], [1, 0], [20, -15]],
    'bottom-right': [[0.84, 0.84], [1, 1], [20, 15]],
    'bottom-left': [[0.16, 0.84], [0, 1], [-20, 15]],
    'top-left': [[0.16, 0.16], [0, 0], [-20, -15]],
};

describe('Ken Burns (Animista)', () => {
    it('follows the CSS transform of every variant through the whole move', () => {
        const el = image();
        const base = getElementBaseStateRef(el);
        Object.entries(ANIMISTA).forEach(([pos, [from, to, t]]) => {
            [0, 0.3, 0.5, 0.8, 1].forEach((p) => {
                const pose = kenBurnsPose(base, el, pos, p);
                const [cx, cy] = cssCentre(from, to, t, p);
                // The layer's x/y is its centre, in banner coordinates (box top-left at 0,0).
                expect(pose.x).toBeCloseTo(cx, 6);
                expect(pose.y).toBeCloseTo(cy, 6);
                expect(pose.scaleX).toBeCloseTo(1 + 0.25 * p, 6);
            });
        });
    });

    it('starts at rest, ends pushed in 1.25x, with ease-out baked into linear steps', () => {
        const frames = animistaKeyframes('kenburns-top-left', image(), 5, 1);
        expect(frames[0]).toMatchObject({ time: 1, x: 150, y: 125, scaleX: 1, scaleY: 1 });
        const last = frames[frames.length - 1];
        expect(last.time).toBeCloseTo(6, 6);
        expect(last.scaleX).toBeCloseTo(1.25, 6);
        expect(last.x).toBeCloseTo(162.5, 6);
        expect(last.y).toBeCloseTo(137.5, 6);
        expect(frames.every((f) => f.easing === 'none')).toBe(true);
        // CSS ease-out: well past half the zoom at half time.
        const mid = frames[frames.length >> 1];
        expect(mid.time).toBeCloseTo(3.5, 6);
        expect((mid.scaleX ?? 1) - 1).toBeGreaterThan(0.25 * 0.6);
        // A picked easing reshapes the curve instead of being stamped on each step.
        const linear = ANIMISTA_ANIMATIONS['kenburns-top-left'].frames(getElementBaseStateRef(image()), 5, 1, image(), 'none');
        expect(linear[linear.length >> 1].scaleX).toBeCloseTo(1.125, 6);
        expect(linear.every((f) => f.easing === 'none')).toBe(true);
    });

    it('defaults to Animista pacing: 5s, once, then holds the last frame', () => {
        const def = ANIMISTA_ANIMATIONS['kenburns-right'];
        expect(def).toMatchObject({ defaultDuration: 5, defaultPlays: 1, loop: true });
        const el = image({ animation: 'kenburns-right', animationLoop: true, animationDuration: 5, animationLoopCount: 1, enterEasing: 'power1.inOut' });
        const frames = getElementKeyframes(el, 15);
        const last = frames[frames.length - 1];
        expect(last.time).toBeCloseTo(5, 6);
        expect(last.scaleX).toBeCloseTo(1.25, 6);
        expect(frames.every((f) => f.easing === 'none')).toBe(true);
    });

    it('respects the layer rotation and existing scale', () => {
        const el = image({ rotation: 90, scaleX: 2, scaleY: 2 });
        const base = getElementBaseStateRef(el);
        const pose = kenBurnsPose(base, el, 'right', 1);
        // Pushing in toward the right edge moves the centre 50px left
        // (0.25 · −0.5 · 600 + 1.25 · 20); turned 90° that is 50px up.
        expect(pose.x).toBeCloseTo(150, 6);
        expect(pose.y).toBeCloseTo(75, 6);
        expect(pose.scaleX).toBeCloseTo(2.5, 6);
    });
});

describe('loop presets on `animation`', () => {
    it('play exactly their loop count (not an extra entrance play first)', () => {
        const el = image({ animation: 'swing', animationLoop: true, animationDuration: 1, animationLoopCount: 2 });
        const frames = getElementKeyframes(el, 10);
        // Two 1s cycles: the last frame lands inside the second second.
        expect(Math.max(...frames.map((f) => f.time))).toBeLessThan(2);
        expect(Math.max(...frames.map((f) => f.time))).toBeGreaterThan(1);
    });
});
