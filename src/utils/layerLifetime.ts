import type { DesignElement } from '../store/designStore';
import { getElementAnimationSegments, hasEntrance } from './keyframes';

/**
 * When a layer is on screen, and the edits that move either end — what the
 * edges of a layer's bar on the timeline and the "On screen" fields set.
 *
 * - Start: a layer with an entrance appears when its entrance starts (the
 *   entrance itself is moved instead); any other layer has `showAt`.
 * - End: a layer with an exit animation leaves when its exit ends, so moving
 *   the end re-times the exit; any other layer cuts out at `hideAt`.
 */

const round2 = (v: number) => Math.round(v * 100) / 100;

/** The shortest time a layer can be on screen when its ends are dragged. */
export const MIN_ON_SCREEN = 0.1;

/** The exit preset's segment (not the automatic end-fade), if the layer has one. */
export const getExitSegment = (el: DesignElement, totalDuration: number) =>
    getElementAnimationSegments(el, totalDuration).find((s) => s.id === 'exit');

/** Whether the start can be set directly (no entrance to move instead). */
export const canSetStart = (el: DesignElement): boolean => !hasEntrance(el);

/** Makes the layer appear at `time` (a layer without an entrance). */
export const layerStartPatch = (time: number): Partial<DesignElement> => {
    const t = round2(Math.max(0, time));
    return { showAt: t > 0 ? t : undefined };
};

/**
 * Makes the layer leave the screen at `time`: its exit then ends there (as far
 * as the exit can move: never before its own motion), otherwise it cuts out.
 * At the banner's end the cut is dropped: the layer just stays.
 */
export const layerEndPatch = (el: DesignElement, time: number, totalDuration: number): Partial<DesignElement> => {
    const t = round2(Math.max(0, time));
    const exit = getExitSegment(el, totalDuration);
    if (exit) {
        return { exitDelay: Math.max(0, round2((el.exitDelay || 0) + (t - exit.end))), hideAt: undefined };
    }
    return { hideAt: t > 0 && t < totalDuration - 0.005 ? t : undefined };
};

/**
 * Moves only the entrance so it starts at `delay`: the exit stays where it is
 * on the timeline (its delay is a gap after the entrance, so it is shortened
 * or lengthened to match), and so does a cut (`hideAt`). The entrance stops
 * where the exit (or the cut) begins. `lone` is a layer whose only preset is
 * its main animation (it plays as the entrance, timed by both delays).
 */
export const entranceMovePatch = (
    el: DesignElement,
    delay: number,
    totalDuration: number,
    lone = false,
): Partial<DesignElement> => {
    const timing = (d: number): Partial<DesignElement> => (lone ? { enterDelay: d, animationDelay: d } : { enterDelay: d });
    let next = round2(Math.max(0, delay));
    const exit = getExitSegment(el, totalDuration);
    if (exit) {
        const moved = getExitSegment({ ...el, ...timing(next) }, totalDuration);
        let exitDelay = (el.exitDelay || 0) + exit.start - (moved ? moved.start : exit.start);
        if (exitDelay < 0) {
            // Would run into the exit: stop right where the exit starts.
            next = round2(Math.max(0, next + exitDelay));
            exitDelay = 0;
        }
        return { ...timing(next), exitDelay: round2(exitDelay) };
    }
    if (typeof el.hideAt === 'number' && el.hideAt > 0) {
        const entrance = getElementAnimationSegments(el, totalDuration).find((s) => s.id === (lone ? 'main' : 'enter'));
        const length = entrance ? entrance.end - entrance.start : 0;
        next = round2(Math.min(next, Math.max(0, el.hideAt - MIN_ON_SCREEN - length)));
    }
    return timing(next);
};

