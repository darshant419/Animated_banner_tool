import { describe, expect, it } from 'vitest';
import {
    CANVAS_MIN_HEIGHT,
    LAYER_COLUMN_MAX_WIDTH,
    LAYER_COLUMN_MIN_WIDTH,
    TIMELINE_MIN_HEIGHT,
    TRACKS_MIN_WIDTH,
    clampLayerColumnWidth,
    clampTimelineHeight,
    maxTimelineHeight,
} from './timelineHeight';

describe('timeline height', () => {
    it('stretches up to leave the canvas its minimum height', () => {
        expect(maxTimelineHeight(900)).toBe(900 - CANVAS_MIN_HEIGHT);
        expect(clampTimelineHeight(5000, 900)).toBe(900 - CANVAS_MIN_HEIGHT);
        // "Stretched" is stored as Infinity-like and follows the window.
        expect(clampTimelineHeight(Number.POSITIVE_INFINITY, 700)).toBe(700 - CANVAS_MIN_HEIGHT);
    });

    it('never goes below the minimum, even in a tiny window', () => {
        expect(clampTimelineHeight(20, 900)).toBe(TIMELINE_MIN_HEIGHT);
        expect(maxTimelineHeight(100)).toBe(TIMELINE_MIN_HEIGHT);
        expect(clampTimelineHeight(400.6, 900)).toBe(401);
    });
});

describe('layer column width', () => {
    it('widens up to its maximum while the tracks keep their room', () => {
        expect(clampLayerColumnWidth(400, 1600)).toBe(400);
        expect(clampLayerColumnWidth(2000, 1600)).toBe(LAYER_COLUMN_MAX_WIDTH);
        expect(clampLayerColumnWidth(500, 600)).toBe(600 - TRACKS_MIN_WIDTH);
    });

    it('never gets narrower than the minimum', () => {
        expect(clampLayerColumnWidth(40, 1600)).toBe(LAYER_COLUMN_MIN_WIDTH);
        expect(clampLayerColumnWidth(300, 200)).toBe(LAYER_COLUMN_MIN_WIDTH);
    });
});
