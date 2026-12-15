import type { DesignElement } from '../store/designStore';
import { getElementTransformOffset, parseTransformOrigin } from './keyframes';

/**
 * Figma-style X / Y.
 *
 * The store, the canvas and the export place a layer by its pivot (the
 * transform origin, the centre by default), so `el.x` / `el.y` are the pivot's
 * position. Figma, like most design tools, shows the box's top-left corner
 * instead. These helpers convert between the two so the X / Y fields in the
 * properties panel read and accept the same numbers as a Figma artboard.
 *
 * For a rotated layer the corner is the box's own top-left corner after the
 * rotation, which is what Figma reports too.
 */

const finite = (v: unknown, fallback = 0): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
// Stored positions keep more precision than the 2 decimals shown, so a typed X reads back exactly.
const round4 = (n: number) => Math.round(n * 10000) / 10000;

type Angle = { rotation?: number };

/** Rotates (and scales by the layer's own scale) a box-space vector into canvas space. */
const toCanvas = (el: DesignElement, vx: number, vy: number, rotation?: number): { dx: number; dy: number } => {
    const angle = (finite(rotation ?? el.rotation) * Math.PI) / 180;
    const sx = finite(el.scaleX, 1) || 1;
    const sy = finite(el.scaleY, 1) || 1;
    return {
        dx: Math.cos(angle) * vx * sx - Math.sin(angle) * vy * sy,
        dy: Math.sin(angle) * vx * sx + Math.cos(angle) * vy * sy,
    };
};

/** Vector from the box's top-left corner to its pivot, in canvas space. */
const pivotFromCorner = (el: DesignElement, rotation?: number) => {
    const { offsetX, offsetY } = getElementTransformOffset(el);
    return toCanvas(el, offsetX, offsetY, rotation);
};

/**
 * The box's top-left corner for a pivot position (the element's own x / y by
 * default, or a pose sampled from its animation).
 */
export const getBoxCorner = (
    el: DesignElement,
    pose?: { x: number; y: number } & Angle,
): { x: number; y: number } => {
    const x = finite(pose ? pose.x : el.x);
    const y = finite(pose ? pose.y : el.y);
    const { dx, dy } = pivotFromCorner(el, pose?.rotation);
    return { x: round2(x - dx), y: round2(y - dy) };
};

/** The pivot coordinate (x or y) that puts the box's top-left corner at `value`. */
export const cornerToPivot = (
    el: DesignElement,
    axis: 'x' | 'y',
    value: number,
    rotation?: number,
): number => {
    const { dx, dy } = pivotFromCorner(el, rotation);
    return round4(finite(value) + (axis === 'x' ? dx : dy));
};

/** Moves the layer and its hand-set keyframe positions by (dx, dy). */
const movePatch = (el: DesignElement, dx: number, dy: number): Partial<DesignElement> => {
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return {};
    const patch: Partial<DesignElement> = {
        x: round4(finite(el.x) + dx),
        y: round4(finite(el.y) + dy),
    };
    if (el.anim?.keyframes?.some((k) => k.x !== undefined || k.y !== undefined)) {
        patch.anim = {
            ...el.anim,
            keyframes: el.anim.keyframes.map((k) => ({
                ...k,
                ...(k.x !== undefined ? { x: round4(k.x + dx) } : {}),
                ...(k.y !== undefined ? { y: round4(k.y + dy) } : {}),
            })),
        };
    }
    return patch;
};

/**
 * A new width / height that keeps the box's top-left corner where it is, the
 * way Figma resizes from the W / H fields. Without this the box would grow
 * around its pivot and the X / Y typed in a moment ago would drift.
 */
export const resizeKeepingCorner = (
    el: DesignElement,
    size: { width?: number; height?: number },
): Partial<DesignElement> => {
    if (size.width === undefined && size.height === undefined) return {};
    if (el.type === 'isiScroll') return { ...size };
    const before = getElementTransformOffset(el);
    const after = getElementTransformOffset({ ...el, ...size });
    const { dx, dy } = toCanvas(el, after.offsetX - before.offsetX, after.offsetY - before.offsetY);
    return { ...size, ...movePatch(el, dx, dy) };
};

/**
 * A new pivot (transform origin) that leaves the layer where it is on the
 * canvas: x / y follow the pivot to its new spot inside the box.
 */
export const changePivotKeepingBox = (el: DesignElement, transformOrigin: string): Partial<DesignElement> => {
    if (el.type === 'isiScroll') return { transformOrigin };
    const w = finite(el.width) || 300;
    const h = finite(el.height) || (el.type === 'text' ? 60 : 200);
    const before = parseTransformOrigin(el.transformOrigin, w, h);
    const after = parseTransformOrigin(transformOrigin, w, h);
    const { dx, dy } = toCanvas(el, after.offsetX - before.offsetX, after.offsetY - before.offsetY);
    return { transformOrigin, ...movePatch(el, dx, dy) };
};
