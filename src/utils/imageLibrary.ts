import type { DesignElement } from '../store/designStore';
import type { FirebaseAsset } from '../services/assetService';

/** Where a library file comes from, seen from the banner being edited. */
export type LibrarySource = 'this' | 'banner' | 'library';
export type LibrarySourceFilter = 'all' | LibrarySource;
export type LibraryKindFilter = 'all' | 'image' | 'video';

export interface LibraryEntry {
    asset: FirebaseAsset;
    source: LibrarySource;
    /** Name of the banner the file was uploaded for (when it was). */
    bannerName?: string;
}

export const isVideoAsset = (asset: Pick<FirebaseAsset, 'type'>) => (asset.type || '').startsWith('video/');

/**
 * Every file of the image library as seen from one banner: newest first, one
 * entry per picture (the same file reused or uploaded twice is listed once,
 * preferring this banner's copy), tagged with where it comes from.
 */
export const buildLibraryEntries = (
    assets: FirebaseAsset[],
    currentProjectId: string | null | undefined,
    bannerNames: Record<string, string>,
): LibraryEntry[] => {
    const byUrl = new Map<string, LibraryEntry>();
    const sorted = [...assets].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    sorted.forEach((asset) => {
        if (!asset.downloadUrl) return;
        const source: LibrarySource = !asset.projectId
            ? 'library'
            : asset.projectId === currentProjectId
                ? 'this'
                : 'banner';
        const entry: LibraryEntry = {
            asset,
            source,
            ...(asset.projectId && bannerNames[asset.projectId] ? { bannerName: bannerNames[asset.projectId] } : {}),
        };
        const seen = byUrl.get(asset.downloadUrl);
        if (!seen) byUrl.set(asset.downloadUrl, entry);
        else if (source === 'this' && seen.source !== 'this') byUrl.set(asset.downloadUrl, { ...entry, asset: { ...asset, createdAt: seen.asset.createdAt } });
    });
    return [...byUrl.values()];
};

/** Entries matching the search (file or banner name), source and kind filters. */
export const filterLibraryEntries = (
    entries: LibraryEntry[],
    { search = '', source = 'all', kind = 'all' }: { search?: string; source?: LibrarySourceFilter; kind?: LibraryKindFilter },
): LibraryEntry[] => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
        if (source !== 'all' && e.source !== source) return false;
        if (kind !== 'all' && (kind === 'video') !== isVideoAsset(e.asset)) return false;
        if (!q) return true;
        return e.asset.name.toLowerCase().includes(q) || (e.bannerName || '').toLowerCase().includes(q);
    });
};

/** Number of entries per source, for the filter chips. */
export const countBySource = (entries: LibraryEntry[]): Record<LibrarySourceFilter, number> => {
    const counts: Record<LibrarySourceFilter, number> = { all: entries.length, this: 0, banner: 0, library: 0 };
    entries.forEach((e) => { counts[e.source] += 1; });
    return counts;
};

/**
 * Swaps the picture of an image layer for another one. The new picture fits
 * inside the old layer's box (never stretched, never bigger than the layer
 * was) around the same pivot, so the layer keeps its place, its animations
 * still line up, and its effects stay. Any crop of the old picture is dropped.
 */
export const replaceImagePatch = (
    el: DesignElement,
    asset: Pick<FirebaseAsset, 'downloadUrl' | 'name'>,
    natural: { width: number; height: number } | null,
): Partial<DesignElement> => {
    const patch: Partial<DesignElement> = { src: asset.downloadUrl, crop: undefined };
    if (natural && natural.width > 0 && natural.height > 0) {
        patch.naturalWidth = natural.width;
        patch.naturalHeight = natural.height;
        const boxW = Number(el.width) > 0 ? Number(el.width) : natural.width;
        const boxH = Number(el.height) > 0 ? Number(el.height) : natural.height;
        const scale = Math.min(boxW / natural.width, boxH / natural.height);
        const round = (v: number) => Math.max(1, Math.round(v * 100) / 100);
        patch.width = round(natural.width * scale);
        patch.height = round(natural.height * scale);
    }
    // A layer still named after its old file takes the new file's name; a
    // name the user typed stays.
    if (!el.name || IMAGE_FILE_NAME.test(el.name)) patch.name = asset.name;
    return patch;
};

const IMAGE_FILE_NAME = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
