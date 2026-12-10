import { describe, it, expect } from 'vitest';
import {
    easingLabel,
    getElementBaseState,
    presetToKeyframes,
    getElementKeyframes,
    getElementAnimationSegments,
    elementEndTime,
    suggestedDuration,
    getElementTransformOffset,
    getElementPoseAt,
    samplePoseAt,
} from './keyframes';
import type { DesignElement } from '../store/designStore';

const makeElement = (overrides: Partial<DesignElement> = {}): DesignElement => ({
    id: 'el-1',
    type: 'text',
    x: 100,
    y: 80,
    width: 200,
    height: 60,
    ...overrides,
});

describe('easingLabel', () => {
    it('returns a human label for known easings', () => {
        expect(easingLabel('power2.out')).toBe('Smooth Out');
        expect(easingLabel('linear')).toBe('Linear');
    });

    it('falls back to the raw id for unknown easings', () => {
        expect(easingLabel('not-a-real-easing')).toBe('not-a-real-easing');
    });
});

describe('getElementBaseState', () => {
    it('uses element x/y and sensible defaults', () => {
        const base = getElementBaseState(makeElement({ opacity: 50 }));
        expect(base).toMatchObject({ x: 100, y: 80, opacity: 50, rotation: 0, scaleX: 1, scaleY: 1 });
    });

    it('defaults opacity to 100 when unset', () => {
        expect(getElementBaseState(makeElement()).opacity).toBe(100);
    });
});

describe('getElementTransformOffset', () => {
    it('keeps ISI tray coordinates at their direct overlay position', () => {
        expect(getElementTransformOffset(makeElement({
            type: 'isiScroll',
            width: 300,
            height: 88,
        }))).toEqual({ offsetX: 0, offsetY: 0 });
    });

    it('uses the transform origin for regular canvas elements', () => {
        expect(getElementTransformOffset(makeElement({ width: 200, height: 60 })))
            .toEqual({ offsetX: 100, offsetY: 30 });
    });

    it('uses the text canvas default height when no height is set', () => {
        expect(getElementTransformOffset(makeElement({ width: 200, height: undefined })))
            .toEqual({ offsetX: 100, offsetY: 30 });
    });
});

describe('presetToKeyframes', () => {
    it('returns an empty list for "none"', () => {
        expect(presetToKeyframes(makeElement({ animation: 'none' }))).toEqual([]);
    });

    it('creates an enter animation starting off-screen for slideInLeft', () => {
        const el = makeElement({ animation: 'slideInLeft', animationDuration: 1 });
        const frames = presetToKeyframes(el);
        expect(frames).toHaveLength(2);
        expect(frames[0].x).toBe(100 - 150);
        expect(frames[0].opacity).toBe(0);
        expect(frames[1].x).toBe(100);
        expect(frames[1].opacity).toBe(100);
        expect(frames[1].time).toBeCloseTo(1);
    });

    it('respects delay for fadeIn', () => {
        const el = makeElement({ animation: 'fadeIn', animationDuration: 1, animationDelay: 0.5 });
        const frames = presetToKeyframes(el);
        expect(frames[0].time).toBe(0.5);
        expect(frames[1].time).toBeCloseTo(1.5);
    });

    it('fades out to opacity 0 for fadeOut', () => {
        const frames = presetToKeyframes(makeElement({ animation: 'fadeOut', animationDuration: 1 }));
        expect(frames[0].opacity).toBe(100);
        expect(frames[1].opacity).toBe(0);
    });

    it('loops fadeInOut back to a hidden state', () => {
        const frames = presetToKeyframes(makeElement({ animation: 'fadeInOut', animationDuration: 1 }));
        expect(frames.length).toBeGreaterThan(2);
        expect(frames[frames.length - 1].opacity).toBe(100);
    });
});

describe('getElementKeyframes', () => {
    it('prefers explicit keyframes over the legacy preset', () => {
        const explicit = [
            { id: 'k1', time: 0, easing: 'power1.inOut', x: 0 },
            { id: 'k2', time: 1, easing: 'power1.inOut', x: 100 },
        ];
        const el = makeElement({
            animation: 'slideInLeft',
            anim: { keyframes: explicit },
        });
        expect(getElementKeyframes(el)).toEqual(explicit);
    });

    it('derives keyframes from the preset when no explicit keyframes exist', () => {
        const el = makeElement({ animation: 'zoomIn', animationDuration: 1 });
        const frames = getElementKeyframes(el);
        expect(frames[0].scaleX).toBe(0.1);
    });
});

