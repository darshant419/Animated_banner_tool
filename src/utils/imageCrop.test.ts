import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import {
    applyCrop,
    fitAspect,
    getCropBackgroundCss,
    getKonvaCrop,
    moveBox,
    normalizeCrop,
    resizeBox,
} from './imageCrop';

const img = (patch: Partial<DesignElement> = {}) =>
    ({ id: 'i', type: 'image', x: 100, y: 50, width: 200, height: 100, transformOrigin: '0% 0%', ...patch }) as DesignElement;

describe('normalizeCrop', () => {
    it('drops a crop that shows the whole image', () => {
        expect(normalizeCrop({ x: 0, y: 0, width: 1, height: 1 })).toBeUndefined();
        expect(normalizeCrop(undefined)).toBeUndefined();
    });
    it('keeps the crop inside the image', () => {
        expect(normalizeCrop({ x: 0.5, y: -1, width: 0.9, height: 0.5 })).toEqual({ x: 0.5, y: 0, width: 0.5, height: 0.5 });
    });
});

describe('getKonvaCrop', () => {
    it('converts fractions to source pixels', () => {
        const crop = getKonvaCrop(img({ crop: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 } }), { naturalWidth: 800, naturalHeight: 400 });
        expect(crop).toEqual({ x: 200, y: 200, width: 400, height: 100 });
    });
    it('is undefined when uncropped or the image is not loaded', () => {
        expect(getKonvaCrop(img(), { naturalWidth: 800, naturalHeight: 400 })).toBeUndefined();
        expect(getKonvaCrop(img({ crop: { x: 0.1, y: 0, width: 0.5, height: 1 } }), undefined)).toBeUndefined();
    });
});

describe('applyCrop', () => {
    it('shrinks the box around the kept part without moving the picture', () => {
        // Keep the right half: the box halves in width and moves right by 100.
        const patch = applyCrop(img(), { x: 0.5, y: 0, width: 0.5, height: 1 });
        expect(patch).toMatchObject({ width: 100, height: 100, x: 200, y: 50, crop: { x: 0.5, y: 0, width: 0.5, height: 1 } });
    });

    it('re-cropping and removing the crop restores the original box', () => {
        const first = { ...img(), ...applyCrop(img(), { x: 0.5, y: 0.5, width: 0.5, height: 0.5 }) } as DesignElement;
        expect(first).toMatchObject({ x: 200, y: 100, width: 100, height: 50 });
        const back = applyCrop(first, undefined);
        expect(back).toMatchObject({ x: 100, y: 50, width: 200, height: 100, crop: undefined });
    });

    it('accounts for a centred rotation pivot', () => {
        // Pivot at the centre: x / y is the centre of the box.
        const el = img({ transformOrigin: '50% 50%', x: 200, y: 100 });
        const patch = applyCrop(el, { x: 0.5, y: 0, width: 0.5, height: 1 });
        // Right half's centre: 50px right of the old centre.
        expect(patch).toMatchObject({ x: 250, y: 100, width: 100, height: 100 });
    });

    it('accounts for rotation', () => {
        const el = img({ rotation: 90 });
        const patch = applyCrop(el, { x: 0.5, y: 0, width: 0.5, height: 1 });
        // Rotated 90° around the top-left: the local +x axis points down.
        expect(patch.x).toBeCloseTo(100);
        expect(patch.y).toBeCloseTo(150);
    });

    it('moves hand-set keyframe positions with the layer', () => {
        const el = img({ anim: { keyframes: [{ id: 'k', time: 1, x: 300, y: 60 }] } as DesignElement['anim'] });
        const patch = applyCrop(el, { x: 0.5, y: 0, width: 0.5, height: 1 });
        expect(patch.anim?.keyframes[0]).toMatchObject({ x: 400, y: 60 });
    });
});

describe('getCropBackgroundCss', () => {
    it('scales and shifts the image so only the crop shows', () => {
        const css = getCropBackgroundCss(img({ width: 100, height: 50, crop: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 } }), 'images/a.png');
        expect(css).toContain('background-size: 200px 100px');
        expect(css).toContain('background-position: -100px -50px');
        expect(getCropBackgroundCss(img(), 'x.png')).toBeNull();
    });
});

describe('crop box editing', () => {
    const box = { x: 100, y: 100, width: 200, height: 100 };
    it('moves inside the image', () => {
        expect(moveBox(box, 1000, -1000, 400, 300)).toEqual({ ...box, x: 200, y: 0 });
    });
    it('resizes freely from a corner, within the image', () => {
        expect(resizeBox(box, 'se', 50, 500, 400, 300)).toEqual({ x: 100, y: 100, width: 250, height: 200 });
        expect(resizeBox(box, 'nw', -500, 20, 400, 300)).toEqual({ x: 0, y: 120, width: 300, height: 80 });
    });
    it('keeps the ratio from a corner, anchored at the opposite corner', () => {
        const r = resizeBox(box, 'se', 100, 0, 400, 300, 2);
        expect(r).toEqual({ x: 100, y: 100, width: 300, height: 150 });
    });
    it('keeps the ratio from an edge, centred', () => {
        const r = resizeBox(box, 'e', 50, 0, 400, 300, 2);
        expect(r.width).toBe(250);
        expect(r.height).toBe(125);
        expect(r.y + r.height / 2).toBe(150);
    });
    it('fits a ratio inside the image', () => {
        const r = fitAspect({ x: 0, y: 0, width: 400, height: 300 }, 1, 400, 300);
        expect(r).toEqual({ x: 50, y: 0, width: 300, height: 300 });
    });
});
