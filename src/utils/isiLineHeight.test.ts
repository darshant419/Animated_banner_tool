import { describe, it, expect } from 'vitest';
import { buildBannerPackage } from './bannerPackage';
import { buildIsiLineHeightCss, getIsiLineHeight } from './bannerExport';
import type { DesignElement } from '../store/designStore';

const isi = (overrides: Partial<DesignElement> = {}): DesignElement => ({
    id: 'isi-1',
    type: 'isiScroll',
    x: 0,
    y: 162,
    width: 300,
    height: 88,
    isiText: '<p>Body</p><ul><li>Item</li></ul>',
    ...overrides,
});

describe('ISI line height', () => {
    it('is unset by default so the standard 14px lines stay', () => {
        expect(getIsiLineHeight({})).toBeUndefined();
        expect(buildIsiLineHeightCss('el-isi-1', {})).toEqual([]);
    });

    it('ignores zero, negative and non-numeric values', () => {
        expect(getIsiLineHeight({ isiLineHeight: 0 })).toBeUndefined();
        expect(getIsiLineHeight({ isiLineHeight: -1 })).toBeUndefined();
        expect(getIsiLineHeight({ isiLineHeight: Number.NaN })).toBeUndefined();
    });

    it('clamps extreme values to a readable range', () => {
        expect(getIsiLineHeight({ isiLineHeight: 0.1 })).toBe(0.5);
        expect(getIsiLineHeight({ isiLineHeight: 9 })).toBe(4);
    });

    it('applies to the blocks that the base stylesheet pins to 14px', () => {
        expect(buildIsiLineHeightCss('el-isi-1', { isiLineHeight: 1.6 })).toEqual([
            '#el-isi-1 .isi h2, #el-isi-1 .isi p, #el-isi-1 .isi ul { line-height: 1.6; }',
        ]);
    });

    it('reaches the downloaded banner CSS', async () => {
        const pkg = await buildBannerPackage({
            canvasWidth: 300,
            canvasHeight: 250,
            canvasBackground: '#ffffff',
            totalDuration: 5,
            loop: false,
            elements: [isi({ isiLineHeight: 1.8 })],
        });

        expect(pkg.css).toContain('#el-isi-1 .isi h2, #el-isi-1 .isi p, #el-isi-1 .isi ul { line-height: 1.8; }');
        // The base rule it has to beat is still there, so the ID scope matters.
        expect(pkg.css).toContain('.isi p { font-size: 12px; font-family: Arial, Helvetica, sans-serif; line-height: 14px;');
    });

    it('leaves the banner CSS alone when not set', async () => {
        const pkg = await buildBannerPackage({
            canvasWidth: 300,
            canvasHeight: 250,
            canvasBackground: '#ffffff',
            totalDuration: 5,
            loop: false,
            elements: [isi()],
        });

        expect(pkg.css).not.toContain('.isi h2, #el-isi-1');
    });
});