describe('single animation model', () => {
    it('uses the preset animation keyframes', () => {
        const el = makeElement({ animation: 'slideInLeft', animationDuration: 1 });
        const frames = getElementKeyframes(el);
        // starts hidden off-screen, ends at resting state
        expect(frames[0].opacity).toBe(0);
        expect(frames[0].x).toBe(100 - 150);
        expect(frames.some((f) => f.time === 1 && f.x === 100)).toBe(true);
    });

    it('leaves manual keyframes unchanged', () => {
        const el = makeElement({
            animation: 'fadeIn',
            animationDuration: 1,
            anim: {
                keyframes: [
                    { id: 'k1', time: 0, easing: 'power1.inOut', opacity: 0 },
                    { id: 'k2', time: 1, easing: 'power1.inOut', opacity: 100 },
                ],
            },
        });
        const frames = getElementKeyframes(el);
        expect(frames).toHaveLength(2);
        expect(frames.map((f) => f.time)).toEqual([0, 1]);
    });

    it('returns an empty list for "none"', () => {
        expect(getElementKeyframes(makeElement({ animation: 'none' }))).toEqual([]);
    });
});

describe('animation segments', () => {
    it('produces a single segment for the preset animation', () => {
        const el = makeElement({ animation: 'fadeIn', animationDuration: 1 });
        const segs = getElementAnimationSegments(el);
        expect(segs).toHaveLength(1);
        expect(segs[0].id).toBe('main');
        expect(segs[0].start).toBe(0);
        expect(segs[0].end).toBeCloseTo(1);
    });

    it('returns no segments for unanimated elements', () => {
        expect(getElementAnimationSegments(makeElement({ animation: 'none' }))).toEqual([]);
    });
});

describe('keyframes between an entrance and an exit preset', () => {
    const el = makeElement({
        enterAnimation: 'slideInLeft',
        animationDuration: 1,
        exitAnimation: 'slideOutRight',
        anim: {
            keyframes: [
                { id: 'k1', time: 0, easing: 'power1.inOut', x: 100, y: 80, scaleX: 1, scaleY: 1 },
                { id: 'k2', time: 2, easing: 'power1.inOut', x: 160, y: 120, scaleX: 2, scaleY: 2 },
            ],
        },
    });

    it('plays the entrance, then the keyframes, then the exit', () => {
        const frames = getElementKeyframes(el);
        expect(frames.map((f) => f.time)).toEqual([0, 1, 1, 3, 3, 4]);
        expect(frames[0]).toMatchObject({ x: -50, opacity: 0 });
    });

    it('starts the exit where the last keyframe left the element, not at its resting state', () => {
        const frames = getElementKeyframes(el);
        expect(frames[4]).toMatchObject({ time: 3, x: 160, y: 120, scaleX: 2, scaleY: 2, opacity: 100 });
        expect(frames[5]).toMatchObject({ time: 4, x: 310, y: 120, scaleX: 2, scaleY: 2, opacity: 0 });
    });

    it('lands the entrance on the opening keyframe', () => {
        const scaledStart = makeElement({
            enterAnimation: 'slideInLeft',
            animationDuration: 1,
            anim: { keyframes: [{ id: 'k1', time: 0, easing: 'power1.inOut', scaleX: 1.5, scaleY: 1.5 }] },
        });
        const frames = getElementKeyframes(scaledStart);
        expect(frames[1]).toMatchObject({ time: 1, x: 100, scaleX: 1.5, scaleY: 1.5 });
    });

    it('draws the exit segment after the last keyframe', () => {
        const exit = getElementAnimationSegments(el).find((s) => s.id === 'exit');
        expect(exit).toMatchObject({ start: 3, end: 4 });
    });
});

