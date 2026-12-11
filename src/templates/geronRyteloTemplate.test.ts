import { describe, it, expect } from 'vitest';
import { buildBannerPackage } from '../utils/bannerPackage';
import { ISI_LOGO_MARKER, buildIsiFontCss, getIsiThumbSize, splitAtIsiLogoMarker } from '../utils/bannerExport';
import { GERON_RYTELO_TEMPLATE } from './geronRyteloTemplate';
import { GERON_ISI, GERON_NAVY, GERON_PI_BLUE } from './geronIsi';
import { ELZONRIS_ISI } from './elzonrisIsi';
import { BANNER_TEMPLATES, getTemplateById } from './emrTemplates';
import { ISI_LIBRARY, findIsiLibraryEntry } from './isiLibrary';
import { createDockedPiStrip, isiContentPatch } from './isiContent';
import { DEFAULT_CLIENTS } from '../services/projectFolders';
import type { DesignElement } from '../store/designStore';

const build = (elements: DesignElement[]) =>
    buildBannerPackage({
        canvasWidth: 300,
        canvasHeight: 250,
        canvasBackground: '#ffffff',
        totalDuration: 17,
        loop: false,
        elements,
    });

describe('ISI helpers used by Geron', () => {
    it('applies the ISI font to the copy only when one is set', () => {
        expect(buildIsiFontCss('isi', {})).toEqual([]);
        expect(buildIsiFontCss('isi', { isiFontFamily: "'Source Sans 3', sans-serif" })).toEqual([
            "#isi .isi h2, #isi .isi p, #isi .isi ul { font-family: 'Source Sans 3', sans-serif; }",
        ]);
        expect(buildIsiFontCss('isi', { isiFontFamily: 'x; } body { color: red' })).toEqual([]);
    });

    it('reads the thumb size, 6 × 13 by default', () => {
        expect(getIsiThumbSize({})).toEqual({ width: 6, height: 13 });
        expect(getIsiThumbSize({ isiScrollbarThumbWidth: 7, isiScrollbarThumbHeight: 19 })).toEqual({ width: 7, height: 19 });
    });

    it('splits the copy at the logo marker', () => {
        expect(splitAtIsiLogoMarker('<p>a</p>')).toBeNull();
        expect(splitAtIsiLogoMarker(`<p>a</p><div>${ISI_LOGO_MARKER}</div><p>b</p>`)).toEqual(['<p>a</p><div>', '</div><p>b</p>']);
    });
});

describe('Geron_ISI', () => {
    it('is in the ISI library with the Geron copy and look', () => {
        expect(ISI_LIBRARY).toContain(GERON_ISI);
        expect(GERON_ISI.name).toBe('Geron_ISI');
        const text = GERON_ISI.content.isiText!;
        expect(text).toContain('IMPORTANT SAFETY INFORMATION');
        expect(text).toContain('Thrombocytopenia');
        expect(text).toContain('C-US-RYT-IM-0395');
        expect(text).not.toMatch(/ELZONRIS|ORSERDU/);
        expect(GERON_ISI.content).toMatchObject({ isiHeadingColor: GERON_NAVY, isiScrollbarThumbHeight: 19, isiLogoWidth: 130 });
    });

    it('puts the Geron logo above the copyright lines', () => {
        const [before, after] = splitAtIsiLogoMarker(GERON_ISI.content.isiText!)!;
        expect(before).toContain('References:');
        expect(after).toContain('© 2026 Geron Corp.'.replace('©', '&copy;'));
    });

    it('comes with a blue Prescribing Information bar pinned on the tray', () => {
        const strip = createDockedPiStrip(GERON_ISI, { id: 'isi', x: 0, y: 162, width: 300 }, 'pi')!;
        expect(strip).toMatchObject({ type: 'piStrip', dockedIsiId: 'isi', width: 300, height: 20, piBackground: GERON_PI_BLUE, piUnderline: false });
        expect(createDockedPiStrip(ELZONRIS_ISI, { id: 'isi', x: 0, y: 162, width: 300 }, 'pi')).toBeNull();
    });

    it('switching to another ISI drops the Geron font and thumb', () => {
        const tray = { id: 'isi', type: 'isiScroll', x: 0, y: 162, width: 300, height: 88, ...GERON_ISI.content } as DesignElement;
        const next = { ...tray, ...isiContentPatch(ELZONRIS_ISI) };
        expect(next.isiFontFamily).toBeUndefined();
        expect(next.isiScrollbarThumbHeight).toBeUndefined();
        expect(next.name).toBe('Elzonris_ISI');
    });
});

describe('Geron RYTELO template', () => {
    const t = GERON_RYTELO_TEMPLATE;
    const byId = (id: string) => t.elements.find((el) => el.id === id)!;

    it('is a built-in template filed under Geron, a default client folder', () => {
        expect(getTemplateById(t.id)).toBe(t);
        expect(BANNER_TEMPLATES[0]).toBe(t);
        expect(t.client).toBe('Geron');
        expect(DEFAULT_CLIENTS).toContain('Geron');
    });

    it('uses Geron_ISI, sliding up at 4.4s, with its PI bar pinned on top', () => {
        const isi = byId('ger-isi');
        expect(findIsiLibraryEntry(isi)).toBe(GERON_ISI);
        expect(isi.name).toBe('Geron_ISI');
        expect(isi.anim!.keyframes.map((k) => [k.time, k.y])).toEqual([[0, 250], [4.4, 250], [5.6, 162]]);
        expect(byId('ger-pi').dockedIsiId).toBe('ger-isi');
    });

    it('fades the frames on the original timeline', () => {
        const window = (id: string) => {
            const el = byId(id);
            const out = el.exitAnimation ? Math.round((el.enterDelay! + el.animationDuration! + el.exitDelay!) * 10) / 10 : undefined;
            return [el.enterDelay, out];
        };
        expect(window('ger-headline')).toEqual([1.5, 3]);
        expect(window('ger-indication')).toEqual([3.7, 7]);
        expect(window('ger-result-rytelo')).toEqual([8.7, 11]);
        expect(window('ger-cta')).toEqual([9.5, undefined]);
        expect(window('ger-nccn-copy')).toEqual([11.7, undefined]);
    });

    it('exports the Geron ISI look and all four click tags', async () => {
        const pkg = await build(t.elements);

        expect(pkg.css).toContain(`#el-ger-isi .isi h2 { color: ${GERON_NAVY}; }`);
        expect(pkg.css).toContain("#el-ger-isi .isi h2, #el-ger-isi .isi p, #el-ger-isi .isi ul { font-family: 'Source Sans 3', sans-serif; }");
        expect(pkg.css).toContain('width: 7px !important; height: 19px !important;');
        expect(pkg.html).toContain('fonts.googleapis.com');
        // Logo inside the copy, not after it.
        expect(pkg.html).toMatch(/References:[\s\S]*class="isi-logo"[\s\S]*&copy; 2026 Geron Corp\./);
        // Blue PI bar pinned in the tray, without underline.
        expect(pkg.html).toContain('<div class="patient_link"');
        expect(pkg.css).toContain('#el-ger-isi .patient_link a { color: inherit; text-decoration: none; }');
        expect(pkg.html).toContain('var clickTag1 = "https://www.rytelohcp.com/";');
        expect(pkg.html).toContain('var clickTag2 = "https://www.fda.gov/safety/medwatch');
        expect(pkg.html).toContain('var clickTag3 = "https://pi.geron.com/products/US/pi/rytelo_pi.pdf";');
        expect(pkg.html).toContain('var clickTag4 = "https://pi.geron.com/products/US/pi/rytelo_mg.pdf";');
    });
});
