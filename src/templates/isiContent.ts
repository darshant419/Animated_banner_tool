import type { DesignElement } from '../store/designStore';

/**
 * Named ISI contents: the copy of a brand's Important Safety Information
 * together with its look (colours, scrollbar, logo, link click tags). Picking
 * one from the ISI button or the ISI properties fills a tray with it; the
 * entry's name becomes the tray's layer name.
 */
export interface IsiLibraryEntry {
    id: string;
    /** Shown in the pickers and used as the ISI layer name. */
    name: string;
    client: string;
    description: string;
    /** Copy + look. Never geometry or scroll timing, which belong to the banner. */
    content: Partial<DesignElement>;
}

/**
 * Every field an ISI content may set. Switching content clears all of them
 * first, so nothing of the previous brand's look is left behind.
 */
const ISI_CONTENT_KEYS = [
    'isiText', 'fill', 'fontSize',
    'isiHeadingColor', 'isiTextColor', 'isiBulletColor', 'isiLinkColor',
    'isiScrollbarColor', 'isiScrollbarTrackColor', 'isiScrollbarMarginTop', 'isiScrollbarMarginRight',
    'isiScrollbarWidth', 'isiScrollbarHeight', 'isiScrollbarPadding',
    'isiPadding', 'isiPaddingTop', 'isiPaddingRight', 'isiPaddingBottom', 'isiPaddingLeft',
    'isiBulletSpacing', 'isiBulletIndent', 'isiBulletGap',
    'isiLogoSrc', 'isiLogoWidth', 'isiLogoPosition', 'isiLogoLink', 'isiLogoClickTag',
    'isiTextClickTags',
] as const satisfies ReadonlyArray<keyof DesignElement>;

/**
 * The patch that turns a tray into `entry`: its name, copy and look. Fields of
 * the previous content that the entry does not set are cleared.
 */
export const isiContentPatch = (entry: IsiLibraryEntry): Partial<DesignElement> => {
    const patch: Partial<DesignElement> = { name: entry.name };
    for (const key of ISI_CONTENT_KEYS) (patch as Record<string, unknown>)[key] = undefined;
    return { ...patch, ...entry.content };
};
