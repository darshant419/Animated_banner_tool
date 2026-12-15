import type { CornerRadii, DesignElement } from '../store/designStore';

/** Corner order used everywhere (Konva and the CSS shorthand agree). */
export const CORNERS = [
    { key: 'tl', label: 'Top left' },
    { key: 'tr', label: 'Top right' },
    { key: 'br', label: 'Bottom right' },
    { key: 'bl', label: 'Bottom left' },
] as const;

const clean = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};

/** True when the element sets its corners one by one. */
export const hasCornerRadii = (el: Pick<DesignElement, 'cornerRadii'>): boolean =>
    Array.isArray(el.cornerRadii) && el.cornerRadii.length === 4;

/** The four corner radii (top left, top right, bottom right, bottom left). */
export const getCornerRadii = (el: Pick<DesignElement, 'cornerRadius' | 'cornerRadii'>): CornerRadii => {
    if (hasCornerRadii(el)) return el.cornerRadii!.map(clean) as CornerRadii;
    const r = clean(el.cornerRadius);
    return [r, r, r, r];
};

/** Konva `cornerRadius`: one number when all corners match, else the array. */
export const getKonvaCornerRadius = (el: Pick<DesignElement, 'cornerRadius' | 'cornerRadii'>): number | number[] => {
    const radii = getCornerRadii(el);
    return radii.every((r) => r === radii[0]) ? radii[0] : radii;
};

/** CSS `border-radius` value, e.g. `8px` or `12px 0px 12px 0px`. */
export const getCornerRadiusCss = (el: Pick<DesignElement, 'cornerRadius' | 'cornerRadii'>): string => {
    const radii = getCornerRadii(el);
    return radii.every((r) => r === radii[0]) ? `${radii[0]}px` : radii.map((r) => `${r}px`).join(' ');
};

/** Patch that switches between one radius for all corners and four separate ones. */
export const toggleCornerRadii = (el: Pick<DesignElement, 'cornerRadius' | 'cornerRadii'>): Partial<DesignElement> => {
    if (hasCornerRadii(el)) {
        // Back to one value: keep the largest corner so the shape stays rounded.
        return { cornerRadius: Math.max(...getCornerRadii(el)), cornerRadii: undefined };
    }
    return { cornerRadii: getCornerRadii(el) };
};

/** Patch setting corner `index` (0 = top left, clockwise). */
export const setCornerRadius = (
    el: Pick<DesignElement, 'cornerRadius' | 'cornerRadii'>,
    index: number,
    value: number,
): Partial<DesignElement> => {
    const radii = [...getCornerRadii(el)] as CornerRadii;
    radii[index] = clean(value);
    return { cornerRadii: radii };
};
