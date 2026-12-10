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
  const styles: Array<['color' | 'fontSize' | 'fontWeight' | 'fontStyle' | 'textDecoration' | 'textAlign' | 'lineHeight' | 'marginTop' | 'verticalAlign', RegExp]> = [
    ['color', /^[#(),.%\w\s-]+$/],
    ['fontSize', /^(inherit|\d+(?:\.\d+)?(?:px|pt|em|rem|%))$/i],
    ['fontWeight', /^(normal|bold|[1-9]00)$/i],
    ['fontStyle', /^(normal|italic|oblique)$/i],
    ['textDecoration', /^(none|underline|line-through|overline)$/i],
    ['textAlign', /^(left|center|right|justify)$/i],
    ['lineHeight', /^(normal|\d+(?:\.\d+)?(?:px|em|rem|%)?)$/i],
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
