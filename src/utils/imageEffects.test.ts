import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import {
    colorWithOpacity,
    getDropShadowCss,
    getImageBlur,
    getImageFilterCss,
    getOriginalRatioHeight,
    isAspectRatioLocked,
    resizeElementBox,
} from './imageEffects';
import { buildBannerPackage } from './bannerPackage';
import { getElementBaseState } from './keyframes';

const image = (overrides: Partial<DesignElement> = {}): DesignElement => ({
    id: 'img-1',
    type: 'image',
    x: 10,
    y: 20,
    width: 200,
    height: 100,
    src: 'data:image/png;base64,AAA',
    ...overrides,
});

describe('image effects', () => {
    it('clamps blur and only applies it to images', () => {
        expect(getImageBlur(image({ blur: 6 }))).toBe(6);
        expect(getImageBlur(image({ blur: -3 }))).toBe(0);
        expect(getImageBlur(image({ blur: 500 }))).toBe(40);
        expect(getImageBlur({ type: 'rect', blur: 6 })).toBe(0);
    });

    it('turns colour + opacity into rgba', () => {
        expect(colorWithOpacity('#000000', 0.35)).toBe('rgba(0, 0, 0, 0.35)');
        expect(colorWithOpacity('#f80', 1)).toBe('rgba(255, 136, 0, 1)');
        expect(colorWithOpacity('red', 1)).toBe('red');
        expect(colorWithOpacity('red', 0.5)).toBe('color-mix(in srgb, red 50%, transparent)');
    });

    it('builds a drop shadow only when one is visible', () => {
        expect(getDropShadowCss(image())).toBe('');
        expect(getDropShadowCss(image({ shadowColor: '#000000' }))).toBe('');
        expect(getDropShadowCss(image({ shadowColor: '#000000', shadowBlur: 8, shadowOpacity: 0 }))).toBe('');
        expect(
            getDropShadowCss(image({ shadowColor: '#000000', shadowBlur: 12, shadowOffsetX: 2, shadowOffsetY: 6, shadowOpacity: 0.35 })),
        ).toBe('drop-shadow(2px 6px 12px rgba(0, 0, 0, 0.35))');
    });

    it('combines blur, animated blur and shadow into one filter', () => {
        const el = image({ blur: 3, shadowColor: '#000000', shadowBlur: 10, shadowOffsetY: 4 });
        expect(getImageFilterCss(el)).toBe('blur(3px) drop-shadow(0px 4px 10px rgba(0, 0, 0, 1))');
        expect(getImageFilterCss(el, 5)).toBe('blur(8px) drop-shadow(0px 4px 10px rgba(0, 0, 0, 1))');
        expect(getImageFilterCss(image())).toBe('');
    });
});

describe('aspect ratio', () => {
    it('is locked by default for images only', () => {
        expect(isAspectRatioLocked(image())).toBe(true);
        expect(isAspectRatioLocked(image({ lockAspectRatio: false }))).toBe(false);
        expect(isAspectRatioLocked({ type: 'rect' })).toBe(false);
        expect(isAspectRatioLocked(null)).toBe(false);
    });

    it('keeps proportions when one side is typed in', () => {
        expect(resizeElementBox(image(), 'width', 300)).toEqual({ width: 300, height: 150 });
        expect(resizeElementBox(image(), 'height', 50)).toEqual({ height: 50, width: 100 });
        expect(resizeElementBox(image({ lockAspectRatio: false }), 'width', 300)).toEqual({ width: 300 });
        expect(resizeElementBox({ type: 'rect', width: 200, height: 100 }, 'width', 300)).toEqual({ width: 300 });
        expect(resizeElementBox(image(), 'width', 0)).toEqual({});
        expect(resizeElementBox(image(), 'height', Number.NaN)).toEqual({});
        expect(resizeElementBox(image(), 'width', 1)).toEqual({ width: 1, height: 1 });
    });

    it('restores the original proportions at the current width', () => {
        expect(getOriginalRatioHeight(image({ naturalWidth: 400, naturalHeight: 300 }))).toBe(150);
        expect(getOriginalRatioHeight(image())).toBeNull();
    });
});

describe('exported image effects', () => {
    const build = (elements: DesignElement[]) =>
        buildBannerPackage({
            canvasWidth: 300,
            canvasHeight: 250,
            canvasBackground: '#ffffff',
            totalDuration: 5,
            loop: false,
            elements,
        });

    it('writes blur, shadow and opacity into the image CSS', async () => {
        const pkg = await build([
            image({ blur: 2, opacity: 60, shadowColor: '#000000', shadowBlur: 12, shadowOffsetY: 6, shadowOpacity: 0.35 }),
        ]);
        expect(pkg.css).toContain('filter: blur(2px) drop-shadow(0px 6px 12px rgba(0, 0, 0, 0.35))');
        expect(pkg.css).toContain('#el-img-1 { opacity: 0.6;');
    });

    it('keeps the image blur and shadow during a blur animation', async () => {
        const pkg = await build([
            image({ blur: 2, shadowColor: '#000000', shadowBlur: 12, enterAnimation: 'blur-in' }),
        ]);
        const steps = pkg.css.split('\n').filter((line) => /^\s*[\d.]+% \{/.test(line));
        expect(steps.length).toBeGreaterThan(1);
        // Starts blurred by the animation (15px) on top of the image's own 2px...
        expect(steps[0]).toContain('filter: blur(17px) drop-shadow(0px 0px 12px rgba(0, 0, 0, 1));');
        // ...and settles on the image's own look, never a bare 'blur(0px)' that drops the shadow.
        expect(steps[steps.length - 1]).toContain('filter: blur(2px) drop-shadow(0px 0px 12px rgba(0, 0, 0, 1));');
    });

    it('does not blur a shadowed element that only fades in', async () => {
        expect(getElementBaseState(image({ shadowBlur: 10 })).blur).toBe(0);
        const pkg = await build([
            image({ shadowColor: '#000000', shadowBlur: 10, enterAnimation: 'fade-in' }),
        ]);
        expect(pkg.css).not.toMatch(/filter: blur\(10px\)/);
    });
});
