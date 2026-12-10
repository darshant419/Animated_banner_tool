import type { DesignElement } from '../store/designStore';

/*
 * Vector shapes (element type 'shape'): an SVG path drawn in its own box
 * (`pathBox`, 24×24 by default) and stretched to the element's width/height.
 * A path is filled (even-odd, so a shape can have holes) or, with
 * `pathStrokeWidth`, drawn as a line of that thickness in box units.
 */

type Pt = [number, number];

const DEFAULT_BOX: [number, number] = [24, 24];

const n = (v: number) => String(Math.round(v * 100) / 100);
const poly = (points: Pt[]) => 'M' + points.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L') + ' Z';

/** A polygon with its corners rounded off by `r` (quadratic curves through each corner). */
const roundedPoly = (points: Pt[], r: number) => {
    const len = points.length;
    const along = (from: Pt, to: Pt): Pt => {
        const dx = to[0] - from[0];
        const dy = to[1] - from[1];
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(r, d / 2) / d;
        return [from[0] + dx * k, from[1] + dy * k];
    };
    let d = '';
    points.forEach((p, i) => {
        const prev = points[(i - 1 + len) % len];
        const next = points[(i + 1) % len];
        const a = along(p, prev);
        const b = along(p, next);
        d += `${i === 0 ? 'M' : ' L'}${n(a[0])} ${n(a[1])} Q${n(p[0])} ${n(p[1])} ${n(b[0])} ${n(b[1])}`;
    });
    return d + ' Z';
};

const circle = (cx: number, cy: number, r: number) =>
    `M${n(cx - r)} ${n(cy)} A${n(r)} ${n(r)} 0 1 0 ${n(cx + r)} ${n(cy)} A${n(r)} ${n(r)} 0 1 0 ${n(cx - r)} ${n(cy)} Z`;

/** Filled chevron, `t` thick (measured across). */
const chevronPts = (w: number, h: number, t: number): Pt[] => [[0, 0], [t, 0], [w, h / 2], [t, h], [0, h], [w - t, h / 2]];
const trianglePts = (w: number, h: number): Pt[] => [[0, 0], [w, h / 2], [0, h]];
/** Arrowhead with a notch cut into its back. */
const dartPts = (w: number, h: number, notch: number): Pt[] => [[0, 0], [w, h / 2], [0, h], [notch, h / 2]];
const blockArrowPts = (w: number, h: number, shaft: number, head: number, tailNotch = 0): Pt[] => {
    const top = (h - shaft) / 2;
    const bottom = (h + shaft) / 2;
    const pts: Pt[] = [[0, top], [w - head, top], [w - head, 0], [w, h / 2], [w - head, h], [w - head, bottom], [0, bottom]];
    if (tailNotch > 0) pts.push([tailNotch, h / 2]);
    return pts;
};
/** A tag / ribbon pointing right, optionally with a notch in its back. */
const tagPts = (w: number, h: number, tip: number, notch: number): Pt[] => {
    const pts: Pt[] = [[0, 0], [w - tip, 0], [w, h / 2], [w - tip, h], [0, h]];
    if (notch > 0) pts.push([notch, h / 2]);
    return pts;
};

export interface ShapePreset {
    key: string;
    label: string;
    path: string;
    box: [number, number];
    strokeWidth?: number;
    round?: boolean;
}

/** Chevron drawn as a line; the box leaves room for the line's thickness. */
const lineChevron = (key: string, label: string, w: number, h: number, sw: number, round: boolean): ShapePreset => {
    const p = sw / 2;
    // A sharp tip pokes out further than half the line width.
    const tip = round ? p : sw * 0.75;
    return { key, label, box: [w, h], strokeWidth: sw, round, path: `M${n(p)} ${n(p)} L${n(w - tip)} ${n(h / 2)} L${n(p)} ${n(h - p)}` };
};

