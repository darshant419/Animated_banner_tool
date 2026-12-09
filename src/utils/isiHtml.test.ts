import { describe, expect, it } from 'vitest';
import { normalizeLinkUrl, plainTextToIsiHtml } from './isiHtml';

describe('normalizeLinkUrl', () => {
    it('keeps safe URLs as they are', () => {
        expect(normalizeLinkUrl('https://example.com/pi.pdf')).toBe('https://example.com/pi.pdf');
        expect(normalizeLinkUrl('mailto:a@b.com')).toBe('mailto:a@b.com');
        expect(normalizeLinkUrl('tel:+18005551234')).toBe('tel:+18005551234');
        expect(normalizeLinkUrl('#')).toBe('#');
    });

    it('adds https:// to bare domains and mailto: to emails', () => {
        expect(normalizeLinkUrl('  www.fda.gov/medwatch ')).toBe('https://www.fda.gov/medwatch');
        expect(normalizeLinkUrl('safety@example.com')).toBe('mailto:safety@example.com');
    });

    it('rejects empty and unsafe values', () => {
        expect(normalizeLinkUrl('')).toBe('');
        expect(normalizeLinkUrl('javascript:alert(1)')).toBe('');
        expect(normalizeLinkUrl('data:text/html,x')).toBe('');
        expect(normalizeLinkUrl('not a url')).toBe('');
    });
});

describe('plainTextToIsiHtml', () => {
    it('makes paragraphs from blank-line separated blocks', () => {
        expect(plainTextToIsiHtml('First para\n\nSecond para')).toBe('<p>First para</p><p>Second para</p>');
    });

    it('keeps single line breaks inside a paragraph', () => {
        expect(plainTextToIsiHtml('Line one\r\nLine two')).toBe('<p>Line one<br>Line two</p>');
    });

    it('turns bullet lines into a list', () => {
        expect(plainTextToIsiHtml('Warnings\n• Dyslipidemia\n- Toxicity\n1. Other')).toBe(
            '<p>Warnings</p><ul><li>Dyslipidemia</li><li>Toxicity</li><li>Other</li></ul>',
        );
    });

    it('escapes HTML in the pasted text', () => {
        expect(plainTextToIsiHtml('a <b> & c >1%')).toBe('<p>a &lt;b&gt; &amp; c &gt;1%</p>');
    });
});
