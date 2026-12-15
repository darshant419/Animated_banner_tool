import { describe, expect, it } from 'vitest';
import { buildIsiScrollEvent } from './bannerExport';

type Listener = (e: Record<string, unknown>) => void;

/** Minimal stand-ins for the exported ISI tray's DOM. */
const makeTray = (opts: { contentHeight: number; bodyHeight: number; trackHeight: number; thumbHeight: number }) => {
    const listeners = new Map<string, Listener>();
    const on = (prefix: string) => (type: string, fn: Listener) => listeners.set(prefix + type, fn);
    const indicator = { offsetHeight: opts.thumbHeight, style: { transform: '' } };
    const track = {
        clientHeight: opts.trackHeight,
        getBoundingClientRect: () => ({ top: 100, height: opts.trackHeight }),
        addEventListener: on('track:'),
        setPointerCapture: () => {},
        releasePointerCapture: () => {},
    };
    const tray = { addEventListener: on('tray:') };
    const parent = { clientHeight: opts.bodyHeight, querySelector: () => track };
    const attrs: Record<string, string> = {};
    const content = {
        getAttribute: (k: string) => attrs[k] ?? null,
        setAttribute: (k: string, v: string) => { attrs[k] = v; },
        scrollHeight: opts.contentHeight,
        parentElement: parent,
        style: { transform: '' },
        closest: () => tray,
    };
    const document = { getElementById: (id: string) => (id === 'c' ? content : id === 'i' ? indicator : null) };
    return { content, indicator, listeners, document };
};

const px = (transform: string) => Number(/translateY\((-?[\d.]+)px\)/.exec(transform)?.[1] ?? NaN);

/** Runs the exported event's action against the stand-in DOM. */
const run = (event: string, document: unknown, frames: Array<(t: number) => void>) => {
    const entry = new Function('document', 'requestAnimationFrame', 'ResizeObserver', `return [${event}][0];`)(
        document,
        (fn: (t: number) => void) => frames.push(fn),
        undefined,
    ) as { action: () => void };
    entry.action();
};

describe('exported ISI scroll: content and thumb stay in sync', () => {
    const event = buildIsiScrollEvent({ contentId: 'c', indicatorId: 'i', startDelayMs: 0, autoScroll: false });

    it('moves the thumb by the same fraction as the copy, end to end', () => {
        const tray = makeTray({ contentHeight: 1000, bodyHeight: 200, trackHeight: 120, thumbHeight: 20 });
        run(event, tray.document, []);
        const wheel = tray.listeners.get('tray:wheel')!;

        wheel({ deltaY: 800, preventDefault: () => {} }); // 400px of 800
        expect(px(tray.content.style.transform)).toBe(-400);
        expect(px(tray.indicator.style.transform)).toBe(50); // half of 120 - 20

        wheel({ deltaY: 5000, preventDefault: () => {} });
        expect(px(tray.content.style.transform)).toBe(-800);
        expect(px(tray.indicator.style.transform)).toBe(100); // thumb at the bottom
    });

    it('uses the copy height at the time of scrolling (late fonts / logo)', () => {
        const tray = makeTray({ contentHeight: 150, bodyHeight: 200, trackHeight: 120, thumbHeight: 20 });
        run(event, tray.document, []);
        // Nothing to scroll yet, but the handlers are wired.
        const wheel = tray.listeners.get('tray:wheel')!;
        expect(wheel).toBeDefined();

        tray.content.scrollHeight = 600; // fonts arrived
        wheel({ deltaY: 2000, preventDefault: () => {} });
        expect(px(tray.content.style.transform)).toBe(-400);
        expect(px(tray.indicator.style.transform)).toBe(100);
    });

    it('keeps the thumb under the pointer while dragging', () => {
        const tray = makeTray({ contentHeight: 1000, bodyHeight: 200, trackHeight: 120, thumbHeight: 20 });
        run(event, tray.document, []);
        const down = tray.listeners.get('track:pointerdown')!;
        // Track top is at 100px: the thumb centre at 160 is the middle of its travel.
        down({ clientY: 160, pointerId: 1, preventDefault: () => {} });
        expect(px(tray.indicator.style.transform)).toBe(50);
        expect(px(tray.content.style.transform)).toBe(-400);
        // Pointer at the very top / bottom pins the thumb there.
        tray.listeners.get('track:pointermove')!({ clientY: 100 });
        expect(px(tray.indicator.style.transform)).toBe(0);
        tray.listeners.get('track:pointermove')!({ clientY: 220 });
        expect(px(tray.indicator.style.transform)).toBe(100);
        expect(px(tray.content.style.transform)).toBe(-800);
    });

    it('auto-scroll moves both together', () => {
        const auto = buildIsiScrollEvent({ contentId: 'c', indicatorId: 'i', startDelayMs: 0, scrollDuration: 10, holdDuration: 0 });
        const tray = makeTray({ contentHeight: 1000, bodyHeight: 200, trackHeight: 120, thumbHeight: 20 });
        const frames: Array<(t: number) => void> = [];
        run(auto, tray.document, frames);
        frames.shift()!(0);
        frames.shift()!(2500); // 2.5s of a 10s pass
        expect(px(tray.content.style.transform)).toBe(-200);
        expect(px(tray.indicator.style.transform)).toBe(25);
    });
});

