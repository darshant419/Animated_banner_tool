import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { COLOR_PALETTES, collectUsedColors, getColorPalette, normalizeHex, sameColor } from './colorPalettes';

describe('color palettes', () => {
    it('has a basic palette and one per brand, all with valid, distinct colours', () => {
        expect(COLOR_PALETTES.map((p) => p.id)).toEqual(['basic', 'orserdu', 'elzonris', 'geron']);
        COLOR_PALETTES.forEach((p) => {
            p.colors.forEach((c) => expect(normalizeHex(c.hex)).toBe(c.hex));
            expect(new Set(p.colors.map((c) => c.hex)).size).toBe(p.colors.length);
        });
    });

    it('falls back to the basic palette for an unknown id', () => {
        expect(getColorPalette('geron').name).toBe('Geron');
        expect(getColorPalette('nope').id).toBe('basic');
        expect(getColorPalette(null).id).toBe('basic');
    });

    it('normalizes and compares hex colours', () => {
        expect(normalizeHex('#abc')).toBe('#AABBCC');
        expect(normalizeHex(' #083887 ')).toBe('#083887');
        expect(normalizeHex('red')).toBeNull();
        expect(normalizeHex('rgba(0,0,0,0.5)')).toBeNull();
        expect(sameColor('#ff6900', '#FF6900')).toBe(true);
        expect(sameColor('#fff', '#ffffff')).toBe(true);
        expect(sameColor('transparent', 'transparent')).toBe(false);
    });

    it('collects the colours a banner uses, most used first', () => {
        const els = [
            { id: 'a', type: 'text', x: 0, y: 0, fill: '#083887' },
            { id: 'b', type: 'rect', x: 0, y: 0, fill: '#ff6900', stroke: '#083887' },
            { id: 'c', type: 'isiScroll', x: 0, y: 0, isiHeadingColor: '#083887', isiLinkColor: 'blue' },
        ] as DesignElement[];
        expect(collectUsedColors(els)).toEqual(['#083887', '#FF6900']);
        expect(collectUsedColors(els, 1)).toEqual(['#083887']);
    });
});
