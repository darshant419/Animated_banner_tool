import { describe, it, expect } from 'vitest';
import { getElementKeyframes, loopTurnPerPlay } from './keyframes';
import { buildElementAnimationCss } from './bannerExport';
import { getElementBaseState } from './keyframes';
import type { AnimationKeyframe, DesignElement } from '../store/designStore';

const wheel = (overrides: Partial<DesignElement> = {}): DesignElement => ({
    id: 'wheel',
    type: 'rect',
    x: 100,
    y: 50,
    width: 80,
    height: 80,
    fill: '#ff8800',
    ...overrides,
});

const rotations = (frames: AnimationKeyframe[]) =>
    frames.filter((f) => typeof f.rotation === 'number').map((f) => [f.time, f.rotation as number] as const);

/** Every step keeps turning the same way: never back the other way. */
const expectOneWay = (frames: AnimationKeyframe[], sign: 1 | -1) => {
    const r = rotations(frames);
    for (let i = 1; i < r.length; i++) {
        expect(Math.sign(r[i][1] - r[i - 1][1]) * sign).toBeGreaterThanOrEqual(0);
    }
};

describe('spin loop presets', () => {
    it('clockwise: one full turn per play, carried on from play to play at a constant speed', () => {
        const frames = getElementKeyframes(wheel({ animation: 'spin-cw', animationLoop: true, animationDuration: 2 }), 6);
        expect(rotations(frames)).toEqual([[0, 0], [2, 360], [4, 720], [6, 1080]]);
        expect(frames.every((f) => f.easing === 'none')).toBe(true);
        expectOneWay(frames, 1);
    });

    it('anti-clockwise turns the other way and never back', () => {
        const frames = getElementKeyframes(wheel({ animation: 'spin-ccw', animationLoop: true, animationDuration: 1.5, rotation: 30 }), 6);
        expect(rotations(frames)).toEqual([[0, 30], [1.5, -330], [3, -690], [4.5, -1050], [6, -1410]]);
        expectOneWay(frames, -1);
    });

    it('"Continuous 360° Spin" turns clockwise', () => {
        const frames = getElementKeyframes(wheel({ animation: 'spin', animationLoop: true, animationDuration: 3 }), 6);
        expect(rotations(frames)).toEqual([[0, 0], [3, 360], [6, 720]]);
    });

    it('stays linear even when the shared entrance easing is set', () => {
        const frames = getElementKeyframes(
            wheel({ animation: 'spin-cw', animationLoop: true, animationDuration: 2, enterEasing: 'power2.out' }),
            4,
        );
        expect(frames.every((f) => f.easing === 'none')).toBe(true);
    });

    it('a finite loop stops after its plays, a whole number of turns on', () => {
        const frames = getElementKeyframes(
            wheel({ animation: 'spin-cw', animationLoop: true, animationDuration: 1, animationLoopCount: 2 }),
            10,
        );
        expect(rotations(frames)).toEqual([[0, 0], [1, 360], [2, 720]]);
    });

    it('a looped timed block spins the same way', () => {
        const frames = getElementKeyframes(
            wheel({ animations: [{ id: 'b1', preset: 'spin-ccw', start: 1, duration: 2, loop: true, ease: 'power1.inOut' }] }),
            7,
        );
        expect(rotations(frames)).toEqual([[1, 0], [3, -360], [5, -720], [7, -1080]]);
        expect(frames.every((f) => f.easing === 'none')).toBe(true);
    });

    it('exports a CSS spin that keeps turning one way', () => {
        const el = wheel({ animation: 'spin-cw', animationLoop: true, animationDuration: 2 });
        const css = buildElementAnimationCss({
            id: 'el-wheel',
            frames: getElementKeyframes(el, 6),
            base: getElementBaseState(el),
            elX: el.x,
            elY: el.y,
            totalDuration: 6,
        })!.css.join('\n');
        const angles = [...css.matchAll(/rotate\((-?[\d.]+)deg\)/g)].map((m) => Number(m[1]));
        expect(angles).toEqual([0, 360, 720, 1080]);
        expect(css).not.toContain('animation-timing-function');
    });
});

describe('loopTurnPerPlay', () => {
    it('is the whole turns a pattern gains, and 0 for swings and wobbles', () => {
        const at = (time: number, rotation?: number): AnimationKeyframe => ({ id: String(time), time, easing: 'none', rotation });
        expect(loopTurnPerPlay([at(0, 0), at(1, 360)])).toBe(360);
        expect(loopTurnPerPlay([at(0, 10), at(1, -710)])).toBe(-720);
        expect(loopTurnPerPlay([at(0, 0), at(0.5, 12), at(1, 0)])).toBe(0);
        expect(loopTurnPerPlay([at(0, 0), at(1, 90)])).toBe(0);
        expect(loopTurnPerPlay([at(0), at(1)])).toBe(0);
    });
});
