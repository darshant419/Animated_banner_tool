import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { buildBannerPackage } from './bannerPackage';
import {
    getCornerRadii,
    getCornerRadiusCss,
    getKonvaCornerRadius,
    hasCornerRadii,
    setCornerRadius,
    toggleCornerRadii,
} from './cornerRadius';

const rect = (overrides: Partial<DesignElement> = {}): DesignElement => ({
    id: 'r1', type: 'rect', x: 150, y: 125, width: 120, height: 60, fill: '#006937', ...overrides,
});

describe('corner radius', () => {
    it('uses one radius for every corner by default', () => {
        const el = rect({ cornerRadius: 8 });
        expect(getCornerRadii(el)).toEqual([8, 8, 8, 8]);
        expect(getKonvaCornerRadius(el)).toBe(8);
        expect(getCornerRadiusCss(el)).toBe('8px');
        expect(getCornerRadiusCss(rect())).toBe('0px');
    });

    it('sets each corner separately (top left, top right, bottom right, bottom left)', () => {
        const el = rect({ cornerRadius: 10, cornerRadii: [20, 0, 20, 0] });
        expect(getKonvaCornerRadius(el)).toEqual([20, 0, 20, 0]);
        expect(getCornerRadiusCss(el)).toBe('20px 0px 20px 0px');
    });

    it('toggles between one radius and four, keeping the shape', () => {
        const uniform = rect({ cornerRadius: 12 });
        const split = { ...uniform, ...toggleCornerRadii(uniform) };
        expect(hasCornerRadii(split)).toBe(true);
        expect(split.cornerRadii).toEqual([12, 12, 12, 12]);

        const edited = { ...split, ...setCornerRadius(split, 2, 30) };
        expect(edited.cornerRadii).toEqual([12, 12, 30, 12]);
        // Negative or junk input counts as a square corner.
        expect(setCornerRadius(edited, 0, -5).cornerRadii).toEqual([0, 12, 30, 12]);

        const back = { ...edited, ...toggleCornerRadii(edited) };
        expect(hasCornerRadii(back)).toBe(false);
        expect(back.cornerRadius).toBe(30);
    });

    it('exports separate corners in the banner CSS', async () => {
        const pkg = await buildBannerPackage({
            canvasWidth: 300, canvasHeight: 250, canvasBackground: '#fff', totalDuration: 5, loop: false,
            elements: [rect({ cornerRadii: [16, 16, 0, 0] })],
        });
        expect(pkg.css).toContain('border-radius: 16px 16px 0px 0px;');

        const uniform = await buildBannerPackage({
            canvasWidth: 300, canvasHeight: 250, canvasBackground: '#fff', totalDuration: 5, loop: false,
            elements: [rect({ cornerRadius: 6 })],
        });
        expect(uniform.css).toContain('border-radius: 6px;');
    });
});
