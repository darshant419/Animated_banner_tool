/**
 * Google web fonts available in the banner tool.
 *
 * `family` is the exact Google Fonts family name, `value` is the CSS
 * font-family stack stored on elements, and `query` is the Google Fonts CSS2
 * `family=` parameter (weights 400 + 700, normal + italic).
 */
export interface WebFont {
    family: string;
    value: string;
    query: string;
}

export const WEB_FONTS: WebFont[] = [
    {
        family: 'Sofia Sans',
        value: "'Sofia Sans', sans-serif",
        query: 'Sofia+Sans:ital,wght@0,400;0,700;1,400;1,700',
    },
    {
        family: 'Urbanist',
        value: "'Urbanist', sans-serif",
        query: 'Urbanist:ital,wght@0,400;0,700;1,400;1,700',
    },
    {
        family: 'Source Sans 3',
        value: "'Source Sans 3', sans-serif",
        query: 'Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400;1,600;1,700',
    },
];

const buildGoogleFontsUrl = (fonts: WebFont[]): string =>
    'https://fonts.googleapis.com/css2?' +
    fonts.map((f) => 'family=' + f.query).join('&') +
    '&display=swap';

/** Stylesheet URL loading every web font (used by the editor). */
export const ALL_WEB_FONTS_URL = buildGoogleFontsUrl(WEB_FONTS);

/**
 * Returns the `<link>` tags needed by an exported banner, including only the
 * web fonts that are actually referenced somewhere in the design data
 * (font family props or inline rich-text styles).
 */
export const buildWebFontLinkTags = (data: unknown): string[] => {
    const serialized = JSON.stringify(data ?? '');
    const used = WEB_FONTS.filter((f) => serialized.includes(f.family));
    if (used.length === 0) return [];
    return [
        '<link rel="preconnect" href="https://fonts.googleapis.com" />',
        '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
        '<link rel="stylesheet" href="' + buildGoogleFontsUrl(used) + '" />',
    ];
};

/**
 * Injects the web-font stylesheet into the editor document and, once the
 * fonts finish loading, asks Konva to re-measure text so canvas text that
 * was laid out with a fallback font picks up the real metrics.
 */
export const loadEditorWebFonts = (onLoaded?: () => void): void => {
    if (typeof document === 'undefined') return;
    if (!document.querySelector('link[data-web-fonts]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = ALL_WEB_FONTS_URL;
        link.setAttribute('data-web-fonts', 'true');
        document.head.appendChild(link);
    }
    if (onLoaded && document.fonts) {
        document.fonts.addEventListener('loadingdone', () => onLoaded());
        Promise.all(
            WEB_FONTS.flatMap((f) => [
                document.fonts.load(`400 16px '${f.family}'`),
                document.fonts.load(`700 16px '${f.family}'`),
            ]),
        )
            .then(() => onLoaded())
            .catch(() => undefined);
    }
};
