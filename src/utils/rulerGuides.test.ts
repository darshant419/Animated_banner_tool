import { describe, expect, it } from 'vitest';
import {
    addGuides,
    centreGuides,
    formatRulerValue,
    marginGuides,
    moveGuide,
    nearestStop,
    pickRulerStep,
    removeGuide,
    rulerTicks,
    snapEdges,
    snapGuidePosition,
} from './rulerGuides';

describe('pickRulerStep', () => {
    it('labels every 50 px at 100% and every 20 px when zoomed in', () => {
        expect(pickRulerStep(1)).toEqual({ major: 50, minor: 10, sub: 5 });
        expect(pickRulerStep(2.86)).toEqual({ major: 20, minor: 5, sub: 4 });
    });

    it('spreads labels out when zoomed out and copes with a bad zoom', () => {
        expect(pickRulerStep(0.25).major).toBe(200);
        expect(pickRulerStep(0)).toEqual(pickRulerStep(1));
    });
});

describe('rulerTicks', () => {
    it('marks majors, halves and minors without float drift', () => {
        const ticks = rulerTicks(-5, 20, { major: 20, minor: 5, sub: 4 });
        expect(ticks.map((t) => `${t.value}:${t.kind}`)).toEqual([
            '-5:minor', '0:major', '5:minor', '10:mid', '15:minor', '20:major',
        ]);
    });

    it('returns nothing for an empty or runaway range', () => {
        expect(rulerTicks(10, 0, pickRulerStep(1))).toEqual([]);
        expect(rulerTicks(0, 1e9, { major: 1, minor: 1, sub: 1 })).toEqual([]);
    });

    it('prints labels without a negative zero', () => {
        expect(formatRulerValue(-0)).toBe('0');
        expect(formatRulerValue(-0.001)).toBe('0');
        expect(formatRulerValue(150)).toBe('150');
    });
});

describe('snapping', () => {
    it('finds the nearest stop within the tolerance', () => {
        expect(nearestStop(48, [0, 50, 47], 3)).toEqual({ stop: 47, distance: 1 });
        expect(nearestStop(40, [0, 50], 3)).toBeNull();
    });

    it('lands a guide on a stop, or else on a whole pixel', () => {
        expect(snapGuidePosition(148.6, [150], 2)).toEqual({ pos: 150, snapped: true });
        expect(snapGuidePosition(120.4, [150], 2)).toEqual({ pos: 120, snapped: false });
    });

    it('moves a dragged box by the edge closest to a stop', () => {
        // Box from 97 to 197 with its node (pivot) at its centre, 147.
        const edges = [
            { guide: 97, offset: -50 },
            { guide: 147, offset: 0 },
            { guide: 197, offset: 50 },
        ];
        // The right edge is 1 px from 198; the left edge 3 px from 100.
        expect(snapEdges(edges, [100, 198], 5)).toEqual({ nodePos: 148, line: 198 });
        expect(snapEdges(edges, [300], 5)).toBeNull();
    });
});

describe('guide lists', () => {
    it('adds centre and margin guides without doubling any', () => {
        const centre = addGuides([], centreGuides(300, 250));
        expect(centre.map((g) => [g.axis, g.pos])).toEqual([['x', 150], ['y', 125]]);
        const again = addGuides(centre, centreGuides(300, 250));
        expect(again).toHaveLength(2);
        const withMargins = addGuides(centre, marginGuides(300, 250, 10));
        expect(withMargins.map((g) => [g.axis, g.pos])).toEqual([
            ['x', 150], ['y', 125], ['x', 10], ['x', 290], ['y', 10], ['y', 240],
        ]);
    });

    it('refuses a margin that would cross the artboard', () => {
        expect(marginGuides(300, 250, 125)).toEqual([]);
        expect(marginGuides(300, 250, 0)).toEqual([]);
    });

    it('moves a guide, merging it into one already at that spot', () => {
        const guides = addGuides([], [{ axis: 'x', pos: 10 }, { axis: 'x', pos: 50 }, { axis: 'y', pos: 50 }]);
        const moved = moveGuide(guides, guides[0].id, 50);
        expect(moved.map((g) => [g.axis, g.pos])).toEqual([['x', 50], ['y', 50]]);
        expect(moved[0].id).toBe(guides[0].id);
        expect(removeGuide(moved, guides[0].id).map((g) => g.axis)).toEqual(['y']);
    });
});