/** "→": shaft and head drawn as lines. */
const lineArrow = (key: string, label: string, w: number, head: number, sw: number, round: boolean): ShapePreset => {
    const p = sw / 2;
    const tip = round ? p : sw * 0.75;
    const h = head * 2 + sw;
    const cy = h / 2;
    const tx = w - tip;
    return {
        key, label, box: [w, h], strokeWidth: sw, round,
        path: `M${n(p)} ${n(cy)} L${n(tx)} ${n(cy)} M${n(tx - head)} ${n(cy - head)} L${n(tx)} ${n(cy)} L${n(tx - head)} ${n(cy + head)}`,
    };
};

const fill = (key: string, label: string, box: [number, number], path: string): ShapePreset => ({ key, label, box, path });

/** The Arrows section of the Insert panel, all pointing right (rotate to turn them). */
export const ARROW_SHAPES: ShapePreset[] = [
    fill('chevron-heavy', 'Heavy chevron', [20, 24], poly(chevronPts(20, 24, 9))),
    fill('chevron-heavy-soft', 'Soft heavy chevron', [20, 24], roundedPoly(chevronPts(20, 24, 9), 1.6)),
    lineChevron('chevron-round-heavy', 'Round heavy chevron', 20, 26, 6, true),
    lineChevron('chevron-round-bold', 'Round bold chevron', 18, 26, 4, true),

    fill('chevron-bold', 'Bold chevron', [16, 24], poly(chevronPts(16, 24, 5.5))),
    fill('chevron-medium', 'Chevron', [16, 24], poly(chevronPts(16, 24, 3.5))),
    fill('chevron-thin', 'Thin chevron', [14, 24], poly(chevronPts(14, 24, 1.6))),
    lineChevron('chevron-round', 'Round chevron', 14, 25, 2.5, true),

    lineChevron('chevron-round-thin', 'Round thin chevron', 13, 25, 1.5, true),
    fill('triangle', 'Triangle', [20, 24], poly(trianglePts(20, 24))),
    fill('triangle-round', 'Rounded triangle', [20, 24], roundedPoly(trianglePts(20, 24), 3)),
    fill('dart', 'Arrowhead', [22, 24], poly(dartPts(22, 24, 7))),

    fill('play-ring', 'Play button', [24, 24], circle(12, 12, 12) + ' ' + circle(12, 12, 10.2) + ' ' + poly([[9.3, 6.8], [17.2, 12], [9.3, 17.2]])),
    fill('dart-soft', 'Soft arrowhead', [22, 24], roundedPoly(dartPts(22, 24, 8), 1.2)),
    fill('dart-slim', 'Slim arrowhead', [20, 24], poly(dartPts(20, 24, 5))),
    fill('dart-wide', 'Wide arrowhead', [22, 26], roundedPoly(dartPts(22, 26, 5.5), 1.5)),

    fill('disc-chevron', 'Chevron in a circle', [24, 24], circle(12, 12, 12) + ' ' + poly([[9, 6.8], [11.4, 6.8], [16.6, 12], [11.4, 17.2], [9, 17.2], [14.2, 12]])),
    fill('play-ring-thin', 'Thin play button', [24, 24], circle(12, 12, 12) + ' ' + circle(12, 12, 11) + ' ' + poly([[9.8, 7.8], [16.2, 12], [9.8, 16.2]])),
    fill('block-notched', 'Notched arrow', [26, 22], poly(blockArrowPts(26, 22, 10, 11, 5))),
    fill('block-notched-soft', 'Soft notched arrow', [26, 22], roundedPoly(blockArrowPts(26, 22, 10, 11, 5), 1.2)),

    fill('tag-notched', 'Ribbon', [28, 18], poly(tagPts(28, 18, 8, 6))),
    fill('tag-notched-tall', 'Tall ribbon', [26, 22], poly(tagPts(26, 22, 9, 7))),
    fill('tag', 'Tag', [28, 18], poly(tagPts(28, 18, 8, 0))),
    fill('tag-soft', 'Soft ribbon', [28, 16], roundedPoly(tagPts(28, 16, 7, 5), 1)),

    fill('block', 'Block arrow', [26, 22], poly(blockArrowPts(26, 22, 10, 11))),
    fill('block-fat', 'Fat arrow', [24, 26], poly(blockArrowPts(24, 26, 13, 11))),
    fill('speed', 'Speed arrow', [30, 20], [
        poly(blockArrowPts(20, 20, 9, 10).map(([x, y]): Pt => [x + 10, y])),
        poly([[0, 5.5], [2, 5.5], [2, 14.5], [0, 14.5]]),
        poly([[3.5, 5.5], [5.5, 5.5], [5.5, 14.5], [3.5, 14.5]]),
        poly([[7, 5.5], [9, 5.5], [9, 14.5], [7, 14.5]]),
    ].join(' ')),
    lineArrow('line-thin', 'Thin arrow', 30, 7, 1.4, false),

    lineArrow('line', 'Arrow', 30, 7, 2.4, false),
    lineArrow('line-round', 'Round arrow', 28, 7, 3.6, true),
    lineArrow('line-bold', 'Bold arrow', 28, 7, 4.5, false),
    lineArrow('line-heavy', 'Heavy arrow', 28, 7.5, 6, false),

    lineArrow('line-long', 'Long thin arrow', 36, 4, 1.2, false),
    fill('pointer', 'Pointer arrow', [28, 16], poly(blockArrowPts(28, 16, 5, 10))),
    lineArrow('line-round-small', 'Small round arrow', 26, 6, 3, true),
    fill('block-slim', 'Slim block arrow', [28, 18], poly(blockArrowPts(28, 18, 7, 9))),
];

