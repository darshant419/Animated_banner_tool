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
    /**
     * The brand's Prescribing Information bar, pinned on top of the tray
     * (e.g. Geron's blue "Prescribing Information ›"). Optional.
     */
    piStrip?: Partial<DesignElement>;
}

/**
 * Every field an ISI content may set. Switching content clears all of them
 * first, so nothing of the previous brand's look is left behind.
 */
const ISI_CONTENT_KEYS = [
    'isiText', 'fill', 'fontSize',
    'isiFontFamily', 'isiFontWeight', 'isiFontStyle', 'isiLineHeight', 'isiLetterSpacing', 'isiBackgroundColor',
    'isiHeadingColor', 'isiTextColor', 'isiBulletColor', 'isiLinkColor',
    'isiScrollbarColor', 'isiScrollbarTrackColor', 'isiScrollbarMarginTop', 'isiScrollbarMarginRight',
    'isiScrollbarWidth', 'isiScrollbarHeight', 'isiScrollbarPadding', 'isiScrollbarThumbWidth', 'isiScrollbarThumbHeight',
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

/**
 * The entry's PI bar as a new layer pinned to `isi`, or null when the entry
 * has none. It spans the tray and sits at its top.
 */
export const createDockedPiStrip = (
    entry: IsiLibraryEntry,
    isi: Pick<DesignElement, 'id' | 'x' | 'y' | 'width'>,
    id: string,
): DesignElement | null => {
    if (!entry.piStrip) return null;
    const width = isi.width || 300;
    const height = entry.piStrip.height || 20;
    return {
        ...entry.piStrip,
        id,
        type: 'piStrip',
        x: (isi.x || 0) + width / 2,
        y: (isi.y || 0) + height / 2,
        width,
        height,
        dockedIsiId: isi.id,
    };
};
