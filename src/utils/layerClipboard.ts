import type { DesignElement } from '../store/designStore';

/**
 * Copy / cut / paste of whole layers — between sizes and between banners.
 *
 * A layer carries everything it needs on itself: the image `src`, the text
 * and its styling, links, and every animation setting (entrance / exit /
 * loop presets, text effects, timed blocks, hand-set keyframes). Pasting
 * gives the copies fresh ids and re-links what points from one copied layer
 * to another (group, PI strip docked in an ISI tray), so in the new banner
 * they look and move exactly as they did where they were copied.
 *
 * The clipboard lives in memory (survives switching banners in this tab) and
 * in localStorage when it fits, so another tab of the editor can paste too.
 */

export interface LayerClipboard {
    version: 1;
    /** Where the layers came from, to place repeated pastes. */
    sourceProjectId: string | null;
    sourceBoardId: string;
    /** Layers in stacking order (back to front). */
    elements: DesignElement[];
    /** Cut: the originals are gone, so the first paste lands in place. */
    cut: boolean;
}

const STORAGE_KEY = 'banner-tool:layer-clipboard';
/** Copies pasted back onto their own banner step down-right by this much. */
export const PASTE_OFFSET = 12;

let memory: LayerClipboard | null = null;
/** Pastes since the last copy, per board (each paste steps further). */
let pasteCounts = new Map<string, number>();

/** Every layer the selection copies: a copied ISI brings the PI strip docked in its tray. */
export const collectLayersToCopy = (elements: DesignElement[], ids: string[]): DesignElement[] => {
    const picked = new Set(ids);
    elements.forEach((el) => {
        if (el.type === 'piStrip' && el.dockedIsiId && picked.has(el.dockedIsiId)) picked.add(el.id);
    });
    return elements.filter((el) => picked.has(el.id));
};

export const writeLayerClipboard = (clip: LayerClipboard): void => {
    memory = structuredCloneSafe(clip);
    pasteCounts = new Map();
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(clip));
    } catch {
        // Too big for localStorage (inline images): this tab still has it.
        try { localStorage.removeItem(STORAGE_KEY); } catch { /* unavailable */ }
    }
};

export const readLayerClipboard = (): LayerClipboard | null => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as LayerClipboard;
            if (parsed?.version === 1 && Array.isArray(parsed.elements) && parsed.elements.length > 0) {
                // Another tab copied something newer than this tab's memory.
                if (!memory || JSON.stringify(memory) !== raw) {
                    memory = parsed;
                    pasteCounts = new Map();
                }
            }
        }
    } catch { /* unreadable: fall back to memory */ }
    return memory;
};

export const hasLayerClipboard = (): boolean => !!readLayerClipboard();

/** Test hook. */
export const clearLayerClipboard = (): void => {
    memory = null;
    pasteCounts = new Map();
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* unavailable */ }
};

const structuredCloneSafe = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

let idSeq = 0;
const freshId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(++idSeq).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

/** Moves a layer and its hand-set keyframes (which hold absolute positions) together. */
export const shiftLayer = (el: DesignElement, dx: number, dy: number): DesignElement => {
    if (!dx && !dy) return el;
    return {
        ...el,
        x: (el.x || 0) + dx,
        y: (el.y || 0) + dy,
        anim: el.anim
            ? {
                ...el.anim,
                keyframes: el.anim.keyframes.map((k) => ({
                    ...k,
                    ...(k.x !== undefined ? { x: k.x + dx } : {}),
                    ...(k.y !== undefined ? { y: k.y + dy } : {}),
                })),
            }
            : el.anim,
    };
};

/** Rough on-canvas box of a layer (x/y is the centre, except the ISI tray's top-left). */
const layerBox = (el: DesignElement) => {
    const w = (el.width || 0) * Math.abs(el.scaleX || 1);
    const h = (el.height || 0) * Math.abs(el.scaleY || 1);
    const topLeft = el.type === 'isiScroll';
    const left = topLeft ? el.x : el.x - w / 2;
    const top = topLeft ? el.y : el.y - h / 2;
    return { left, top, right: left + w, bottom: top + h };
};

export interface PasteTarget {
    projectId: string | null;
    boardId: string;
    canvasWidth: number;
    canvasHeight: number;
}

/**
 * The layers to add for one paste: fresh ids everywhere, links between the
 * copied layers re-pointed, and a position that keeps them where they were —
 * stepped down-right when pasting back onto the banner they came from, and
 * pulled onto the canvas if the new size would leave them all off it.
 */
export const prepareLayersForPaste = (clip: LayerClipboard, target: PasteTarget): DesignElement[] => {
    const source = structuredCloneSafe(clip.elements);
    if (source.length === 0) return [];

    const boardKey = `${target.projectId ?? ''}|${target.boardId}`;
    const sameBoard = clip.sourceProjectId === target.projectId && clip.sourceBoardId === target.boardId;
    const count = pasteCounts.get(boardKey) ?? 0;
    pasteCounts.set(boardKey, count + 1);
    const steps = sameBoard ? (clip.cut ? count : count + 1) : count;
    let dx = steps * PASTE_OFFSET;
    let dy = steps * PASTE_OFFSET;

    // A size that would leave every copied layer off the canvas: centre them.
    const boxes = source.map(layerBox);
    const bounds = {
        left: Math.min(...boxes.map((b) => b.left)) + dx,
        top: Math.min(...boxes.map((b) => b.top)) + dy,
        right: Math.max(...boxes.map((b) => b.right)) + dx,
        bottom: Math.max(...boxes.map((b) => b.bottom)) + dy,
    };
    const visible = bounds.right > 0 && bounds.bottom > 0 && bounds.left < target.canvasWidth && bounds.top < target.canvasHeight;
    if (!visible) {
        dx += target.canvasWidth / 2 - (bounds.left + bounds.right) / 2;
        dy += target.canvasHeight / 2 - (bounds.top + bounds.bottom) / 2;
    }

    const ids = new Map(source.map((el) => [el.id, freshId('el')]));
    const groups = new Map<string, string>();
    source.forEach((el) => {
        if (el.groupId && !groups.has(el.groupId)) groups.set(el.groupId, freshId('grp'));
    });

    return source.map((el) => {
        const moved = shiftLayer(el, Math.round(dx * 100) / 100, Math.round(dy * 100) / 100);
        return {
            ...moved,
            id: ids.get(el.id)!,
            groupId: el.groupId ? groups.get(el.groupId) : undefined,
            // A strip stays docked only if its tray was copied with it.
            dockedIsiId: el.dockedIsiId ? ids.get(el.dockedIsiId) : undefined,
            anim: moved.anim
                ? { ...moved.anim, keyframes: moved.anim.keyframes.map((k) => ({ ...k, id: freshId('kf') })) }
                : moved.anim,
            animations: moved.animations?.map((b) => ({ ...b, id: freshId('anim') })),
        };
    });
};
