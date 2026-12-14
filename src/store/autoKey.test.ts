import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nearestAngle, planAutoKeyMotion, useDesignStore, type DesignElement } from './designStore';
import { getElementPoseAt } from '../utils/keyframes';

const box = (overrides: Partial<DesignElement> = {}): DesignElement => ({
    id: 'el-1',
    type: 'rect',
    x: 50,
    y: 100,
    width: 40,
    height: 40,
    ...overrides,
});

const store = () => useDesignStore.getState();
const el = () => store().elements[0];
const times = () => el().anim!.keyframes.map((k) => k.time);
const poseAt = (t: number) => getElementPoseAt(el(), t, store().totalDuration);

/** Moves the playhead the way the timeline does after a pause at `from`. */
const goTo = (t: number) => store().setPlayheadTime(t, store().playheadTime);

describe('auto-key recording', () => {
    beforeEach(() => {
        store().reset();
        store().setTotalDuration(10);
        store().addElement(box());
        store().setAutoKeyframe(true);
    });

    it('records the five-frame scenario: move, hold, move + rotate, hold, spin, hold', () => {
        // Frame 1 (0 → 1s): move x 50 → 150.
        goTo(1);
        store().recordCanvasKeyframe('el-1', { x: 150, y: 100 }, undefined, { nearestRotation: true });
        // Frame 2 (1 → 2s): static. Frame 3 (2 → 3s): move and rotate.
        goTo(2);
        goTo(3);
        store().recordCanvasKeyframe('el-1', { x: 250, y: 60 }, undefined, { nearestRotation: true });
        store().recordCanvasKeyframe('el-1', { rotation: 30 }, undefined, { nearestRotation: true });
        // Frame 4 (4 → 5s): one full turn. Frame 5: static.
        goTo(4);
        goTo(5);
        store().recordCanvasKeyframe('el-1', { rotation: poseAt(5).rotation + 360 });

        expect(times()).toEqual([0, 1, 2, 3, 4, 5]);
        // Frame 2 stays still.
        expect(poseAt(1.5)).toMatchObject({ x: 150, y: 100, rotation: 0 });
        expect(poseAt(2)).toMatchObject({ x: 150, y: 100 });
        // Frame 3 moves and rotates.
        const mid3 = poseAt(2.5);
        expect(mid3.x).toBeGreaterThan(150);
        expect(mid3.x).toBeLessThan(250);
        expect(poseAt(3)).toMatchObject({ x: 250, y: 60, rotation: 30 });
        // Stays there until the spin starts.
        expect(poseAt(3.6)).toMatchObject({ x: 250, y: 60, rotation: 30 });
        // Frame 4 spins a whole turn and stops.
        expect(poseAt(4.5).rotation).toBeGreaterThan(30);
        expect(poseAt(5)).toMatchObject({ x: 250, rotation: 390 });
        // Frame 5 stays still.
        expect(poseAt(8)).toMatchObject({ x: 250, y: 60, rotation: 390 });
    });

    it('jumping straight from the last keyframe animates the whole way, with no hold', () => {
        goTo(1);
        store().recordCanvasKeyframe('el-1', { x: 150 });
        goTo(3);
        store().recordCanvasKeyframe('el-1', { x: 250 });

        expect(times()).toEqual([0, 1, 3]);
        expect(poseAt(2).x).toBeGreaterThan(150);
    });

    it('holds from the start when the first move is recorded after parking past 0s', () => {
        goTo(2);
        goTo(3);
        store().recordCanvasKeyframe('el-1', { x: 200 });

        expect(times()).toEqual([0, 2, 3]);
        expect(poseAt(1.5).x).toBe(50);
    });

    it('adds no hold when auto-key is off, or for the "+ Keyframe" button', () => {
        goTo(1);
        goTo(2);
        store().recordCanvasKeyframe('el-1', { x: 150 }, undefined, { motionFrom: null });
        expect(times()).toEqual([0, 2]);

        store().setAutoKeyframe(false);
        goTo(3);
        goTo(4);
        store().recordCanvasKeyframe('el-1', { x: 250 });
        expect(times()).toEqual([0, 2, 4]);
    });

    it('a canvas rotate past a full turn keeps turning instead of unwinding', () => {
        goTo(1);
        store().recordCanvasKeyframe('el-1', { rotation: 350 });
        goTo(2);
        // The transformer reports 350° + 20° as 10°.
        store().recordCanvasKeyframe('el-1', { rotation: 10 }, undefined, { nearestRotation: true });
        expect(el().anim!.keyframes.at(-1)!.rotation).toBe(370);
        expect(nearestAngle(-170, 170)).toBe(190);
        expect(nearestAngle(30, 30)).toBe(30);
    });

    it('editing at a keyframe changes it in place and adds nothing', () => {
        goTo(1);
        store().recordCanvasKeyframe('el-1', { x: 150 });
        goTo(2);
        goTo(1);
        expect(planAutoKeyMotion(el(), 1, store().autoKeyFrom)).toBeNull();
        store().recordCanvasKeyframe('el-1', { x: 170 });
        expect(times()).toEqual([0, 1]);
        expect(el().anim!.keyframes[1].x).toBe(170);
    });

    it('planAutoKeyMotion reports where the recorded motion starts', () => {
        goTo(1);
        store().recordCanvasKeyframe('el-1', { x: 150 });
        expect(planAutoKeyMotion(el(), 3, 2)).toEqual({ start: 2, hold: true });
        expect(planAutoKeyMotion(el(), 3, 1)).toEqual({ start: 1, hold: false });
        expect(planAutoKeyMotion(el(), 3, 0.5)).toEqual({ start: 1, hold: false });
        expect(planAutoKeyMotion(el(), 3)).toEqual({ start: 1, hold: false });
        expect(planAutoKeyMotion(el(), 0)).toBeNull();
    });
});

describe('auto-key motion start (playhead tracking)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
        store().reset();
        store().setTotalDuration(10);
    });
    afterEach(() => vi.useRealTimers());

    it('starts at the old playhead after a pause, and treats quick steps as one move', () => {
        store().setPlayheadTime(1);
        vi.advanceTimersByTime(2000);
        store().setPlayheadTime(2);
        expect(store().autoKeyFrom).toBe(1);

        vi.advanceTimersByTime(2000);
        // Arrow-key steps in quick succession.
        store().setPlayheadTime(2.1);
        vi.advanceTimersByTime(100);
        store().setPlayheadTime(2.2);
        vi.advanceTimersByTime(100);
        store().setPlayheadTime(2.3);
        expect(store().autoKeyFrom).toBe(2);
    });

    it('uses the start a scrub passes in', () => {
        store().setPlayheadTime(4, 1.5);
        expect(store().autoKeyFrom).toBe(1.5);
    });
});
