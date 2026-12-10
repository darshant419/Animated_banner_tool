import { describe, it, expect } from 'vitest';
import { PREVIEW_CLOCK_SCRIPT, installPreviewClock, withPreviewControls } from './previewClock';

interface FakeAnimation {
    playState: 'running' | 'paused' | 'finished';
    pause: () => void;
    play: () => void;
}

const makeAnimation = (playState: FakeAnimation['playState']): FakeAnimation => {
    const a: FakeAnimation = {
        playState,
        pause: () => { a.playState = 'paused'; },
        play: () => { a.playState = 'running'; },
    };
    return a;
};

/** A window with a manual clock: `advance(ms)` runs real timers in order. */
const makeFakeWindow = () => {
    let t = 0;
    let id = 0;
    const queue: Array<{ id: number; at: number; fn: () => void }> = [];
    const listeners: Array<(e: { data: unknown }) => void> = [];
    const animations: FakeAnimation[] = [];
    const realSetTimeout = (fn: () => void, ms = 0) => {
        queue.push({ id: ++id, at: t + ms, fn });
        return id;
    };
    const win: Record<string, unknown> = {
        performance: { now: () => t },
        setTimeout: realSetTimeout,
        clearTimeout: (h: number) => {
            const i = queue.findIndex((q) => q.id === h);
            if (i >= 0) queue.splice(i, 1);
        },
        requestAnimationFrame: (cb: (ts: number) => void) => realSetTimeout(() => cb(t), 16),
        addEventListener: (_type: string, fn: (e: { data: unknown }) => void) => listeners.push(fn),
        document: { getAnimations: () => animations },
    };
    const advance = (ms: number) => {
        const end = t + ms;
        for (;;) {
            queue.sort((a, b) => a.at - b.at || a.id - b.id);
            const next = queue[0];
            if (!next || next.at > end) break;
            queue.shift();
            t = next.at;
            next.fn();
        }
        t = end;
    };
    const send = (action: string) => listeners.forEach((l) => l({ data: { source: 'banner-preview', action } }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { win: win as any, advance, send, animations, listeners };
};

describe('previewClock', () => {
    it('runs timeouts on time while playing, in creation order', () => {
        const { win, advance } = makeFakeWindow();
        installPreviewClock(win);
        const log: string[] = [];
        win.setTimeout(() => log.push('b'), 500);
        win.setTimeout(() => log.push('a'), 0);
        win.setTimeout(() => log.push('c'), 500);
        advance(499);
        expect(log).toEqual(['a']);
        advance(1);
        expect(log).toEqual(['a', 'b', 'c']);
    });

    it('freezes timers while paused and continues where it stopped', () => {
        const { win, advance, send } = makeFakeWindow();
        installPreviewClock(win);
        let fired = 0;
        win.setTimeout(() => fired++, 1000);
        advance(400);
        send('pause');
        advance(5000);
        expect(fired).toBe(0);
        send('play');
        advance(599);
        expect(fired).toBe(0);
        advance(1);
        expect(fired).toBe(1);
    });

    it('keeps the loop interval cadence across a pause, and clears timers', () => {
        const { win, advance, send } = makeFakeWindow();
        installPreviewClock(win);
        let ticks = 0;
        const iv = win.setInterval(() => ticks++, 100);
        advance(250);
        expect(ticks).toBe(2);
        send('pause');
        advance(1000);
        send('play');
        advance(50);
        expect(ticks).toBe(3);
        win.clearInterval(iv);
        advance(1000);
        expect(ticks).toBe(3);
        const t = win.setTimeout(() => ticks++, 10);
        win.clearTimeout(t);
        advance(100);
        expect(ticks).toBe(3);
    });

    it('holds animation frames while paused and their clock does not jump', () => {
        const { win, advance, send } = makeFakeWindow();
        installPreviewClock(win);
        const stamps: number[] = [];
        const loop = (ts: number) => {
            stamps.push(ts);
            win.requestAnimationFrame(loop);
        };
        win.requestAnimationFrame(loop);
        advance(48);
        send('pause');
        const count = stamps.length;
        advance(3000);
        expect(stamps.length).toBe(count);
        send('play');
        advance(32);
        const gaps = stamps.slice(1).map((s, i) => s - stamps[i]);
        expect(Math.max(...gaps)).toBeLessThanOrEqual(32);
    });

    it('pauses running animations only, and resumes the ones it paused', () => {
        const { win, send, animations } = makeFakeWindow();
        const running = makeAnimation('running');
        const waiting = makeAnimation('paused'); // a letter not started yet
        animations.push(running, waiting);
        installPreviewClock(win);
        send('pause');
        expect(running.playState).toBe('paused');
        send('play');
        expect(running.playState).toBe('running');
        expect(waiting.playState).toBe('paused');
    });

    it('ignores messages from other sources', () => {
        const { win, listeners } = makeFakeWindow();
        installPreviewClock(win);
        listeners.forEach((l) => l({ data: { source: 'other', action: 'pause' } }));
        listeners.forEach((l) => l({ data: 'pause' }));
        expect(win.__bannerPreview.isPaused()).toBe(false);
    });

    it('works as a serialised inline script', () => {
        const { win, advance, send } = makeFakeWindow();
        new Function('window', PREVIEW_CLOCK_SCRIPT)(win);
        let fired = 0;
        win.setTimeout(() => fired++, 100);
        send('pause');
        advance(500);
        expect(fired).toBe(0);
        send('play');
        advance(100);
        expect(fired).toBe(1);
    });

    it('injects the script first in <head>', () => {
        const html = '<!DOCTYPE html><html><head>\n<meta charset="utf-8" /><script>banner()</script></head><body></body></html>';
        const out = withPreviewControls(html);
        expect(out.indexOf('__bannerPreview')).toBeGreaterThan(out.indexOf('<head>'));
        expect(out.indexOf('__bannerPreview')).toBeLessThan(out.indexOf('banner()'));
        expect(withPreviewControls('<div></div>').startsWith('<script>')).toBe(true);
    });
});