describe('elementEndTime', () => {
    it('returns 0 for unanimated elements', () => {
        expect(elementEndTime(makeElement({ animation: 'none' }))).toBe(0);
    });

    it('returns the max keyframe time', () => {
        const el = makeElement({
            anim: {
                keyframes: [
                    { id: 'k1', time: 0, easing: 'linear' },
                    { id: 'k2', time: 3.5, easing: 'linear' },
                ],
            },
        });
        expect(elementEndTime(el)).toBe(3.5);
    });
});

describe('suggestedDuration', () => {
    it('never returns less than 3 seconds', () => {
        expect(suggestedDuration([])).toBe(3);
        expect(suggestedDuration([makeElement({ animation: 'none' })])).toBe(3);
    });

    it('rounds the max end time up to the nearest 0.5', () => {
        const el = makeElement({
            anim: { keyframes: [{ id: 'k1', time: 4.2, easing: 'linear' }] },
        });
        expect(suggestedDuration([el])).toBe(4.5);
    });
});

describe('animation synchronization contract', () => {
    it('keeps explicit zero entrance delays ahead of legacy animationDelay', () => {
        const el = makeElement({
            enterAnimation: 'fade-in',
            enterDelay: 0,
            animationDelay: 2,
            animationDuration: 1,
        });

        const frames = getElementKeyframes(el);
        const segments = getElementAnimationSegments(el);

        expect(frames[0].time).toBe(0);
        expect(segments[0].start).toBe(0);
    });

describe('endBehavior', () => {
    const entering = { enterAnimation: 'fade-in', animationDuration: 1 };

    it('keeps the element visible for the rest of the banner by default', () => {
        const frames = getElementKeyframes(makeElement(entering), 5);

        // The last frame is the resting state, and no fade-out is appended.
        expect(frames[frames.length - 1].opacity).toBe(100);
        expect(frames[frames.length - 1].time).toBeLessThan(5);
    });

    it('stays visible when endBehavior is explicitly "stay"', () => {
        const frames = getElementKeyframes(makeElement({ ...entering, endBehavior: 'stay' }), 5);
        expect(frames[frames.length - 1].opacity).toBe(100);
        expect(frames[frames.length - 1].time).toBeLessThan(5);
    });

    it('fades out at the end of the banner when endBehavior is "hide"', () => {
        const frames = getElementKeyframes(makeElement({ ...entering, endBehavior: 'hide' }), 5);

        const last = frames[frames.length - 1];
        expect(last.time).toBe(5);
        expect(last.opacity).toBe(0);
    });

    it('uses the chosen exit easing for the auto fade-out', () => {
        const frames = getElementKeyframes(
            makeElement({ ...entering, endBehavior: 'hide', exitEasing: 'power2.in' }),
            4,
        );
        expect(frames[frames.length - 1].easing).toBe('power2.in');
    });

    it('does not auto fade-out when an explicit exit preset already exists', () => {
        const frames = getElementKeyframes(
            makeElement({ ...entering, endBehavior: 'hide', exitAnimation: 'fade-out' }),
            5,
        );
        // The exit preset owns the disappearance; no extra appended fade is added.
        expect(frames.filter((f) => f.time === 5)).toHaveLength(0);
    });

    it('fades out over a short window at the end of the banner, not from the entrance on', () => {
        const frames = getElementKeyframes(makeElement({ ...entering, endBehavior: 'hide' }), 10);

        // The entrance finishes at 1s; the element then STAYS visible and only
        // fades during the last second of the 10s banner.
        const fadeStart = frames.find((f) => f.time === 9);
        expect(fadeStart).toBeDefined();
        expect(fadeStart!.opacity).toBe(100);
        expect(frames[frames.length - 1].time).toBe(10);
        expect(frames[frames.length - 1].opacity).toBe(0);
    });

    it('honors endBehavior "hide" on layers with manual keyframes', () => {
        const frames = getElementKeyframes(
            makeElement({
                anim: {
                    keyframes: [
                        { id: 'k1', time: 0, easing: 'linear', opacity: 0 },
                        { id: 'k2', time: 1, easing: 'linear', opacity: 100 },
                    ],
                },
                endBehavior: 'hide',
            }),
            5,
        );

        // The authored frames survive and the element still leaves at the end.
        expect(frames.some((f) => f.id === 'k1')).toBe(true);
        expect(frames[frames.length - 1].time).toBe(5);
        expect(frames[frames.length - 1].opacity).toBe(0);
    });

    it('appends an exit preset after manual keyframes', () => {
        const frames = getElementKeyframes(
            makeElement({
                anim: {
                    keyframes: [
                        { id: 'k1', time: 0, easing: 'linear', opacity: 100 },
                        { id: 'k2', time: 2, easing: 'linear', opacity: 100 },
                    ],
                },
                exitAnimation: 'fade-out',
            }),
            6,
        );

        // The exit starts when the authored keyframes end (2s) and lasts 1s.
        expect(frames[frames.length - 1].time).toBeCloseTo(3);
        expect(frames[frames.length - 1].opacity).toBe(0);
    });

    it('keeps frames sorted when a looped timed block runs into the end-fade', () => {
        const frames = getElementKeyframes(
            makeElement({
                endBehavior: 'hide',
                animations: [{ id: 'b1', preset: 'fadeIn', start: 0, duration: 1, loop: true }],
            }),
            3,
        );

        const times = frames.map((f) => f.time);
        expect(times).toEqual([...times].sort((a, b) => a - b));
        // The block repeats until the banner ends, where it becomes the
        // terminal (hidden) frame instead of colliding with the end-fade.
        expect(times[times.length - 1]).toBe(3);
        expect(frames[frames.length - 1].opacity).toBe(0);
    });

    it('shows the automatic end-fade as a Disappear segment on the timeline', () => {
        const segments = getElementAnimationSegments(
            makeElement({ ...entering, endBehavior: 'hide' }),
            10,
        );

        const hide = segments.find((s) => s.id === 'hide');
        expect(hide).toMatchObject({ start: 9, end: 10, label: 'Disappear' });
        expect(segments.some((s) => s.id === 'exit')).toBe(false);
    });

    it('does not show an end-fade segment when an exit preset owns the disappearance', () => {
        const segments = getElementAnimationSegments(
            makeElement({ ...entering, endBehavior: 'hide', exitAnimation: 'fade-out' }),
            10,
        );

        expect(segments.some((s) => s.id === 'exit')).toBe(true);
        expect(segments.some((s) => s.id === 'hide')).toBe(false);
    });
});

});

