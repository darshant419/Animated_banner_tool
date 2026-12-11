import { describe, it, expect } from 'vitest';
import { buildBannerPackage } from '../utils/bannerPackage';
import { buildClickTagDeclarations, buildClickTagPlan, buildIsiBoxCss, buildIsiColorCss, linkKey } from '../utils/bannerExport';
import { ELZONRIS_DR_ERBA_TEMPLATE } from './elzonrisDrErbaTemplate';
import { ELZONRIS_GREEN, ELZONRIS_GREY } from './elzonrisIsi';
import { BANNER_TEMPLATES, getTemplateById } from './emrTemplates';
import type { DesignElement } from '../store/designStore';

const build = (elements: DesignElement[]) =>
    buildBannerPackage({
        canvasWidth: 300,
        canvasHeight: 250,
        canvasBackground: '#ffffff',
        totalDuration: 15,
        loop: false,
        elements,
    });

describe('buildIsiColorCss', () => {
    it('adds nothing when no copy colour is set (standard ISI look)', () => {
        expect(buildIsiColorCss('isi', {})).toEqual([]);
    });

    it('scopes heading, body, bullet and link colours to the tray', () => {
        expect(
            buildIsiColorCss('isi', { isiHeadingColor: '#009877', isiTextColor: '#707070', isiBulletColor: '#707070', isiLinkColor: '#009877' }),
        ).toEqual([
            '#isi .isi h2 { color: #009877; }',
            '#isi .isi p, #isi .isi ul { color: #707070; }',
            '#isi .isi ul li::before { color: #707070; }',
            '#isi .isi a { color: #009877; }',
        ]);
    });

    it('ignores values that are not colours', () => {
        expect(buildIsiColorCss('isi', { isiHeadingColor: 'red; } body { display: none' })).toEqual([]);
    });
});

describe('buildIsiBoxCss', () => {
    it('leaves trays without a padding on the base stylesheet', () => {
        expect(buildIsiBoxCss('isi', { width: 300 })).toEqual([]);
    });

    it('lays the copy out like the canvas overlay once a padding is set', () => {
        expect(buildIsiBoxCss('isi', { width: 300, isiPaddingTop: 0, isiPaddingRight: 4, isiPaddingBottom: 10, isiPaddingLeft: 10 })).toEqual([
            '#isi .isi { box-sizing: border-box; width: 286px; padding: 0px 4px 10px 10px; }',
        ]);
        expect(buildIsiBoxCss('isi', { width: 300, isiPadding: 6, isiPaddingLeft: 12 })).toEqual([
            '#isi .isi { box-sizing: border-box; width: 286px; padding: 6px 6px 6px 12px; }',
        ]);
    });
});