/** Plain lines: the editable line element (thickness and style can be changed later). */
export interface LinePreset {
    key: string;
    label: string;
    strokeWidth: number;
    lineStyle: 'solid' | 'dashed' | 'dotted';
}

export const LINE_PRESETS: LinePreset[] = [
    { key: 'line-1', label: 'Hairline', strokeWidth: 1, lineStyle: 'solid' },
    { key: 'line-2', label: 'Line', strokeWidth: 2, lineStyle: 'solid' },
    { key: 'line-4', label: 'Thick line', strokeWidth: 4, lineStyle: 'solid' },
    { key: 'line-8', label: 'Heavy line', strokeWidth: 8, lineStyle: 'solid' },
    { key: 'dashed-2', label: 'Dashed line', strokeWidth: 2, lineStyle: 'dashed' },
    { key: 'dashed-4', label: 'Bold dashed line', strokeWidth: 4, lineStyle: 'dashed' },
    { key: 'dotted-2', label: 'Dotted line', strokeWidth: 2, lineStyle: 'dotted' },
    { key: 'dotted-4', label: 'Bold dotted line', strokeWidth: 4, lineStyle: 'dotted' },
];

/** Element fields for a plain line `width` px long; its box is as tall as the line is thick. */
export const createLineElement = (preset: LinePreset, width = 200) => ({
    type: 'line' as const,
    name: preset.label,
    width: Math.round(width),
    height: preset.strokeWidth,
    stroke: '#000000',
    strokeWidth: preset.strokeWidth,
    lineStyle: preset.lineStyle,
});

const wave = (w: number, h: number, waves: number, sw: number) => {
    const p = sw / 2;
    const step = (w - sw) / (waves * 2);
    let d = `M${n(p)} ${n(h / 2)}`;
    for (let i = 0; i < waves * 2; i++) {
        const x0 = p + step * i;
        d += ` Q${n(x0 + step / 2)} ${n(i % 2 === 0 ? p : h - p)} ${n(x0 + step)} ${n(h / 2)}`;
    }
    return d;
};