describe('exported ISI scroll: what happens at the end', () => {
    const tray = () => makeTray({ contentHeight: 1000, bodyHeight: 200, trackHeight: 120, thumbHeight: 20 });
    /**
     * Steps the rAF loop through `seconds` (banner seconds since the pass
     * started); returns how many frames are still queued. The first call per
     * clock also delivers the starting frame at 0s.
     */
    const started = new WeakSet<object>();
    const playTo = (frames: Array<(t: number) => void>, seconds: number[]) => {
        if (!started.has(frames)) { started.add(frames); frames.shift()!(0); }
        seconds.forEach((sec) => { const next = frames.shift(); if (next) next(sec * 1000); });
        return frames.length;
    };

    it('loop (default) scrolls again after the hold', () => {
        const t = tray();
        const frames: Array<(t: number) => void> = [];
        run(buildIsiScrollEvent({ contentId: 'c', indicatorId: 'i', startDelayMs: 0, scrollDuration: 10, holdDuration: 2 }), t.document, frames);
        playTo(frames, [10, 11, 12, 14.5]);
        expect(px(t.content.style.transform)).toBe(-200); // 2.5s into the second pass
        expect(frames.length).toBe(1);
    });

    it('"Back to top" holds, returns to the top and stops', () => {
        const t = tray();
        const frames: Array<(t: number) => void> = [];
        run(buildIsiScrollEvent({ contentId: 'c', indicatorId: 'i', startDelayMs: 0, scrollDuration: 10, holdDuration: 2, plays: 1, ending: 'top' }), t.document, frames);
        playTo(frames, [5, 10, 11]);
        expect(px(t.content.style.transform)).toBe(-800); // holding at the bottom
        const left = playTo(frames, [12]);
        expect(Math.abs(px(t.content.style.transform))).toBe(0);
        expect(px(t.indicator.style.transform)).toBe(0);
        expect(left).toBe(0); // the clock has stopped
    });

    it('"Stay at end" stops at the bottom', () => {
        const t = tray();
        const frames: Array<(t: number) => void> = [];
        run(buildIsiScrollEvent({ contentId: 'c', indicatorId: 'i', startDelayMs: 0, scrollDuration: 10, plays: 1, ending: 'stay' }), t.document, frames);
        const left = playTo(frames, [5, 10]);
        expect(px(t.content.style.transform)).toBe(-800);
        expect(px(t.indicator.style.transform)).toBe(100);
        expect(left).toBe(0);
    });

    it('plays a set number of passes (3×), then rests at the top', () => {
        const t = tray();
        const frames: Array<(t: number) => void> = [];
        // 10s scroll + 2s hold = 12s per pass.
        run(buildIsiScrollEvent({ contentId: 'c', indicatorId: 'i', startDelayMs: 0, scrollDuration: 10, holdDuration: 2, plays: 3 }), t.document, frames);
        playTo(frames, [10, 12, 14.5]);
        expect(px(t.content.style.transform)).toBe(-200); // 2nd pass, 2.5s in
        // A wheel during the 2nd pass keeps the pass count.
        t.listeners.get('tray:wheel')!({ deltaY: 800, preventDefault: () => {} });
        expect(px(t.content.style.transform)).toBe(-600);
        playTo(frames, [15, 18.5]); // 7.5s into pass 2 after the wheel, then on
        expect(px(t.content.style.transform)).toBeLessThan(-600);
        // The wheel moved the clock 5s ahead (to 7.5s of pass 2), so pass 3
        // runs 19 → 29s and holds 29 → 31s on the frame clock.
        playTo(frames, [24, 26.5, 29.5]);
        expect(px(t.content.style.transform)).toBe(-800); // 3rd pass holding at the bottom
        const left = playTo(frames, [31.5]);
        expect(Math.abs(px(t.content.style.transform))).toBe(0);
        expect(left).toBe(0);
    });

    it('2× then stay at the end stops at the bottom of the 2nd pass', () => {
        const t = tray();
        const frames: Array<(t: number) => void> = [];
        run(buildIsiScrollEvent({ contentId: 'c', indicatorId: 'i', startDelayMs: 0, scrollDuration: 10, holdDuration: 2, plays: 2, ending: 'stay' }), t.document, frames);
        playTo(frames, [12, 13]);
        expect(px(t.content.style.transform)).toBe(-80); // 2nd pass started
        const left = playTo(frames, [22]);
        expect(px(t.content.style.transform)).toBe(-800);
        expect(left).toBe(0);
    });

    it('sets the tray up only once when a looping banner re-runs its timeline', () => {
        const t = tray();
        const frames: Array<(t: number) => void> = [];
        const event = buildIsiScrollEvent({ contentId: 'c', indicatorId: 'i', startDelayMs: 0 });
        run(event, t.document, frames);
        run(event, t.document, frames);
        expect(frames.length).toBe(1); // one scroll clock, not two
    });
});
