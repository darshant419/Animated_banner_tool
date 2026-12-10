import type { DesignElement } from '../store/designStore';
import { parseTransformOrigin } from './keyframes';

/**
 * Image crop, non-destructive: the part of the source image that is shown,
 * as fractions (0–1) of the image's natural width / height. The original
 * file is kept, so a crop can be changed or removed at any time.
 */
export interface ImageCrop {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** A crop box in source-image pixels (what the crop dialog edits). */
export interface PixelBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

const FULL: ImageCrop = { x: 0, y: 0, width: 1, height: 1 };
const EPSILON = 1e-4;

const finite = (value: unknown, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A valid crop inside the image, or undefined when it shows the whole image. */
export const normalizeCrop = (crop: Partial<ImageCrop> | null | undefined): ImageCrop | undefined => {
    if (!crop) return undefined;
    const x = clamp(finite(crop.x), 0, 1);
    const y = clamp(finite(crop.y), 0, 1);
    const width = clamp(finite(crop.width, 1), 0, 1 - x);
    const height = clamp(finite(crop.height, 1), 0, 1 - y);
    if (width <= EPSILON || height <= EPSILON) return undefined;
    const isFull = x < EPSILON && y < EPSILON && width > 1 - EPSILON && height > 1 - EPSILON;
    return isFull ? undefined : { x, y, width, height };
};

/** The element's crop, or the whole image. */
export const getCrop = (el: Pick<DesignElement, 'crop'>): ImageCrop => normalizeCrop(el.crop) || FULL;

export const isCropped = (el: Pick<DesignElement, 'crop'>): boolean => normalizeCrop(el.crop) !== undefined;

/** Konva.Image `crop` (source pixels) for a loaded image, or undefined when uncropped. */
export const getKonvaCrop = (
    el: Pick<DesignElement, 'crop'>,
    image: { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number } | undefined,
): PixelBox | undefined => {
    const crop = normalizeCrop(el.crop);
    if (!crop || !image) return undefined;
    const nw = finite(image.naturalWidth) || finite(image.width);
    const nh = finite(image.naturalHeight) || finite(image.height);
    if (nw <= 0 || nh <= 0) return undefined;
    return { x: crop.x * nw, y: crop.y * nh, width: crop.width * nw, height: crop.height * nh };
};

export const cropToPixels = (crop: ImageCrop, nw: number, nh: number): PixelBox => ({
    x: crop.x * nw, y: crop.y * nh, width: crop.width * nw, height: crop.height * nh,
});

export const pixelsToCrop = (box: PixelBox, nw: number, nh: number): ImageCrop => ({
    x: box.x / nw, y: box.y / nh, width: box.width / nw, height: box.height / nh,
});

/**
 * Element changes for a new crop. The picture keeps its on-screen size and
 * position: the layer box shrinks or grows around the part that stays, the
 * way Figma / Canva crop works. Rotation and the rotation centre are taken
 * into account, and hand-set keyframe positions move with the layer.
 */
export const applyCrop = (
    el: DesignElement,
    nextCrop: ImageCrop | undefined,
): Partial<DesignElement> => {
    const prev = getCrop(el);
    const next = normalizeCrop(nextCrop) || FULL;
    const w = finite(el.width, 300) || 300;
    const h = finite(el.height, 200) || 200;
    // On-screen pixels per unit of crop fraction, per axis.
    const unitX = w / prev.width;
    const unitY = h / prev.height;
    const nextW = Math.max(1, round2(next.width * unitX));
    const nextH = Math.max(1, round2(next.height * unitY));

    // Where the new box's top-left sits in the old box (unrotated).
    const dx = (next.x - prev.x) * unitX;
    const dy = (next.y - prev.y) * unitY;
    // x / y is the rotation pivot (top-left + offset). Keep the picture
    // still: pivot' = pivot + R·(d + offset' − offset).
    const oldOffset = parseTransformOrigin(el.transformOrigin, w, h);
    const newOffset = parseTransformOrigin(el.transformOrigin, nextW, nextH);
    const vx = dx + newOffset.offsetX - oldOffset.offsetX;
    const vy = dy + newOffset.offsetY - oldOffset.offsetY;
    const angle = (finite(el.rotation) * Math.PI) / 180;
    const sx = finite(el.scaleX, 1) || 1;
    const sy = finite(el.scaleY, 1) || 1;
    const moveX = Math.cos(angle) * vx * sx - Math.sin(angle) * vy * sy;
    const moveY = Math.sin(angle) * vx * sx + Math.cos(angle) * vy * sy;

    const patch: Partial<DesignElement> = {
        crop: normalizeCrop(next),
        width: nextW,
        height: nextH,
        x: round2(finite(el.x) + moveX),
        y: round2(finite(el.y) + moveY),
    };
    if (el.anim?.keyframes?.some((k) => k.x !== undefined || k.y !== undefined)) {
        patch.anim = {
            ...el.anim,
            keyframes: el.anim.keyframes.map((k) => ({
                ...k,
                ...(k.x !== undefined ? { x: round2(k.x + moveX) } : {}),
                ...(k.y !== undefined ? { y: round2(k.y + moveY) } : {}),
            })),
        };
    }
    return patch;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * CSS for the exported banner: a cropped image is drawn as a background
 * scaled up and shifted so only the crop shows in the layer box.
 */
export const getCropBackgroundCss = (el: Pick<DesignElement, 'crop' | 'width' | 'height'>, url: string): string | null => {
    const crop = normalizeCrop(el.crop);
    if (!crop) return null;
    const w = finite(el.width, 300) || 300;
    const h = finite(el.height, 200) || 200;
    const fullW = w / crop.width;
    const fullH = h / crop.height;
    const px = (n: number) => `${round2(n)}px`;
    return [
        `background-image: url("${url}")`,
        'background-repeat: no-repeat',
        `background-size: ${px(fullW)} ${px(fullH)}`,
        `background-position: ${px(-crop.x * fullW)} ${px(-crop.y * fullH)}`,
    ].join('; ');
};

// ---------------------------------------------------------------------------
// Crop-box editing (used by the crop dialog), all in source-image pixels.
// ---------------------------------------------------------------------------

export type CropHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/** Smallest crop box side, in source pixels. */
export const MIN_CROP_PX = 8;

/**
 * The largest box with the given width / height ratio that fits in the
 * image, centred on the current box as far as the image allows (picking a
 * ratio starts from the biggest crop of that shape, as in Canva).
 */
export const fitAspect = (around: PixelBox, ratio: number, nw: number, nh: number): PixelBox => {
    const cx = around.x + around.width / 2;
    const cy = around.y + around.height / 2;
    const width = Math.min(nw, nh * ratio);
    const height = width / ratio;
    return {
        width,
        height,
        x: clamp(cx - width / 2, 0, nw - width),
        y: clamp(cy - height / 2, 0, nh - height),
    };
};

export const moveBox = (start: PixelBox, dx: number, dy: number, nw: number, nh: number): PixelBox => ({
    ...start,
    x: clamp(start.x + dx, 0, nw - start.width),
    y: clamp(start.y + dy, 0, nh - start.height),
});

/**
 * Resizes the crop box by dragging a handle `dx` / `dy` source pixels from
 * where the drag started. With a `ratio` the box keeps that shape: corners
 * stay anchored at the opposite corner, edges stay centred.
 */
export const resizeBox = (
    start: PixelBox,
    handle: CropHandle,
    dx: number,
    dy: number,
    nw: number,
    nh: number,
    ratio?: number,
): PixelBox => {
    const min = Math.min(MIN_CROP_PX, nw, nh);
    const left = start.x;
    const top = start.y;
    const right = start.x + start.width;
    const bottom = start.y + start.height;
    const movesW = handle.includes('w');
    const movesE = handle.includes('e');
    const movesN = handle.includes('n');
    const movesS = handle.includes('s');

    if (!ratio) {
        const x1 = movesW ? clamp(left + dx, 0, right - min) : left;
        const x2 = movesE ? clamp(right + dx, left + min, nw) : right;
        const y1 = movesN ? clamp(top + dy, 0, bottom - min) : top;
        const y2 = movesS ? clamp(bottom + dy, top + min, nh) : bottom;
        return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
    }

    const minW = Math.max(min, min * ratio);
    if ((movesW || movesE) && (movesN || movesS)) {
        // Corner: anchored at the opposite corner.
        const anchorX = movesW ? right : left;
        const anchorY = movesN ? bottom : top;
        const wantW = Math.abs((movesW ? left + dx : right + dx) - anchorX);
        const wantH = Math.abs((movesN ? top + dy : bottom + dy) - anchorY);
        const availW = movesW ? anchorX : nw - anchorX;
        const availH = movesN ? anchorY : nh - anchorY;
        const width = clamp(Math.max(wantW, wantH * ratio), Math.min(minW, availW), Math.min(availW, availH * ratio));
        const height = width / ratio;
        return {
            x: movesW ? anchorX - width : anchorX,
            y: movesN ? anchorY - height : anchorY,
            width,
            height,
        };
    }

    if (movesW || movesE) {
        // Side edge: width follows the pointer, height stays centred.
        const anchorX = movesW ? right : left;
        const cy = top + start.height / 2;
        const wantW = Math.abs((movesW ? left + dx : right + dx) - anchorX);
        const availW = movesW ? anchorX : nw - anchorX;
        const availH = 2 * Math.min(cy, nh - cy);
        const width = clamp(wantW, Math.min(minW, availW), Math.min(availW, availH * ratio));
        const height = width / ratio;
        return { x: movesW ? anchorX - width : anchorX, y: cy - height / 2, width, height };
    }

    // Top / bottom edge: height follows the pointer, width stays centred.
    const anchorY = movesN ? bottom : top;
    const cx = left + start.width / 2;
    const wantH = Math.abs((movesN ? top + dy : bottom + dy) - anchorY);
    const availH = movesN ? anchorY : nh - anchorY;
    const availW = 2 * Math.min(cx, nw - cx);
    const height = clamp(wantH, Math.min(minW / ratio, availH), Math.min(availH, availW / ratio));
    const width = height * ratio;
    return { x: cx - width / 2, y: movesN ? anchorY - height : anchorY, width, height };
};
