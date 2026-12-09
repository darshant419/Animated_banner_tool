import type { DesignElement } from '../store/designStore';

/**
 * Shared fill helpers for rectangles / circles (solid or gradient) and line
 * elements, so the Konva canvas, the size previews and the HTML export all
 * produce the same result.
 *
 * Gradient conventions follow CSS:
 *  - linear: `gradientAngle` in degrees, 0 = bottom→top, 90 = left→right.
 *  - radial: a circle centred in the box, reaching the closest side
 *    (= the edge of a circle element).
 */

export type FillType = 'solid' | 'linear' | 'radial';
export type LineStyle = 'solid' | 'dashed' | 'dotted';

export const DEFAULT_GRADIENT_START = '#ff5f6d';
export const DEFAULT_GRADIENT_END = '#ffc371';
export const DEFAULT_GRADIENT_ANGLE = 90;

type FillSource = Pick<
    DesignElement,
    'fill' | 'fillType' | 'gradientStart' | 'gradientEnd' | 'gradientAngle'
>;

const gradientColors = (el: FillSource) => ({
    start: el.gradientStart || el.fill || DEFAULT_GRADIENT_START,
    end: el.gradientEnd || DEFAULT_GRADIENT_END,
});

/** CSS `background` value for a rect/circle element. */
export const getCssBackground = (el: FillSource): string => {
    const fillType = el.fillType || 'solid';
    if (fillType === 'solid') return el.fill || 'transparent';
    const { start, end } = gradientColors(el);
    if (fillType === 'linear') {
        return `linear-gradient(${el.gradientAngle ?? DEFAULT_GRADIENT_ANGLE}deg, ${start}, ${end})`;
    }
    return `radial-gradient(circle closest-side at 50% 50%, ${start}, ${end})`;
};

/**
 * Konva fill props for a shape whose box is `width` × `height`.
 * `centered` = the shape's local origin is its centre (Konva.Circle) rather
 * than its top-left corner (Konva.Rect).
 */
export const getKonvaFillProps = (
    el: FillSource,
    width: number,
    height: number,
    centered = false,
): Record<string, unknown> => {
    const fillType = el.fillType || 'solid';
    if (fillType === 'solid') return { fill: el.fill, fillPriority: 'color' };

    const { start, end } = gradientColors(el);
    const stops = [0, start, 1, end];
    const cx = centered ? 0 : width / 2;
    const cy = centered ? 0 : height / 2;

    if (fillType === 'radial') {
        return {
            fillPriority: 'radial-gradient',
            fillRadialGradientStartPoint: { x: cx, y: cy },
            fillRadialGradientEndPoint: { x: cx, y: cy },
            fillRadialGradientStartRadius: 0,
            fillRadialGradientEndRadius: Math.min(width, height) / 2,
            fillRadialGradientColorStops: stops,
        };
    }

    // Same geometry as CSS linear-gradient(<angle>): the gradient line runs
    // through the centre and is long enough to reach the far corners.
    const rad = ((el.gradientAngle ?? DEFAULT_GRADIENT_ANGLE) * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
    return {
        fillPriority: 'linear-gradient',
        fillLinearGradientStartPoint: { x: cx - dx * half, y: cy - dy * half },
        fillLinearGradientEndPoint: { x: cx + dx * half, y: cy + dy * half },
        fillLinearGradientColorStops: stops,
    };
};

/** Konva `dash` array for a line style at a given thickness. */
export const getLineDash = (style: LineStyle | undefined, thickness: number): number[] | undefined => {
    const t = Math.max(1, thickness);
    if (style === 'dashed') return [t * 3, t * 2];
    // A near-zero dash with round caps draws dots.
    if (style === 'dotted') return [0.001, t * 2];
    return undefined;
};
