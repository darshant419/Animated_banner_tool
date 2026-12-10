import { describe, expect, it } from 'vitest';
import { fitMediaToCanvas, getSafeElementPosition } from './canvasPosition';

describe('fitMediaToCanvas', () => {
    it('keeps an image that fits at its real size', () => {
        expect(fitMediaToCanvas(120, 60, 300, 250)).toEqual({ width: 120, height: 60 });
        expect(fitMediaToCanvas(300, 250, 300, 250)).toEqual({ width: 300, height: 250 });
    });

    it('scales a bigger image down to fit, keeping its proportions', () => {
        // A 2x asset made for the banner comes in at the banner size.
        expect(fitMediaToCanvas(600, 500, 300, 250)).toEqual({ width: 300, height: 250 });
        // Wide photo: limited by the width.
        expect(fitMediaToCanvas(1600, 1000, 300, 250)).toEqual({ width: 300, height: 187.5 });
        // Tall image: limited by the height.
        expect(fitMediaToCanvas(400, 1000, 300, 250)).toEqual({ width: 100, height: 250 });
        // Leaderboard: a wide logo too big for the 90px height.
        expect(fitMediaToCanvas(342, 159, 728, 90)).toEqual({ width: 193.58, height: 90 });
    });

    it('survives missing sizes', () => {
        expect(fitMediaToCanvas(0, 0, 300, 250)).toEqual({ width: 1, height: 1 });
        expect(fitMediaToCanvas(600, 500, 0, 0)).toEqual({ width: 1, height: 1 });
    });
});

describe('getSafeElementPosition', () => {
    it('returns the centre pivot of a box centred horizontally', () => {
        // Box spans 90..210 x 50..110; its centre is the pivot.
        expect(getSafeElementPosition(300, 250, { type: 'image', width: 120, height: 60 })).toEqual({ x: 150, y: 80 });
    });

    it('places a banner-sized image exactly over the banner', () => {
        expect(getSafeElementPosition(300, 250, { type: 'image', width: 300, height: 250 })).toEqual({ x: 150, y: 125 });
    });

    it('respects a top-left transform origin', () => {
        expect(getSafeElementPosition(300, 250, { type: 'rect', width: 100, height: 50, transformOrigin: '0% 0%' })).toEqual({ x: 100, y: 50 });
    });

    it('keeps the ISI tray by its top-left, docked at the bottom', () => {
        expect(getSafeElementPosition(300, 250, { type: 'isiScroll', width: 300, height: 90 })).toEqual({ x: 0, y: 160 });
    });
});
