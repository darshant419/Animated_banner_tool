import type { DesignElement } from '../store/designStore';

/*
 * Named colour presets for the colour fields. A palette per brand (kept in
 * step with the brand templates and ISI styles) plus a general one.
 */

export interface ColorPreset {
    name: string;
    hex: string;
}

export interface ColorPalette {
    id: string;
    name: string;
    colors: ColorPreset[];
}

export const COLOR_PALETTES: ColorPalette[] = [
    {
        id: 'basic',
        name: 'Basic',
        colors: [
            { name: 'Primary green', hex: '#006937' },
            { name: 'Secondary teal', hex: '#61AE99' },
            { name: 'Accent yellow', hex: '#FFCC00' },
            { name: 'Black', hex: '#000000' },
            { name: 'Gray', hex: '#4D4D4D' },
            { name: 'Dark teal', hex: '#00594F' },
            { name: 'Magenta', hex: '#E5007E' },
            { name: 'Blue', hex: '#1F3A5F' },
            { name: 'White', hex: '#FFFFFF' },
            { name: 'Light gray', hex: '#F2F2F2' },
        ],
    },
    {
        id: 'orserdu',
        name: 'Orserdu',
        colors: [
            { name: 'Primary green', hex: '#006937' },
            { name: 'Secondary teal', hex: '#61AE99' },
            { name: 'Mint', hex: '#E8FFF9' },
            { name: 'Black', hex: '#000000' },
            { name: 'White', hex: '#FFFFFF' },
            { name: 'Light gray', hex: '#F2F2F2' },
        ],
    },
    {
        id: 'elzonris',
        name: 'Elzonris',
        colors: [
            { name: 'Elzonris green', hex: '#009877' },
            { name: 'Gray', hex: '#707070' },
            { name: 'Pale green', hex: '#DBF1EC' },
            { name: 'Light gray', hex: '#F2F2F2' },
            { name: 'Black', hex: '#000000' },
            { name: 'White', hex: '#FFFFFF' },
        ],
    },
    {
        id: 'geron',
        name: 'Geron',
        colors: [
            { name: 'Navy', hex: '#083887' },
            { name: 'Orange', hex: '#FF6900' },
            { name: 'PI blue', hex: '#3953FF' },
            { name: 'Link blue', hex: '#0070E0' },
            { name: 'Charcoal', hex: '#3F3E3E' },
            { name: 'Scroll gray', hex: '#D9DAD8' },
            { name: 'Black', hex: '#000000' },
            { name: 'White', hex: '#FFFFFF' },
        ],
    },
];

export const getColorPalette = (id: string | null | undefined): ColorPalette =>
    COLOR_PALETTES.find((p) => p.id === id) ?? COLOR_PALETTES[0];

const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#[0-9a-f]{3}$/i;

/** '#abc' / '#AABBCC' → '#AABBCC'; anything else (names, rgba, gradients) → null. */
export const normalizeHex = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const v = value.trim();
    if (HEX6.test(v)) return v.toUpperCase();
    if (HEX3.test(v)) return ('#' + v.slice(1).split('').map((c) => c + c).join('')).toUpperCase();
    return null;
};

export const sameColor = (a: string, b: string) => {
    const na = normalizeHex(a);
    return !!na && na === normalizeHex(b);
};

const COLOR_KEYS = [
    'fill', 'stroke', 'gradientStart', 'gradientEnd', 'shadowColor', 'piBackground',
    'isiHeadingColor', 'isiTextColor', 'isiBulletColor', 'isiLinkColor', 'isiBackgroundColor',
    'isiScrollbarColor', 'isiScrollbarTrackColor',
] as const;

/** The distinct colours the banner's layers already use, most used first. */
export const collectUsedColors = (elements: DesignElement[], limit = 16): string[] => {
    const counts = new Map<string, number>();
    elements.forEach((el) => {
        const record = el as unknown as Record<string, unknown>;
        COLOR_KEYS.forEach((key) => {
            const hex = normalizeHex(record[key]);
            if (hex) counts.set(hex, (counts.get(hex) ?? 0) + 1);
        });
    });
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([hex]) => hex);
};
