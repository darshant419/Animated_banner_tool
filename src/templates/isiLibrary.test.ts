import { describe, it, expect } from 'vitest';
import { ELZONRIS_ISI, ISI_LIBRARY, ORSERDU_ISI, findIsiLibraryEntry, getIsiLibraryEntry } from './isiLibrary';
import { isiContentPatch } from './isiContent';
import { ELZONRIS_DR_ERBA_TEMPLATE } from './elzonrisDrErbaTemplate';
import { createIsiPreset } from '../utils/isiPreset';
import type { DesignElement } from '../store/designStore';

describe('ISI library', () => {
    it('offers Elzonris_ISI with the copy from the Elzonris banner', () => {
        expect(getIsiLibraryEntry('elzonris')).toBe(ELZONRIS_ISI);
        expect(ELZONRIS_ISI.name).toBe('Elzonris_ISI');
        const text = ELZONRIS_ISI.content.isiText!;
        expect(text).toContain('ELZONRIS is a CD123-directed cytotoxin');
        expect(text).toContain('Boxed WARNING: CAPILLARY LEAK SYNDROME');
        expect(text).toContain('MAT-US-TAG-00106-v2');
        expect(text).not.toContain('ORSERDU');
        expect(ELZONRIS_ISI.content).toMatchObject({ isiHeadingColor: '#009877', isiTextColor: '#707070', isiScrollbarColor: '#009877' });
    });

    it('has unique ids and names', () => {
        expect(new Set(ISI_LIBRARY.map((e) => e.id)).size).toBe(ISI_LIBRARY.length);
        expect(new Set(ISI_LIBRARY.map((e) => e.name)).size).toBe(ISI_LIBRARY.length);
    });

    it('recognises the content a tray shows', () => {
        expect(findIsiLibraryEntry({ isiText: ELZONRIS_ISI.content.isiText })).toBe(ELZONRIS_ISI);
        expect(findIsiLibraryEntry({ isiText: '<p>edited</p>' })).toBeUndefined();
    });

    it('switching content renames the tray and leaves nothing of the old look', () => {
        const tray: DesignElement = {
            id: 'isi', type: 'isiScroll', x: 0, y: 162, width: 300, height: 88,
            ...ELZONRIS_ISI.content, isiStartDelay: 15, isiScrollDuration: 100,
        };
        const next = { ...tray, ...isiContentPatch(ORSERDU_ISI) };

        expect(next.name).toBe('Orserdu_ISI');
        expect(next.isiText).toBe(ORSERDU_ISI.content.isiText);
        expect(next.isiHeadingColor).toBeUndefined();
        expect(next.isiLogoSrc).toBeUndefined();
        expect(next.isiTextClickTags).toBeUndefined();
        // Geometry and scroll timing belong to the banner.
        expect([next.y, next.height, next.isiStartDelay, next.isiScrollDuration]).toEqual([162, 88, 15, 100]);
    });

    it('a new tray from the ISI button carries the entry', () => {
        const preset = createIsiPreset(300, ELZONRIS_ISI);

        expect(preset.name).toBe('Elzonris_ISI');
        expect(preset.isiText).toBe(ELZONRIS_ISI.content.isiText);
        expect(preset.isiLogoSrc).toBe(ELZONRIS_ISI.content.isiLogoSrc);
        expect(createIsiPreset(300).name).toBe('ISI');
    });

    it('the Elzonris template uses Elzonris_ISI', () => {
        const isi = ELZONRIS_DR_ERBA_TEMPLATE.elements.find((el) => el.type === 'isiScroll')!;

        expect(isi.name).toBe('Elzonris_ISI');
        expect(findIsiLibraryEntry(isi)).toBe(ELZONRIS_ISI);
        expect(isi.isiStartDelay).toBe(15);
    });
});
