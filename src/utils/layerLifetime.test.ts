import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { buildTrackModel } from '../components/Timeline/trackModel';
import { getElementAnimationSegments, getElementBaseState, getElementKeyframes, samplePoseAt } from './keyframes';
import { canSetStart, layerEndPatch, layerStartPatch } from './layerLifetime';
import { shiftElementTiming } from './layerGroups';

const rect = (extra: Partial<DesignElement> = {}): DesignElement =>
    ({ id: 'r', type: 'rect', x: 100, y: 80, width: 40, height: 40, fill: '#f00', ...extra }) as DesignElement;
const poseAt = (el: DesignElement, t: number) => samplePoseAt(getElementKeyframes(el, 10), t, getElementBaseState(el));

describe('hideAt: a layer disappears at a chosen second', () => {
    it('cuts a still layer out at that time', () => {
        const el = rect({ hideAt: 3 });
        expect(poseAt(el, 0).opacity).toBe(100);
        expect(poseAt(el, 2.99).opacity).toBe(100);
        expect(poseAt(el, 3).opacity).toBe(0);
        expect(poseAt(el, 9).opacity).toBe(0);
    });

    it('shows a layer only between showAt and hideAt', () => {
        const el = rect({ showAt: 2, hideAt: 5 });
        expect(poseAt(el, 1.9).opacity).toBe(0);
        expect(poseAt(el, 2).opacity).toBe(100);
        expect(poseAt(el, 4.9).opacity).toBe(100);
        expect(poseAt(el, 5.2).opacity).toBe(0);
        const model = buildTrackModel(el, 10);
        expect([model.lifeStart, model.lifeEnd]).toEqual([2, 5]);
    });

    it('keeps the motion running into the cut on its own curve', () => {
        const moving = rect({
            anim: { keyframes: [
                { id: 'a', time: 0, x: 0, easing: 'power1.inOut' },
                { id: 'b', time: 4, x: 400, easing: 'power3.inOut' },
            ] },
        } as Partial<DesignElement>);
        const cut = { ...moving, hideAt: 2.5 };
        for (const t of [0.5, 1, 1.7, 2.2, 2.49]) {
            expect(Math.abs(poseAt(cut, t).x - poseAt(moving, t).x)).toBeLessThan(1);
            expect(poseAt(cut, t).opacity).toBe(100);
        }
        expect(poseAt(cut, 2.6).opacity).toBe(0);
    });

    it('cuts an entrance layer after its entrance and leaves the entrance alone', () => {
        const el = rect({ enterAnimation: 'fade-in', enterDelay: 1, hideAt: 6 });
        const plain = rect({ enterAnimation: 'fade-in', enterDelay: 1 });
        expect(poseAt(el, 1.2).opacity).toBeCloseTo(poseAt(plain, 1.2).opacity, 0);
        expect(poseAt(el, 5).opacity).toBe(100);
        expect(poseAt(el, 6.5).opacity).toBe(0);
    });

    it('ignores a cut that comes before the layer appears', () => {
        const el = rect({ showAt: 4, hideAt: 3 });
        expect(poseAt(el, 5).opacity).toBe(100);
    });
});

describe('dragging the ends of a layer', () => {
    it('sets the start of a layer without an entrance', () => {
        expect(canSetStart(rect())).toBe(true);
        expect(canSetStart(rect({ enterAnimation: 'fade-in' }))).toBe(false);
        expect(layerStartPatch(2.345)).toEqual({ showAt: 2.35 });
        expect(layerStartPatch(0)).toEqual({ showAt: undefined });
    });

    it('cuts a layer without an exit, and drops the cut at the banner end', () => {
        expect(layerEndPatch(rect(), 7, 10)).toEqual({ hideAt: 7 });
        expect(layerEndPatch(rect({ hideAt: 7 }), 10, 10)).toEqual({ hideAt: undefined });
    });

    it('moves the exit of a layer that has one, so it has left by then', () => {
        const el = rect({ enterAnimation: 'fade-in', exitAnimation: 'fade-out', exitDelay: 1 });
        const patch = layerEndPatch(el, 8, 10);
        expect(patch.hideAt).toBeUndefined();
        const exit = getElementAnimationSegments({ ...el, ...patch }, 10).find((s) => s.id === 'exit')!;
        expect(exit.end).toBeCloseTo(8, 2);
    });

    it('moves the start and the cut with the layer', () => {
        expect(shiftElementTiming(rect({ showAt: 2, hideAt: 5 }), 1.5)).toMatchObject({ showAt: 3.5, hideAt: 6.5 });
        expect(shiftElementTiming(rect({ showAt: 1, hideAt: 4 }), -1)).toMatchObject({ showAt: undefined, hideAt: 3 });
    });
});
