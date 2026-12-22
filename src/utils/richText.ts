const allowedTags = new Set([
  'A', 'B', 'BR', 'DIV', 'EM', 'FONT', 'I', 'LI', 'OL', 'P', 'SPAN', 'STRONG', 'SUB', 'SUP', 'U', 'UL',
]);

/**
 * Lists carry their look inline so the canvas (where the app's CSS reset
 * removes list bullets), the editor and the exported banner all match.
 */
export const LIST_INDENT = '1.25em';

/**
 * Bullet / number colour of a list, kept apart from the text colour: lists
 * carry it as the `--marker-color` custom property, and a `li::marker` rule
 * (index.css for the app, bannerPackage for the export) paints the markers
 * with it. Unset = the text colour.
 */
export const MARKER_COLOR_PROPERTY = '--marker-color';
const isSafeColor = (value: string) => /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(value);

const isSafeLink = (href: string): boolean =>
  /^(https?:|mailto:|tel:|\/|#)/i.test(href.trim());

const copySafeStyles = (source: HTMLElement, target: HTMLElement) => {
  const styles: Array<['color' | 'fontSize' | 'fontFamily' | 'fontWeight' | 'fontStyle' | 'textDecoration' | 'textAlign' | 'lineHeight' | 'letterSpacing' | 'marginTop' | 'verticalAlign', RegExp]> = [
    ['color', /^[#(),.%\w\s-]+$/],
    ['fontSize', /^(inherit|\d+(?:\.\d+)?(?:px|pt|em|rem|%))$/i],
    ['fontFamily', /^[\w\s,'"-]+$/],
    ['fontWeight', /^(normal|bold|[1-9]00)$/i],
    ['fontStyle', /^(normal|italic|oblique)$/i],
    ['textDecoration', /^(none|underline|line-through|overline)$/i],
    ['textAlign', /^(left|center|right|justify)$/i],
    ['lineHeight', /^(normal|\d+(?:\.\d+)?(?:px|em|rem|%)?)$/i],
    ['letterSpacing', /^(normal|-?\d+(?:\.\d+)?(?:px|em|rem))$/i],
    ['marginTop', /^-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/i],
    ['verticalAlign', /^(baseline|super|sub)$/i],
  ];

  styles.forEach(([property, validValue]) => {
    const value = source.style[property];
    if (value && validValue.test(value)) {
      target.style[property] = value;
    }
  });

  if (['UL', 'OL', 'LI'].includes(source.tagName)) {
    const marker = source.style.getPropertyValue(MARKER_COLOR_PROPERTY).trim();
    if (marker && isSafeColor(marker)) target.style.setProperty(MARKER_COLOR_PROPERTY, marker);
  }
};

const appendSanitizedNode = (source: Node, target: Node) => {
  if (source.nodeType === Node.TEXT_NODE) {
    target.appendChild(document.createTextNode(source.textContent || ''));
    return;
  }
  if (!(source instanceof HTMLElement)) return;
  if (source.tagName === 'SCRIPT' || source.tagName === 'STYLE') return;

  if (!allowedTags.has(source.tagName)) {
    source.childNodes.forEach((child) => appendSanitizedNode(child, target));
    return;
  }

  const element = document.createElement(source.tagName === 'FONT' ? 'span' : source.tagName.toLowerCase());
  if (source.tagName === 'P' || source.tagName === 'DIV' || source.tagName === 'LI') element.style.margin = '0';
  if (source.tagName === 'UL' || source.tagName === 'OL') {
    element.style.margin = '0';
    element.style.paddingLeft = LIST_INDENT;
    element.style.listStyleType = source.tagName === 'UL' ? 'disc' : 'decimal';
    element.style.listStylePosition = 'outside';
  }
  if (source.tagName === 'A') {
    const href = source.getAttribute('href') || '';
    if (isSafeLink(href)) {
      element.setAttribute('href', href);
      element.setAttribute('rel', 'noopener noreferrer');
      element.style.textDecoration = 'underline';
    }
  }
  copySafeStyles(source, element);
  if (source.tagName === 'FONT') {
    const color = source.getAttribute('color') || '';
    if (/^#[0-9a-f]{3,8}$/i.test(color)) element.style.color = color;
  }
  source.childNodes.forEach((child) => appendSanitizedNode(child, element));
  target.appendChild(element);
};

export const sanitizeRichText = (html: string): string => {
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(html.replace(/<[^>]*>/g, ''));
  }

  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const container = document.createElement('div');
  parsed.body.childNodes.forEach((child) => appendSanitizedNode(child, container));
  return container.innerHTML;
};

export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);

/** CSS colour (hex or rgb[a]) as #rrggbb; '' when it is not one. */
export const toHexColor = (value: string): string => {
  const v = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const d = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    return `#${d.toLowerCase()}`;
  }
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(v);
  if (!rgb) return '';
  return `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
};

/** The layer's own text style: what a word shows when it sets nothing itself. */
export interface RichTextBase {
  color: string;
  fontSize: number;
  fontFamily: string;
  letterSpacing: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/**
 * How the words of a rich text actually look: each list holds the distinct
 * values found (one value = the whole text has it, more = mixed), and the
 * flags are true when every word has that style.
 */
export interface RichTextLook {
  colors: string[];
  sizes: number[];
  families: string[];
  spacings: number[];
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/**
 * Reads the look of every word of a rich text (its inline styles over the
 * layer's base style), so the panel shows what is really on the canvas.
 */
export const readRichTextLook = (html: string, base: RichTextBase): RichTextLook | null => {
  if (typeof DOMParser === 'undefined') return null;
  const body = new DOMParser().parseFromString(sanitizeRichText(html), 'text/html').body;
  const colors = new Set<string>();
  const sizes = new Set<number>();
  const families = new Set<string>();
  const spacings = new Set<number>();
  let bold = true;
  let italic = true;
  let underline = true;
  let words = 0;
  /** The nearest value an ancestor (or the node) sets, else undefined. */
  const nearest = <T>(start: HTMLElement | null, read: (el: HTMLElement) => T | undefined): T | undefined => {
    for (let el = start; el && el !== body; el = el.parentElement) {
      const value = read(el);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  const walker = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    words += 1;
    const parent = node.parentElement;
    colors.add(nearest(parent, (el) => toHexColor(el.style.color) || undefined) ?? (toHexColor(base.color) || base.color));
    sizes.add(nearest(parent, (el) => (/px$/.test(el.style.fontSize) ? Number.parseFloat(el.style.fontSize) : undefined)) ?? base.fontSize);
    families.add(nearest(parent, (el) => el.style.fontFamily || undefined) ?? base.fontFamily);
    spacings.add(nearest(parent, (el) => (/px$/.test(el.style.letterSpacing) ? Number.parseFloat(el.style.letterSpacing) : undefined)) ?? base.letterSpacing);
    const isBold = nearest(parent, (el) => {
      if (el.style.fontWeight) return el.style.fontWeight === 'bold' || Number.parseInt(el.style.fontWeight, 10) >= 600;
      return ['B', 'STRONG'].includes(el.tagName) ? true : undefined;
    }) ?? base.bold;
    const isItalic = nearest(parent, (el) => {
      if (el.style.fontStyle) return el.style.fontStyle !== 'normal';
      return ['I', 'EM'].includes(el.tagName) ? true : undefined;
    }) ?? base.italic;
    const isUnderline = nearest(parent, (el) => {
      if (el.style.textDecoration) return el.style.textDecoration.includes('underline');
      return el.tagName === 'U' ? true : undefined;
    }) ?? base.underline;
    bold &&= isBold;
    italic &&= isItalic;
    underline &&= isUnderline;
  }
  if (!words) return null;
  return {
    colors: [...colors],
    sizes: [...sizes],
    families: [...families],
    spacings: [...spacings],
    bold,
    italic,
    underline,
  };
};

/** A text style the whole-layer controls set on every word. */
export type WordStyle = 'color' | 'fontSize' | 'fontFamily' | 'letterSpacing' | 'fontWeight' | 'fontStyle' | 'textDecoration' | 'textAlign' | 'lineHeight';

const STYLE_TAGS: Partial<Record<WordStyle, string[]>> = {
  fontWeight: ['B', 'STRONG'],
  fontStyle: ['I', 'EM'],
  textDecoration: ['U'],
};

/**
 * Takes the given styles off every word of a rich text, so the layer's own
 * value (set by the whole-layer control) shows on all of it. Links keep
 * their underline.
 */
export const clearRichTextStyles = (html: string, styles: WordStyle[]): string => {
  if (typeof DOMParser === 'undefined') return html;
  const body = new DOMParser().parseFromString(sanitizeRichText(html), 'text/html').body;
  const tags = styles.flatMap((style) => STYLE_TAGS[style] ?? []);
  body.querySelectorAll<HTMLElement>('*').forEach((el) => {
    styles.forEach((style) => {
      if (style === 'textDecoration' && el.tagName === 'A') return;
      el.style[style] = '';
      if (style === 'color') el.style.textDecorationColor = '';
    });
  });
  // Unwrap formatting tags and spans left with no style.
  Array.from(body.querySelectorAll<HTMLElement>('*')).reverse().forEach((el) => {
    const emptySpan = el.tagName === 'SPAN' && !el.getAttribute('style')?.trim();
    if (tags.includes(el.tagName) || emptySpan) el.replaceWith(...Array.from(el.childNodes));
  });
  return sanitizeRichText(body.innerHTML);
};
