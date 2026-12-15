import type { DesignElement, IsiScrollEnd } from '../store/designStore';
import { getLoopPlays } from './keyframes';

/** How the ISI auto-scroll runs: how many passes, and where it rests after the last. */
export interface IsiScrollPlan {
    /** Passes top -> bottom; 0 = loop forever. */
    plays: number;
    /** After the last pass: back to the top (after the hold) or stay at the end. */
    ending: 'top' | 'stay';
}

/**
 * Reads the ISI's auto-scroll settings. `isiLoopCount` sets the number of
 * passes; without one, 'loop' (the default) runs forever and the older
 * 'top' / 'stay' settings run once.
 */
export const getIsiScrollPlan = (el: Pick<DesignElement, 'isiScrollEnd' | 'isiLoopCount'>): IsiScrollPlan => {
    const mode = el.isiScrollEnd ?? 'loop';
    const count = getLoopPlays(el.isiLoopCount);
    return {
        plays: count > 0 ? count : mode === 'loop' ? 0 : 1,
        ending: mode === 'stay' ? 'stay' : 'top',
    };
};

/** Patch for a new number of passes (undefined = forever), keeping the ending. */
export const isiPlaysPatch = (
    el: Pick<DesignElement, 'isiScrollEnd' | 'isiLoopCount'>,
    plays: number | undefined,
): { isiLoopCount: number | undefined; isiScrollEnd: IsiScrollEnd } => {
    const n = getLoopPlays(plays);
    if (n === 0) return { isiLoopCount: undefined, isiScrollEnd: 'loop' };
    return { isiLoopCount: n, isiScrollEnd: getIsiScrollPlan(el).ending };
};
