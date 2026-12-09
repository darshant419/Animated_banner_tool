import { describe, expect, it } from 'vitest';
import { getCssBackground, getKonvaFillProps, getLineDash } from './shapeFill';

describe('shapeFill', () => {
    it('uses the plain fill colour for solid shapes', () => {
        expect(getCssBackground({ fill: '#123456' })).toBe('#123456');
        expect(getKonvaFillProps({ fill: '#123456' }, 100, 50)).toEqual({ fill: '#123456', fillPriority: 'color' });
    });

    it('builds CSS gradients', () => {
        const el = { fillType: 'linear' as const, gradientStart: '#000000', gradientEnd: '#ffffff', gradientAngle: 45 };
        expect(getCssBackground(el)).toBe('linear-gradient(45deg, #000000, #ffffff)');
        expect(getCssBackground({ ...el, fillType: 'radial' })).toBe(
            'radial-gradient(circle closest-side at 50% 50%, #000000, #ffffff)',
        );
    });

    it('matches CSS geometry for a 90° (left → right) linear gradient', () => {
        const props = getKonvaFillProps({ fillType: 'linear', gradientAngle: 90 }, 200, 100);
        const startPoint = props.fillLinearGradientStartPoint as { x: number; y: number };
        const endPoint = props.fillLinearGradientEndPoint as { x: number; y: number };
        expect(props.fillPriority).toBe('linear-gradient');
        expect(startPoint.x).toBeCloseTo(0);
        expect(startPoint.y).toBeCloseTo(50);
        expect(endPoint.x).toBeCloseTo(200);
        expect(endPoint.y).toBeCloseTo(50);
    });

    it('matches CSS geometry for a 180° (top → bottom) gradient on a centred circle', () => {
        const props = getKonvaFillProps({ fillType: 'linear', gradientAngle: 180 }, 100, 100, true);
        const startPoint = props.fillLinearGradientStartPoint as { x: number; y: number };
        const endPoint = props.fillLinearGradientEndPoint as { x: number; y: number };
        expect(startPoint.x).toBeCloseTo(0);
        expect(startPoint.y).toBeCloseTo(-50);
        expect(endPoint.x).toBeCloseTo(0);
        expect(endPoint.y).toBeCloseTo(50);
    });

    it('sizes the radial gradient to the closest side', () => {
        const props = getKonvaFillProps({ fillType: 'radial' }, 200, 80);
        expect(props.fillRadialGradientEndRadius).toBe(40);
        expect(props.fillRadialGradientStartPoint).toEqual({ x: 100, y: 40 });
    });

    it('returns dash patterns for line styles', () => {
        expect(getLineDash('solid', 2)).toBeUndefined();
        expect(getLineDash('dashed', 2)).toEqual([6, 4]);
        expect(getLineDash('dotted', 2)?.[1]).toBe(4);
    });
});
