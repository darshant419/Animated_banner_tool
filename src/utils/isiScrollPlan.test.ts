import { describe, expect, it } from 'vitest';
import { getIsiScrollPlan, isiPlaysPatch } from './isiScrollPlan';

describe('ISI scroll plan', () => {
    it('loops forever by default, and runs once for the older one-time endings', () => {
        expect(getIsiScrollPlan({})).toEqual({ plays: 0, ending: 'top' });
        expect(getIsiScrollPlan({ isiScrollEnd: 'top' })).toEqual({ plays: 1, ending: 'top' });
        expect(getIsiScrollPlan({ isiScrollEnd: 'stay' })).toEqual({ plays: 1, ending: 'stay' });
    });

    it('uses the loop count when one is set', () => {
        expect(getIsiScrollPlan({ isiLoopCount: 3 })).toEqual({ plays: 3, ending: 'top' });
        expect(getIsiScrollPlan({ isiScrollEnd: 'stay', isiLoopCount: 2 })).toEqual({ plays: 2, ending: 'stay' });
        expect(getIsiScrollPlan({ isiLoopCount: 0 })).toEqual({ plays: 0, ending: 'top' });
    });

    it('setting the count keeps the ending; Forever clears it', () => {
        expect(isiPlaysPatch({ isiScrollEnd: 'stay' }, 3)).toEqual({ isiLoopCount: 3, isiScrollEnd: 'stay' });
        expect(isiPlaysPatch({}, 2)).toEqual({ isiLoopCount: 2, isiScrollEnd: 'top' });
        expect(isiPlaysPatch({ isiScrollEnd: 'stay', isiLoopCount: 3 }, undefined)).toEqual({ isiLoopCount: undefined, isiScrollEnd: 'loop' });
    });
});
