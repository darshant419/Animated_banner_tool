import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { changePivotKeepingBox, cornerToPivot, getBoxCorner, resizeKeepingCorner } from './boxPosition';

const make = (over: Partial<DesignElement> = {}): DesignElement =>
    ({ id: 'a', type: 'rect', x: 70, y: 55, width: 100, height: 50, ...over }) as DesignElement;

describe('getBoxCorner (Figma X / Y)', () => {
    it('is the top-left corner for the default centre pivot', () => {
        expect(getBoxCorner(make())).toEqual({ x: 20, y: 30 });
    });

    it('follows the pivot', () => {
        expect(getBoxCorner(make({ transformOrigin: '0% 0%', x: 20, y: 30 }))).toEqual({ x: 20, y: 30 });
        expect(getBoxCorner(make({ transformOrigin: '100% 100%', x: 120, y: 80 }))).toEqual({ x: 20, y: 30 });
    });

    it('uses x / y as-is for the ISI box (already top-left)', () => {
        expect(getBoxCorner(make({ type: 'isiScroll', x: 0, y: 200 }))).toEqual({ x: 0, y: 200 });
    });

    it('gives the rotated top-left corner for a rotated layer', () => {
        // 90° clockwise about the centre (70, 55): the box's own top-left ends up at the top-right.
        expect(getBoxCorner(make({ rotation: 90 }))).toEqual({ x: 95, y: 5 });
    });

    it('accounts for the layer scale', () => {
        expect(getBoxCorner(make({ scaleX: 2, scaleY: 2 }))).toEqual({ x: -30, y: 5 });
    });

    it('reads a pose instead of the stored position', () => {
        expect(getBoxCorner(make(), { x: 150, y: 125 })).toEqual({ x: 100, y: 100 });
    });
});

describe('cornerToPivot', () => {
    it('round-trips with getBoxCorner', () => {
        for (const over of [{}, { rotation: 33 }, { width: 120.37, height: 47.3 }, { transformOrigin: '25% 75%', rotation: -12 }]) {
            const el = make(over);
            const x = cornerToPivot(el, 'x', 20);
            const y = cornerToPivot(el, 'y', 30);
            expect(getBoxCorner({ ...el, x, y })).toEqual({ x: 20, y: 30 });
        }
    });
});

describe('resizeKeepingCorner', () => {
    it('keeps the top-left corner when W / H change', () => {
        const el = make();
        const patch = resizeKeepingCorner(el, { width: 160, height: 90 });
        expect(patch).toMatchObject({ width: 160, height: 90, x: 100, y: 75 });
        expect(getBoxCorner({ ...el, ...patch })).toEqual({ x: 20, y: 30 });
    });

    it('keeps the rotated corner too', () => {
        const el = make({ rotation: 30 });
        const before = getBoxCorner(el);
        expect(getBoxCorner({ ...el, ...resizeKeepingCorner(el, { width: 37 }) })).toEqual(before);
    });

    it('moves hand-set keyframe positions with the layer', () => {
        const el = make({ anim: { keyframes: [{ id: 'k', time: 1, x: 170, y: 55, easing: 'none' }] } } as Partial<DesignElement>);
        const patch = resizeKeepingCorner(el, { width: 200 });
        expect(patch.anim?.keyframes[0]).toMatchObject({ x: 220, y: 55 });
    });

    it('leaves the ISI box position alone', () => {
        expect(resizeKeepingCorner(make({ type: 'isiScroll' }), { width: 10 })).toEqual({ width: 10 });
    });
});

describe('changePivotKeepingBox', () => {
    it('moves x / y with the pivot so the box stays put', () => {
        const el = make();
        const patch = changePivotKeepingBox(el, '0% 0%');
        expect(patch).toMatchObject({ transformOrigin: '0% 0%', x: 20, y: 30 });
        expect(getBoxCorner({ ...el, ...patch })).toEqual({ x: 20, y: 30 });
    });

    it('keeps a rotated box in place', () => {
        const el = make({ rotation: 45 });
        const before = getBoxCorner(el);
        expect(getBoxCorner({ ...el, ...changePivotKeepingBox(el, '100% 0%') })).toEqual(before);
    });
});
