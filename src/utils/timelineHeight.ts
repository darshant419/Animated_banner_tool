/**
 * Height of the timeline panel, which the user can drag taller (up to nearly
 * the top of the editor) or shorter. It is remembered on this device.
 */

/** Shortest open timeline: the header, the ruler and a couple of layer rows. */
export const TIMELINE_MIN_HEIGHT = 140;
/** The canvas always keeps at least this much height above the timeline. */
export const CANVAS_MIN_HEIGHT = 110;
/** Arrow-key step on the resize handle, px. */
export const TIMELINE_KEY_STEP = 24;

const STORAGE_KEY = 'banner-timeline-height';

/** The tallest the timeline may be when its column is `available` px tall. */
export const maxTimelineHeight = (available: number): number =>
    Math.max(TIMELINE_MIN_HEIGHT, Math.floor(available) - CANVAS_MIN_HEIGHT);

/** A height kept between the minimum and what leaves the canvas room. */
export const clampTimelineHeight = (height: number, available: number): number => {
    const max = maxTimelineHeight(available);
    const h = Number.isFinite(height) ? height : max;
    return Math.round(Math.min(max, Math.max(TIMELINE_MIN_HEIGHT, h)));
};

export const loadTimelineHeight = (): number | null => {
    try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
        const n = raw === null ? NaN : Number(raw);
        return Number.isFinite(n) && n >= TIMELINE_MIN_HEIGHT ? Math.round(n) : null;
    } catch {
        return null;
    }
};

export const saveTimelineHeight = (height: number | null): void => {
    try {
        if (height === null) localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, String(Math.round(height)));
    } catch {
        /* private mode / quota: the height just isn't remembered */
    }
};

/*
 * Width of the timeline's layer column (layer names on the left), which the
 * user can drag wider for long names. Also remembered on this device.
 */

export const LAYER_COLUMN_MIN_WIDTH = 120;
export const LAYER_COLUMN_MAX_WIDTH = 640;
/** The tracks always keep at least this much width beside the layer column. */
export const TRACKS_MIN_WIDTH = 240;

const COLUMN_STORAGE_KEY = 'banner-timeline-layer-column';

/** A layer column width within its limits for a timeline `available` px wide. */
export const clampLayerColumnWidth = (width: number, available: number): number => {
    const room = available > 0 ? Math.floor(available) - TRACKS_MIN_WIDTH : LAYER_COLUMN_MAX_WIDTH;
    const max = Math.max(LAYER_COLUMN_MIN_WIDTH, Math.min(LAYER_COLUMN_MAX_WIDTH, room));
    const w = Number.isFinite(width) ? width : max;
    return Math.round(Math.min(max, Math.max(LAYER_COLUMN_MIN_WIDTH, w)));
};

export const loadLayerColumnWidth = (): number | null => {
    try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(COLUMN_STORAGE_KEY) : null;
        const n = raw === null ? NaN : Number(raw);
        return Number.isFinite(n) && n >= LAYER_COLUMN_MIN_WIDTH ? Math.round(n) : null;
    } catch {
        return null;
    }
};

export const saveLayerColumnWidth = (width: number | null): void => {
    try {
        if (width === null) localStorage.removeItem(COLUMN_STORAGE_KEY);
        else localStorage.setItem(COLUMN_STORAGE_KEY, String(Math.round(width)));
    } catch {
        /* not remembered */
    }
};