describe('samplePoseAt / getElementPoseAt', () => {
    const base = { x: 0, y: 0, opacity: 100, rotation: 0, scaleX: 1, scaleY: 1, blur: 0, transformOrigin: '50% 50%' };

    it('holds the first frame before it, interpolates between frames and holds the last one', () => {
        const frames = [
            { id: 'a', time: 1, x: 0, easing: 'none' },
            { id: 'b', time: 3, x: 100, easing: 'none' },
        ];
        expect(samplePoseAt(frames, 0, base).x).toBe(0);
        expect(samplePoseAt(frames, 2, base).x).toBeCloseTo(50);
        expect(samplePoseAt(frames, 5, base).x).toBe(100);
    });

    it('holds channels a frame leaves unset', () => {
        const frames = [
            { id: 'a', time: 0, x: 0, opacity: 0, easing: 'none' },
            { id: 'b', time: 1, opacity: 100, easing: 'none' },
            { id: 'c', time: 2, x: 100, easing: 'none' },
        ];
        // x only starts moving at 1s (the previous frame), like the GSAP timeline.
        expect(samplePoseAt(frames, 1, base).x).toBe(0);
        expect(samplePoseAt(frames, 1.5, base).x).toBeCloseTo(50);
        expect(samplePoseAt(frames, 0.5, base).opacity).toBeCloseTo(50);
    });

    it('reads the pose on screen mid-entrance', () => {
        const el = { id: 'e', type: 'rect', x: 50, y: 20, width: 10, height: 10, enterAnimation: 'fadeIn', animation: 'fadeIn', animationDuration: 1 } as DesignElement;
        const mid = getElementPoseAt(el, 0.5);
        expect(mid.x).toBe(50);
        expect(mid.opacity).toBeGreaterThan(0);
        expect(mid.opacity).toBeLessThan(100);
        expect(getElementPoseAt(el, 2).opacity).toBe(100);
    });
});
