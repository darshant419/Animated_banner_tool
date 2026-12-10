import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { buildBannerPackage } from './bannerPackage';
import { createIsiPreset } from './isiPreset';
import { ARROW_SHAPES, LINE_PRESETS, LINE_SHAPES, createLineElement, createShapeElement, getShapeBox, shapePathMarkup, shapeSvgMarkup } from './shapePaths';

describe('arrow shapes', () => {
    it('has a varied set of arrows with unique keys and valid paths', () => {
        expect(ARROW_SHAPES.length).toBeGreaterThanOrEqual(30);
        expect(new Set(ARROW_SHAPES.map((a) => a.key)).size).toBe(ARROW_SHAPES.length);
        ARROW_SHAPES.forEach((a) => {
            expect(a.path).toMatch(/^M/);
            // Only path commands and finite numbers.
            expect(a.path).toMatch(/^[MLQAZ0-9.\s-]+$/);
            expect(a.path).not.toMatch(/NaN|Infinity/);
            expect(a.box[0]).toBeGreaterThan(0);
            expect(a.box[1]).toBeGreaterThan(0);
        });
        // Both filled and line-drawn arrows.
        expect(ARROW_SHAPES.some((a) => a.strokeWidth)).toBe(true);
        expect(ARROW_SHAPES.some((a) => !a.strokeWidth)).toBe(true);
    });

    it('keeps every point of a filled arrow inside its box', () => {
        ARROW_SHAPES.filter((a) => !a.strokeWidth && !a.path.includes('A')).forEach((a) => {
            const nums = a.path.replace(/[MLQZ]/g, ' ').trim().split(/\s+/).map(Number);
            for (let i = 0; i < nums.length; i += 2) {
                expect(nums[i]).toBeGreaterThanOrEqual(0);
                expect(nums[i]).toBeLessThanOrEqual(a.box[0]);
                expect(nums[i + 1]).toBeGreaterThanOrEqual(0);
                expect(nums[i + 1]).toBeLessThanOrEqual(a.box[1]);
            }
        });
    });

    it('creates a shape element at the requested size, keeping the proportions', () => {
        const tag = ARROW_SHAPES.find((a) => a.key === 'tag')!; // 28×18
        const el = createShapeElement(tag, 56);
        expect(el).toMatchObject({ type: 'shape', name: 'Tag', width: 56, height: 36, pathBox: [28, 18], fill: '#000000' });
        expect(el).not.toHaveProperty('pathStrokeWidth');
        const line = createShapeElement(ARROW_SHAPES.find((a) => a.key === 'line-round')!);
        expect(line).toMatchObject({ pathStrokeWidth: 3.6, pathRound: true });
    });

    it('defaults old shapes to a 24×24 box', () => {
        expect(getShapeBox({})).toEqual([24, 24]);
        expect(getShapeBox({ pathBox: [30, 20] })).toEqual([30, 20]);
    });

    it('writes filled and line-drawn paths as SVG', () => {
        expect(shapePathMarkup({ path: 'M0 0 L1 1 Z' }, '#f00')).toBe('<path d="M0 0 L1 1 Z" fill="#f00" fill-rule="evenodd" />');
        expect(shapePathMarkup({ path: 'M0 0 L1 1', pathStrokeWidth: 2, pathRound: true }, '#f00'))
            .toBe('<path d="M0 0 L1 1" fill="none" stroke="#f00" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />');
        expect(shapePathMarkup({ path: 'M0 0"><script>' }, '#000')).not.toContain('"><script>');
    });

    it('exports a shape element stretched over its box', async () => {
        const el: DesignElement = { id: 'arr', x: 150, y: 125, ...createShapeElement(ARROW_SHAPES.find((a) => a.key === 'line')!, 60), fill: '#ff0000' };
        expect(shapeSvgMarkup(el)).toContain(`viewBox="0 0 ${el.pathBox![0]} ${el.pathBox![1]}" preserveAspectRatio="none"`);
        const pkg = await buildBannerPackage({ canvasWidth: 300, canvasHeight: 250, canvasBackground: '#fff', totalDuration: 5, loop: false, elements: [el] });
        expect(pkg.html).toContain('stroke="#ff0000" stroke-width="2.4"');
        expect(pkg.css).toContain(`width: ${el.width}px; height: ${el.height}px;`);
    });
});

describe('ISI preset', () => {
    it('is 300px wide, or the banner width when narrower', () => {
        expect(createIsiPreset(728)).toMatchObject({ type: 'isiScroll', name: 'ISI', width: 300, height: 88 });
        expect(createIsiPreset(160).width).toBe(160);
        expect(createIsiPreset(300).isiText).toBeTruthy();
    });
});

describe('lines', () => {
    it('offers plain solid, dashed and dotted lines in several thicknesses', () => {
        expect(new Set(LINE_PRESETS.map((l) => l.lineStyle))).toEqual(new Set(['solid', 'dashed', 'dotted']));
        expect(new Set(LINE_PRESETS.map((l) => l.strokeWidth)).size).toBeGreaterThanOrEqual(3);
    });

    it('creates a line element whose box is as tall as the line is thick', () => {
        const dashed = LINE_PRESETS.find((l) => l.key === 'dashed-4')!;
        expect(createLineElement(dashed, 180)).toEqual({
            type: 'line', name: 'Bold dashed line', width: 180, height: 4, stroke: '#000000', strokeWidth: 4, lineStyle: 'dashed',
        });
    });

    it('has decorative lines with valid paths that are much wider than tall', () => {
        expect(LINE_SHAPES.length).toBeGreaterThanOrEqual(5);
        const keys = [...LINE_SHAPES, ...ARROW_SHAPES].map((l) => l.key);
        expect(new Set(keys).size).toBe(keys.length);
        LINE_SHAPES.forEach((l) => {
            expect(l.path).toMatch(/^M[MLQAZ0-9.\s-]+$/);
            expect(l.path).not.toMatch(/NaN|Infinity/);
            expect(l.box[0] / l.box[1]).toBeGreaterThan(3);
            const el = createShapeElement(l, 160);
            expect(el.width).toBe(160);
        });
    });
});
