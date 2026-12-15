import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { buildTrackModel } from '../components/Timeline/trackModel';
import { getElementAnimationSegments, getElementBaseState, getElementKeyframes, pinAnimationStart, samplePoseAt } from './keyframes';

const rect = (extra: Partial<DesignElement> = {}): DesignElement =>
    ({ id: 'r', type: 'rect', x: 100, y: 80, width: 40, height: 40, fill: '#f00', ...extra }) as DesignElement;
const seg = (el: DesignElement, id: string) => getElementAnimationSegments(el, 10).find((s) => s.id === id);
const opacityAt = (el: DesignElement, t: number) => samplePoseAt(getElementKeyframes(el, 10), t, getElementBaseState(el)).opacity;

describe('animations pinned to the playhead', () => {
    it('starts an entrance at the pinned second', () => {
        const el = rect({ enterAnimation: 'fade-in', enterDelay: 0.5 });
        const { patch, start } = pinAnimationStart(el, 'in', 4);
        expect(patch).toEqual({ enterDelay: 4 });
        expect(start).toBe(4);
        expect(seg({ ...el, ...patch }, 'enter')!.start).toBe(4);
    });

    it('starts a loop at the pinned second, or right after the entrance if that is later', () => {
        const still = rect({ animation: 'swing', animationLoop: true, animationDuration: 1, animationLoopCount: 1 });
        const pinned = { ...still, ...pinAnimationStart(still, 'loop', 4).patch };
        expect(pinned.animationDelay).toBe(4);
        expect(Math.min(...getElementKeyframes(pinned, 10).map((f) => f.time))).toBeCloseTo(4, 6);

        const entered = { ...still, enterAnimation: 'fade-in', enterDelay: 2, animationDuration: 1 };
        const enterEnd = Math.max(...getElementKeyframes({ ...entered, animation: undefined, animationLoop: false }, 10).map((f) => f.time));
        const late = pinAnimationStart(entered, 'loop', 4);
        expect(late.start).toBeCloseTo(4, 6);
        expect(late.patch.animationDelay).toBeCloseTo(4 - enterEnd, 2);
        const early = pinAnimationStart(entered, 'loop', 1);
        expect(early.patch.animationDelay).toBe(0);
        expect(early.start).toBeCloseTo(enterEnd, 2);
    });

    it('starts an exit at the pinned second', () => {
        const el = rect({ enterAnimation: 'fade-in', enterDelay: 1, exitAnimation: 'fade-out', exitDelay: 0.2 });
        const pinned = { ...el, ...pinAnimationStart(el, 'out', 6).patch };
        expect(seg(pinned, 'exit')!.start).toBeCloseTo(6, 2);
        expect(opacityAt(pinned, 5.9)).toBeCloseTo(100, 6);
        expect(opacityAt(pinned, 9)).toBeCloseTo(0, 6);
    });

    it('starts a text effect at the pinned second', () => {
        expect(pinAnimationStart(rect({ type: 'text' }), 'text', 3.456).patch).toEqual({ textAnimationDelay: 3.46 });
    });
});

describe('show a layer from a set time (showAt)', () => {
    it('hides a still layer until then and cuts it in', () => {
        const el = rect({ showAt: 4 });
        expect(opacityAt(el, 0)).toBe(0);
        expect(opacityAt(el, 3.95)).toBe(0);
        expect(opacityAt(el, 4)).toBe(100);
        expect(opacityAt(el, 9)).toBe(100);
        expect(buildTrackModel(el, 10).lifeStart).toBe(4);
        // Without it the layer is on screen from the start.
        expect(opacityAt(rect(), 0)).toBe(100);
    });

    it('cuts in mid-motion where its keyframes have it', () => {
        const el = rect({
            showAt: 2,
            anim: { keyframes: [{ id: 'a', time: 0, x: 0, easing: 'none' }, { id: 'b', time: 4, x: 200, easing: 'none' }] },
        });
        const frames = getElementKeyframes(el, 10);
        const base = getElementBaseState(el);
        expect(samplePoseAt(frames, 1, base).opacity).toBe(0);
        expect(samplePoseAt(frames, 2, base)).toMatchObject({ opacity: 100, x: 100 });
        expect(samplePoseAt(frames, 3, base).x).toBeCloseTo(150, 6);
    });

    it('leaves layers with an entrance to their entrance', () => {
        const el = rect({ showAt: 4, enterAnimation: 'fade-in', enterDelay: 1 });
        expect(opacityAt(el, 2)).toBe(100);
        expect(buildTrackModel(el, 10).lifeStart).toBe(1);
    });
});