const zigzag = (w: number, h: number, peaks: number, sw: number) => {
    const p = sw;
    const step = (w - p * 2) / (peaks * 2);
    const pts: string[] = [];
    for (let i = 0; i <= peaks * 2; i++) pts.push(`${n(p + step * i)} ${n(i % 2 === 0 ? h - p : p)}`);
    return 'M' + pts.join(' L');
};

/** Decorative lines drawn as vector shapes. */
export const LINE_SHAPES: ShapePreset[] = [
    // Thin in their box: at the default 160px width the lines come out about 2.5px thick.
    { key: 'double-line', label: 'Double line', box: [60, 5], strokeWidth: 1, path: 'M0 0.5 L60 0.5 M0 4.5 L60 4.5' },
    { key: 'wavy-line', label: 'Wavy line', box: [60, 8], strokeWidth: 1, round: true, path: wave(60, 8, 5, 1) },
    { key: 'zigzag-line', label: 'Zigzag line', box: [60, 8], strokeWidth: 0.9, path: zigzag(60, 8, 6, 0.9) },
    {
        key: 'dumbbell-line', label: 'Line with dots', box: [60, 6],
        path: circle(3, 3, 3) + ' ' + poly([[6, 2.5], [54, 2.5], [54, 3.5], [6, 3.5]]) + ' ' + circle(57, 3, 3),
    },
    (() => {
        const sw = 1;
        const head = 4;
        const h = head * 2 + sw;
        const tip = sw * 0.75;
        const cy = h / 2;
        return {
            key: 'double-arrow-line', label: 'Two-headed arrow', box: [60, h] as [number, number], strokeWidth: sw,
            path: `M${n(tip)} ${n(cy)} L${n(60 - tip)} ${n(cy)} M${n(tip + head)} ${n(cy - head)} L${n(tip)} ${n(cy)} L${n(tip + head)} ${n(cy + head)} M${n(60 - tip - head)} ${n(cy - head)} L${n(60 - tip)} ${n(cy)} L${n(60 - tip - head)} ${n(cy + head)}`,
        };
    })(),
];

/** Element fields for a preset, sized so its longer side is `size` px. */
export const createShapeElement = (preset: ShapePreset, size = 64) => {
    const [bw, bh] = preset.box;
    const k = size / Math.max(bw, bh);
    return {
        type: 'shape' as const,
        name: preset.label,
        width: Math.round(bw * k),
        height: Math.round(bh * k),
        path: preset.path,
        pathBox: preset.box,
        ...(preset.strokeWidth ? { pathStrokeWidth: preset.strokeWidth, pathRound: preset.round } : {}),
        fill: '#000000',
    };
};

export const getShapeBox = (el: Pick<DesignElement, 'pathBox'>): [number, number] => {
    const [w, h] = el.pathBox || DEFAULT_BOX;
    return [w > 0 ? w : 24, h > 0 ? h : 24];
};

const escapeAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The <path> of a shape as SVG markup, in the colour given. */
export const shapePathMarkup = (
    el: Pick<DesignElement, 'path' | 'pathStrokeWidth' | 'pathRound'>,
    color: string,
): string => {
    const d = escapeAttr(el.path || '');
    const c = escapeAttr(color);
    if (el.pathStrokeWidth && el.pathStrokeWidth > 0) {
        const cap = el.pathRound ? 'round' : 'butt';
        const join = el.pathRound ? 'round' : 'miter';
        return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${el.pathStrokeWidth}" stroke-linecap="${cap}" stroke-linejoin="${join}" />`;
    }
    return `<path d="${d}" fill="${c}" fill-rule="evenodd" />`;
};

/** The whole <svg> for a shape element, stretched to its box (used by the export). */
export const shapeSvgMarkup = (el: DesignElement): string => {
    const [bw, bh] = getShapeBox(el);
    return `<svg width="100%" height="100%" viewBox="0 0 ${bw} ${bh}" preserveAspectRatio="none" overflow="visible" style="display: block; overflow: visible">${shapePathMarkup(el, el.fill || '#000000')}</svg>`;
};