describe('PI strip text around the link', () => {
    const strip: DesignElement = {
        id: 'pi', type: 'piStrip', x: 150, y: 180, width: 300, height: 16,
        piPrefix: 'Please see Full ', text: 'Prescribing Information', piSuffix: ', including Boxed WARNING',
        fontSize: 7, linkUrl: 'http://pi.elzonris.com/', linkClickTag: 'clickTag2',
    };

    it('links only the label', async () => {
        const pkg = await build([strip]);

        expect(pkg.html).toMatch(
            /<span class="pi-label">Please see Full <a [^>]*clickTag2[^>]*>Prescribing Information<\/a>, including Boxed WARNING<\/span>/,
        );
        expect(pkg.css).toContain('#el-pi.pi-strip .pi-label { white-space: pre-wrap; }');
        // id and class sit on the same <div>: the rules must be compound selectors.
        expect(pkg.css).toMatch(/#el-pi\.pi-strip \{[^}]*background: #E8FFF9;[^}]*font-size: 7px;/);
        expect(pkg.css).not.toContain('#el-pi .pi-strip');
        // ...and must not stretch the strip over its own 16px box.
        expect(pkg.css).not.toMatch(/#el-pi\.pi-strip \{[^}]*height: 100%/);
    });

    it('escapes the plain text', async () => {
        const pkg = await build([{ ...strip, piPrefix: '<b>x</b> ' }]);

        expect(pkg.html).toContain('&lt;b&gt;x&lt;/b&gt; ');
    });

    it('keeps the old markup when there is no text around the link', async () => {
        const pkg = await build([{ ...strip, piPrefix: undefined, piSuffix: undefined, linkUrl: undefined }]);

        expect(pkg.html).toContain('<div id="el-pi" class="pi-strip">Prescribing Information</div>');
    });
});

describe('clickTag4', () => {
    it('is declared only when a link uses it', () => {
        expect(buildClickTagDeclarations([])).toHaveLength(3);
        expect(buildClickTagDeclarations([{ name: 'clickTag4', url: 'https://d.com/' }])).toEqual([
            'var clickTag1 = "#";',
            'var clickTag2 = "#";',
            'var clickTag3 = "#";',
            'var clickTag4 = "https://d.com/";',
        ]);
    });

    it('is never handed out by Auto', () => {
        const plan = buildClickTagPlan(
            ['a', 'b', 'c', 'd'].map((n) => ({ elementId: n, slot: 'box' as const, url: `https://${n}.com/`, target: '_blank' as const })),
        );

        expect(plan.declarations.map((d) => d.name)).toEqual(['clickTag1', 'clickTag2', 'clickTag3']);
        expect(plan.byElementSlot[linkKey('d', 'box')].name).toBeUndefined();
    });
});

describe('ELZONRIS Dr. Erba template', () => {
    const t = ELZONRIS_DR_ERBA_TEMPLATE;
    const byId = (id: string) => t.elements.find((el) => el.id === id)!;

    it('is a built-in template that files new banners under Elzonris', () => {
        expect(getTemplateById(t.id)).toBe(t);
        expect(BANNER_TEMPLATES).toContain(t);
        expect(t.client).toBe('Elzonris');
        expect([t.width, t.height, t.loop]).toEqual([300, 250, false]);
    });

    it('fades the frames on the original timeline', () => {
        // [enter start, exit start] — GSAP: 0.9s fades.
        const frame = (id: string) => {
            const el = byId(id);
            const enter = el.enterDelay!;
            const exit = el.exitAnimation ? enter + el.animationDuration! + el.exitDelay! : undefined;
            return [enter, exit && Math.round(exit * 10) / 10];
        };

        expect(frame('elz-frame1')).toEqual([1.5, 3.6]);
        expect(frame('elz-disclosure')).toEqual([1.5, 3.6]);
        expect(frame('elz-watch-now')).toEqual([2, 3.6]);
        expect(frame('elz-frame2')).toEqual([4, 8.6]);
        expect(frame('elz-frame3')).toEqual([9, 12.6]);
        expect(frame('elz-frame4')).toEqual([13, undefined]);
        expect(frame('elz-cta')).toEqual([13.9, undefined]);
        expect(byId('elz-isi').isiStartDelay).toBe(15);
    });

    it('exports the Elzonris ISI colours, the PI bar and all four click tags', async () => {
        const pkg = await build(t.elements);

        expect(pkg.css).toContain(`#el-elz-isi .isi h2 { color: ${ELZONRIS_GREEN}; }`);
        expect(pkg.css).toContain(`#el-elz-isi .isi p, #el-elz-isi .isi ul { color: ${ELZONRIS_GREY}; }`);
        expect(pkg.css).toContain(`#el-elz-isi .iScrollVerticalScrollbar { background-color: ${ELZONRIS_GREEN};`);
        expect(pkg.html).toContain('Please see Full <a ');
        expect(pkg.html).toContain('var clickTag1 = "https://elzonris.com/hcp/expert-video?chapterno=5');
        expect(pkg.html).toContain('var clickTag2 = "http://pi.elzonris.com/";');
        expect(pkg.html).toContain('var clickTag3 = "https://www.fda.gov/safety/medwatch');
        expect(pkg.html).toContain('var clickTag4 = "https://stemline.com/state-disclosures/');
        expect(pkg.html).toContain("window.open(window.clickTag4, '_blank')");
    });
});
