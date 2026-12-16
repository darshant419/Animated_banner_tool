import type { Guide } from '../store/designStore';

/**
 * Rulers and ruler guides for the canvas.
 *
 * Everything here works in banner pixels (0 = the artboard's left / top edge)
 * unless a name says "screen". The canvas multiplies by the zoom to draw.
 */

/** Thickness of the rulers along the canvas's top and left edges (screen px). */
export const RULER_SIZE = 20;

/** A dragged guide, layer edge or resize handle snaps within this many screen px. */
export const SNAP_SCREEN_PX = 6;

/** Major tick spacing (banner px) with how many minor steps each major one splits into. */
const STEPS: ReadonlyArray<readonly [number, number]> = [
    [1, 1], [2, 2], [5, 5], [10, 5], [20, 4], [25, 5], [50, 5], [100, 5],
    [200, 4], [250, 5], [500, 5], [1000, 5], [2000, 4], [5000, 5],
];

export interface RulerStep {
    /** Labelled tick spacing, banner px. */
    major: number;
    /** Smallest tick spacing, banner px. */
    minor: number;
    /** Minor ticks per major tick. */
    sub: number;
}

/**
 * The tick spacing for a zoom: the finest "nice" step whose labels sit at
 * least `minLabelGap` screen px apart (about 50 px, room for "1250").
 */
export const pickRulerStep = (zoom: number, minLabelGap = 50): RulerStep => {
    const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
    const found = STEPS.find(([major]) => major * z >= minLabelGap) ?? STEPS[STEPS.length - 1];
    const [major, sub] = found;
    return { major, minor: major / sub, sub };
};

export type TickKind = 'major' | 'mid' | 'minor';

export interface RulerTick {
    value: number;
    kind: TickKind;
}

/** The ticks between two banner positions (inclusive), finest first-to-last. */
export const rulerTicks = (from: number, to: number, step: RulerStep): RulerTick[] => {
    if (!(to >= from) || !(step.minor > 0)) return [];
    const first = Math.ceil(from / step.minor);
    const last = Math.floor(to / step.minor);
    // A runaway range (huge workspace at a tiny zoom) is capped, not frozen on.
    if (last - first > 5000) return [];
    const ticks: RulerTick[] = [];
    for (let i = first; i <= last; i += 1) {
        const kind: TickKind = i % step.sub === 0
            ? 'major'
            : step.sub % 2 === 0 && i % (step.sub / 2) === 0 ? 'mid' : 'minor';
        // Integer multiples avoid 0.1 + 0.2 style drift in the labels.
        ticks.push({ value: i * step.minor, kind });
    }
    return ticks;
};

/** How a ruler label prints a banner position: whole numbers, no "-0". */
export const formatRulerValue = (value: number): string => {
    const rounded = Math.round(value * 100) / 100;
    return Object.is(rounded, -0) ? '0' : String(rounded);
};

export interface SnapHit {
    /** The stop that was snapped to. */
    stop: number;
    /** Distance to it, banner px. */
    distance: number;
}

/** The stop nearest to `value` within `tolerance`, if any. */
export const nearestStop = (value: number, stops: readonly number[], tolerance: number): SnapHit | null => {
    let best: SnapHit | null = null;
    for (const stop of stops) {
        const distance = Math.abs(stop - value);
        if (distance <= tolerance && (!best || distance < best.distance)) best = { stop, distance };
    }
    return best;
};

/**
 * Where a guide being dragged lands: on a nearby stop (artboard edge or
 * centre, a layer edge or centre), otherwise on the nearest whole pixel.
 */
export const snapGuidePosition = (
    value: number,
    stops: readonly number[],
    tolerance: number,
): { pos: number; snapped: boolean } => {
    const hit = nearestStop(value, stops, tolerance);
    if (hit) return { pos: Math.round(hit.stop * 100) / 100, snapped: true };
    return { pos: Math.round(value), snapped: false };
};

/** One edge of a dragged box: where it is, and how far it sits from the node's own x / y. */
export interface SnapEdge {
    guide: number;
    offset: number;
}

/**
 * Snapping a dragged box on one axis: of all its edges (start, centre, end)
 * the one closest to any stop wins. Returns the node position that puts that
 * edge on the stop, and the stop (to draw a snap line), or null.
 */
export const snapEdges = (
    edges: readonly SnapEdge[],
    stops: readonly number[],
    tolerance: number,
): { nodePos: number; line: number } | null => {
    let best: { nodePos: number; line: number; distance: number } | null = null;
    for (const edge of edges) {
        const hit = nearestStop(edge.guide, stops, tolerance);
        if (hit && (!best || hit.distance < best.distance)) {
            best = { nodePos: hit.stop - edge.offset, line: hit.stop, distance: hit.distance };
        }
    }
    return best ? { nodePos: best.nodePos, line: best.line } : null;
};

/** Snap stops for a box: its start, centre and end on one axis. */
export const boxStops = (start: number, size: number): number[] => [start, start + size / 2, start + size];

export const newGuideId = (): string => `guide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const sameSpot = (a: Pick<Guide, 'axis' | 'pos'>, b: Pick<Guide, 'axis' | 'pos'>) =>
    a.axis === b.axis && Math.abs(a.pos - b.pos) < 0.01;

/** Adds guides, skipping any that would sit exactly on an existing one. */
export const addGuides = (existing: readonly Guide[], added: ReadonlyArray<Pick<Guide, 'axis' | 'pos'>>): Guide[] => {
    const next = [...existing];
    for (const g of added) {
        if (!Number.isFinite(g.pos) || next.some((n) => sameSpot(n, g))) continue;
        next.push({ id: newGuideId(), axis: g.axis, pos: Math.round(g.pos * 100) / 100 });
    }
    return next;
};

/** Moves one guide; a move onto another guide of the same axis merges them. */
export const moveGuide = (guides: readonly Guide[], id: string, pos: number): Guide[] => {
    const moving = guides.find((g) => g.id === id);
    if (!moving) return [...guides];
    const rounded = Math.round(pos * 100) / 100;
    return guides
        .filter((g) => g.id === id || !sameSpot(g, { axis: moving.axis, pos: rounded }))
        .map((g) => (g.id === id ? { ...g, pos: rounded } : g));
};

export const removeGuide = (guides: readonly Guide[], id: string): Guide[] => guides.filter((g) => g.id !== id);

/** A vertical and a horizontal guide through the artboard's centre. */
export const centreGuides = (width: number, height: number): Array<Pick<Guide, 'axis' | 'pos'>> => [
    { axis: 'x', pos: width / 2 },
    { axis: 'y', pos: height / 2 },
];

/** Four guides `margin` px inside each artboard edge (a safe area). */
export const marginGuides = (width: number, height: number, margin: number): Array<Pick<Guide, 'axis' | 'pos'>> => {
    const m = Math.abs(margin);
    if (!Number.isFinite(m) || m <= 0 || m * 2 >= Math.min(width, height)) return [];
    return [
        { axis: 'x', pos: m },
        { axis: 'x', pos: width - m },
        { axis: 'y', pos: m },
        { axis: 'y', pos: height - m },
    ];
};
