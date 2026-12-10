import type { DesignElement } from '../store/designStore';
import { getElementTransformOffset } from './keyframes';

/**
 * Calculates a safe on-canvas position for a newly added element so it always
 * appears within the visible area of the current artboard, regardless of banner
 * size.
 *
 * - ISI tray: docked at the bottom of the canvas, centered horizontally.
 * - PI strip: docked near the top, centered horizontally.
 * - Everything else: centered horizontally, placed in the upper-middle vertically,
 *   clamped so the element never extends beyond the canvas edges.
 *
 * The box is laid out by its top-left corner, but the returned x/y is the
 * element's pivot (its transform origin, the centre by default), because that
 * is what the canvas and the export position elements by.
 *
 * @param canvasWidth  Current artboard width
 * @param canvasHeight Current artboard height
 * @param el           Element being added (type + width/height, optional transformOrigin)
 * @returns { x, y } pivot position within canvas bounds
 */
export function getSafeElementPosition(
    canvasWidth: number,
    canvasHeight: number,
    el: Pick<DesignElement, 'type' | 'width' | 'height'> & Partial<Pick<DesignElement, 'transformOrigin'>>,
): { x: number; y: number } {
    const w = Number(el.width) || 300;
    const h = Number(el.height) || 200;
    const cw = Math.max(canvasWidth, 1);
    const ch = Math.max(canvasHeight, 1);

    let left: number;
    let top: number;
    if (el.type === 'isiScroll') {
        // ISI tray: dock at the bottom of the canvas so it's always visible.
        left = Math.max(0, (cw - w) / 2);
        top = Math.max(0, ch - h);
    } else if (el.type === 'piStrip') {
        // PI strip: dock near the top of the canvas.
        left = Math.max(0, (cw - w) / 2);
        top = Math.max(0, ch * 0.05);
    } else {
        // Default: center horizontally, place in the upper-middle vertically,
        // clamped so the element doesn't extend past the right or bottom edge.
        left = Math.max(0, (cw - w) / 2);
        top = Math.max(0, ch * 0.2);
        if (top + h > ch) top = Math.max(0, ch - h);
        if (left + w > cw) left = Math.max(0, cw - w);
    }

    const { offsetX, offsetY } = getElementTransformOffset({
        id: '',
        type: el.type,
        x: 0,
        y: 0,
        width: w,
        height: h,
        transformOrigin: el.transformOrigin,
    } as DesignElement);
    return { x: left + offsetX, y: top + offsetY };
}

/**
 * Size for a newly added image or video: its real pixel size, scaled down
 * (keeping its proportions) only when it is bigger than the banner, so the
 * whole picture is visible. A 2x asset made for the banner (600×500 for a
 * 300×250) therefore comes in at exactly the banner size. Small images are
 * never enlarged.
 */
export function fitMediaToCanvas(
    naturalWidth: number,
    naturalHeight: number,
    canvasWidth: number,
    canvasHeight: number,
): { width: number; height: number } {
    const nw = Number(naturalWidth) > 0 ? Number(naturalWidth) : 1;
    const nh = Number(naturalHeight) > 0 ? Number(naturalHeight) : 1;
    const cw = Math.max(Number(canvasWidth) || 0, 1);
    const ch = Math.max(Number(canvasHeight) || 0, 1);
    const scale = Math.min(1, cw / nw, ch / nh);
    if (scale === 1) return { width: nw, height: nh };
    const round = (v: number) => Math.max(1, Math.round(v * 100) / 100);
    return { width: round(nw * scale), height: round(nh * scale) };
}
