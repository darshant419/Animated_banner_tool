/**
 * Helpers for the ISI rich-text editor.
 *
 * ISI copy is stored as HTML (`el.isiText`) and styled in the export by the
 * `.isi h2 / p / ul / li / a` rules, so the editor only produces those
 * structures. Unlike `sanitizeRichText` (text layers), these helpers keep
 * headings and lists, which the ISI needs.
 */

const escapeText = (text: string): string =>
    text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] || c);

const SAFE_URL = /^(https?:|mailto:|tel:|#|\/)/i;

/**
 * Turns what a user typed into a link box into a usable href, or '' when it
 * is empty or unsafe (javascript:, data:, ...). Bare domains get https://.
 */
export const normalizeLinkUrl = (raw: string): string => {
    const url = raw.trim();
    if (!url) return '';
    if (SAFE_URL.test(url)) return url;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return '';
    if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(url)) return 'mailto:' + url;
    if (/\s/.test(url)) return '';
    return 'https://' + url;
};

const BULLET_LINE = /^\s*(?:[•▪◦·*–-]|\d+[.)])\s+(.*)$/;

/**
 * Converts pasted plain text into ISI HTML: blank-line separated blocks
 * become paragraphs, single line breaks become <br>, and runs of lines that
 * start with a bullet ("•", "-", "*", "1.") become a <ul>.
 */
export const plainTextToIsiHtml = (text: string): string => {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const out: string[] = [];
    let paragraph: string[] = [];
    let list: string[] = [];

    const flushParagraph = () => {
        if (paragraph.length) out.push('<p>' + paragraph.join('<br>') + '</p>');
        paragraph = [];
    };
    const flushList = () => {
        if (list.length) out.push('<ul>' + list.map((item) => '<li>' + item + '</li>').join('') + '</ul>');
        list = [];
    };

    for (const line of lines) {
        const bullet = BULLET_LINE.exec(line);
        if (bullet) {
            flushParagraph();
            list.push(escapeText(bullet[1].trim()));
        } else if (line.trim() === '') {
            flushParagraph();
            flushList();
        } else {
            flushList();
            paragraph.push(escapeText(line.trim()));
        }
    }
    flushParagraph();
    flushList();
    return out.join('');
};

const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'TR', 'BLOCKQUOTE']);
const INLINE_MAP: Record<string, string> = {
    B: 'strong', STRONG: 'strong', I: 'em', EM: 'em', U: 'u', SUP: 'sup', SUB: 'sub',
};

const hasBlockChild = (el: Element) => Array.from(el.children).some((child) => BLOCK_TAGS.has(child.tagName));

/** Inline formatting implied by a <span style="...">, e.g. from Word or Google Docs. */
const spanFormats = (el: HTMLElement): string[] => {
    const tags: string[] = [];
    const weight = el.style.fontWeight;
    if (weight === 'bold' || weight === 'bolder' || Number(weight) >= 600) tags.push('strong');
    if (el.style.fontStyle === 'italic') tags.push('em');
    if (/underline/.test(el.style.textDecoration || el.style.textDecorationLine || '')) tags.push('u');
    if (el.style.verticalAlign === 'super') tags.push('sup');
    if (el.style.verticalAlign === 'sub') tags.push('sub');
    return tags;
};

const appendIsiNode = (source: Node, target: Node, doc: Document): void => {
    if (source.nodeType === Node.TEXT_NODE) {
        target.appendChild(doc.createTextNode(source.textContent || ''));
        return;
    }
    if (!(source instanceof HTMLElement)) return;
    const tag = source.tagName;
    if (['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'IMG', 'SVG', 'IFRAME', 'OBJECT', 'TEMPLATE'].includes(tag)) return;
    // Word's fake list bullets ("·" + spaces) are marked mso-list:Ignore.
    if (/mso-list:\s*ignore/i.test(source.getAttribute('style') || '')) return;

    const appendChildren = (to: Node) => source.childNodes.forEach((child) => appendIsiNode(child, to, doc));
    const wrap = (tagName: string) => {
        const el = doc.createElement(tagName);
        appendChildren(el);
        target.appendChild(el);
    };
    const insideListItem = target instanceof HTMLElement && target.tagName === 'LI';

    if (/^H[1-6]$/.test(tag)) return insideListItem ? appendChildren(target) : wrap('h2');
    if (tag === 'UL' || tag === 'OL') return wrap('ul');
    if (tag === 'LI') return wrap('li');
    if (tag === 'P' || tag === 'DIV' || tag === 'BLOCKQUOTE') {
        // A paragraph inside a list item, or a div that only groups blocks, adds no structure.
        if (insideListItem || hasBlockChild(source)) return appendChildren(target);
        return wrap('p');
    }
    if (tag === 'BR') {
        target.appendChild(doc.createElement('br'));
        return;
    }
    if (tag === 'A') {
        const href = normalizeLinkUrl(source.getAttribute('href') || '');
        if (!href || href === '#') return appendChildren(target);
        const a = doc.createElement('a');
        a.setAttribute('href', href);
        appendChildren(a);
        target.appendChild(a);
        return;
    }
    if (INLINE_MAP[tag]) {
        // Google Docs wraps whole pastes in <b style="font-weight:normal">.
        const weight = source.style.fontWeight;
        if ((tag === 'B' || tag === 'STRONG') && (weight === 'normal' || weight === '400')) return appendChildren(target);
        return wrap(INLINE_MAP[tag]);
    }
    if (tag === 'SPAN' || tag === 'FONT') {
        const formats = spanFormats(source);
        if (formats.length === 0) return appendChildren(target);
        let outer: Node = target;
        for (const name of formats) {
            const el = doc.createElement(name);
            outer.appendChild(el);
            outer = el;
        }
        source.childNodes.forEach((child) => appendIsiNode(child, outer, doc));
        return;
    }
    // Anything else (tables, Word's <o:p>, sections, ...): keep the content only.
    appendChildren(target);
};

/**
 * Cleans HTML pasted into the ISI editor (from Word, Google Docs, a web page)
 * down to the structures the ISI export styles: h2, p, ul/li, strong, em, u,
 * sup, sub, br and links with safe URLs. Classes and inline styles are
 * dropped so pasted copy picks up the ISI's own look. Browser only.
 */
export const sanitizeIsiHtml = (html: string): string => {
    if (typeof DOMParser === 'undefined') return plainTextToIsiHtml(html.replace(/<[^>]*>/g, ''));
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const container = parsed.createElement('div');
    parsed.body.childNodes.forEach((child) => appendIsiNode(child, container, parsed));
    return container.innerHTML.trim();
};
