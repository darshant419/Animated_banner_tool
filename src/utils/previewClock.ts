/**
 * Pause / resume control for exported banners shown in preview iframes.
 *
 * An exported banner drives itself with `setTimeout` / `setInterval` (the
 * master timeline and the loop), CSS animations (every layer effect) and a
 * `requestAnimationFrame` loop (ISI auto-scroll). To freeze a banner mid-way
 * and continue exactly where it stopped, the preview injects this script at
 * the top of `<head>`, before the banner's own code runs. It:
 *
 *  - replaces the window's timers with ones that run on a pausable clock,
 *  - holds `requestAnimationFrame` callbacks while paused and hands them a
 *    clock that does not advance while paused (so the ISI scroll does not jump),
 *  - pauses running CSS / Web animations, and resumes only those it paused.
 *
 * The page talks to it with `postMessage({ source: 'banner-preview', action })`
 * because the frame is sandboxed without same-origin access. The exported ZIP
 * never contains this script: it is only added to preview HTML.
 */

export const PREVIEW_MESSAGE_SOURCE = 'banner-preview';
export type PreviewAction = 'pause' | 'play';

/* eslint-disable @typescript-eslint/no-explicit-any, no-var */
// Written in plain ES5 (plus rest parameters) because it is serialised with Function#toString and run
// inside the banner frame: it must not rely on any helper outside its body.
export function installPreviewClock(win: any): void {
    if (win.__bannerPreview) return;
    var perf = win.performance;
    var doc = win.document;
    var realSetTimeout = win.setTimeout.bind(win);
    var realClearTimeout = win.clearTimeout.bind(win);
    var realRaf = win.requestAnimationFrame
        ? win.requestAnimationFrame.bind(win)
        : function (cb: any) {
            return realSetTimeout(function () { cb(perf.now()); }, 16);
        };

    var pausedAt: number | null = null;
    var offset = 0;
    var nextId = 1;
    var timers: Record<number, any> = {};
    var frames: Record<number, any> = {};
    var heldFrames: any[] = [];
    var pausedAnimations: any[] = [];
    var handle: any = null;

    var now = function (): number {
        return (pausedAt !== null ? pausedAt : perf.now()) - offset;
    };

    var schedule = function () {
        if (handle !== null) {
            realClearTimeout(handle);
            handle = null;
        }
        if (pausedAt !== null) return;
        var earliest = Infinity;
        for (var key in timers) {
            if (timers[key].due < earliest) earliest = timers[key].due;
        }
        if (earliest === Infinity) return;
        handle = realSetTimeout(run, Math.max(0, earliest - now()));
    };

    var run = function () {
        handle = null;
        var t = now();
        var due: any[] = [];
        for (var key in timers) {
            if (timers[key].due <= t) due.push(timers[key]);
        }
        // Same order the browser would use: by due time, then by creation.
        due.sort(function (a, b) { return a.due - b.due || a.id - b.id; });
        for (var i = 0; i < due.length; i++) {
            var timer = due[i];
            if (pausedAt !== null) break;
            if (!timers[timer.id]) continue; // cleared by an earlier callback
            if (timer.interval > 0) {
                while (timer.due <= t) timer.due += timer.interval;
            } else {
                delete timers[timer.id];
            }
            try {
                timer.fn.apply(win, timer.args);
            } catch (err) {
                realSetTimeout(function () { throw err; }, 0);
            }
        }
        schedule();
    };

    var addTimer = function (fn: any, ms: any, args: any[], repeat: boolean) {
        var delay = Math.max(0, Number(ms) || 0);
        var id = nextId++;
        timers[id] = { id: id, fn: fn, args: args, due: now() + delay, interval: repeat ? Math.max(1, delay) : 0 };
        schedule();
        return id;
    };
    var clearTimer = function (id: any) {
        if (timers[id]) {
            delete timers[id];
            schedule();
        }
    };

    win.setTimeout = function (fn: any, ms?: any, ...args: any[]) {
        if (typeof fn !== 'function') return realSetTimeout(fn, ms);
        return addTimer(fn, ms, args, false);
    };
    win.setInterval = function (fn: any, ms?: any, ...args: any[]) {
        if (typeof fn !== 'function') return realSetTimeout(fn, ms);
        return addTimer(fn, ms, args, true);
    };
    win.clearTimeout = clearTimer;
    win.clearInterval = clearTimer;

    var fire = function (entry: any) {
        if (entry.cancelled) return;
        if (pausedAt !== null) {
            heldFrames.push(entry);
            return;
        }
        delete frames[entry.id];
        entry.cb(now());
    };
    win.requestAnimationFrame = function (cb: any) {
        var entry = { id: nextId++, cb: cb, cancelled: false };
        frames[entry.id] = entry;
        if (pausedAt !== null) heldFrames.push(entry);
        else realRaf(function () { fire(entry); });
        return entry.id;
    };
    win.cancelAnimationFrame = function (id: any) {
        if (frames[id]) {
            frames[id].cancelled = true;
            delete frames[id];
        }
    };

    var pause = function () {
        if (pausedAt !== null) return;
        pausedAt = perf.now();
        if (handle !== null) {
            realClearTimeout(handle);
            handle = null;
        }
        pausedAnimations = [];
        var list = doc && doc.getAnimations ? doc.getAnimations() : [];
        for (var i = 0; i < list.length; i++) {
            // Units still waiting for their start (paused by CSS) are left alone.
            if (list[i].playState === 'running') {
                list[i].pause();
                pausedAnimations.push(list[i]);
            }
        }
    };
    var play = function () {
        if (pausedAt === null) return;
        offset += perf.now() - pausedAt;
        pausedAt = null;
        for (var i = 0; i < pausedAnimations.length; i++) {
            try { pausedAnimations[i].play(); } catch { /* animation was removed */ }
        }
        pausedAnimations = [];
        var held = heldFrames;
        heldFrames = [];
        for (var j = 0; j < held.length; j++) {
            (function (entry) { realRaf(function () { fire(entry); }); })(held[j]);
        }
        schedule();
    };

    win.__bannerPreview = { pause: pause, play: play, now: now, isPaused: function () { return pausedAt !== null; } };
    win.addEventListener('message', function (e: any) {
        var data = e && e.data;
        if (!data || data.source !== 'banner-preview') return;
        if (data.action === 'pause') pause();
        else if (data.action === 'play') play();
    });
}
/* eslint-enable @typescript-eslint/no-explicit-any, no-var */

/** The controller as an inline script for the banner frame. */
export const PREVIEW_CLOCK_SCRIPT = '(' + installPreviewClock.toString() + ')(window);';

/** Adds the controller to preview HTML, ahead of every other script. */
export const withPreviewControls = (html: string): string => {
    const tag = '<script>' + PREVIEW_CLOCK_SCRIPT + '</script>';
    const head = html.match(/<head[^>]*>/i);
    if (!head || head.index === undefined) return tag + html;
    const at = head.index + head[0].length;
    return html.slice(0, at) + '\n  ' + tag + html.slice(at);
};

/** Sends a pause / play command to a preview frame. */
export const sendPreviewCommand = (frame: HTMLIFrameElement | null | undefined, action: PreviewAction): void => {
    frame?.contentWindow?.postMessage({ source: PREVIEW_MESSAGE_SOURCE, action }, '*');
};
