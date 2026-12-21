import { useDesignStore, type DesignElement } from '../../store/designStore';
import type { FirebaseAsset } from '../../services/assetService';
import { fitMediaToCanvas, getSafeElementPosition } from '../../utils/canvasPosition';
import { isVideoAsset, replaceImagePatch } from '../../utils/imageLibrary';

const newLayerId = () => `el-img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Pixel size of an image or video file, or null when it cannot be read. */
export const loadMediaSize = (asset: Pick<FirebaseAsset, 'downloadUrl' | 'type'>): Promise<{ width: number; height: number } | null> =>
    new Promise((resolve) => {
        if (isVideoAsset(asset)) {
            const video = document.createElement('video');
            video.preload = 'metadata';
            video.onloadedmetadata = () => resolve(video.videoWidth && video.videoHeight ? { width: video.videoWidth, height: video.videoHeight } : null);
            video.onerror = () => resolve(null);
            video.src = asset.downloadUrl;
            return;
        }
        const img = new Image();
        img.onload = () => {
            const width = img.naturalWidth || img.width;
            const height = img.naturalHeight || img.height;
            resolve(width && height ? { width, height } : null);
        };
        img.onerror = () => resolve(null);
        img.src = asset.downloadUrl;
    });

/**
 * The layer for one library file on the active size: its real size, scaled
 * down only to fit the banner, placed where new layers go. `index` nudges
 * each file of a multi-file insert a little so they do not stack exactly.
 */
const layerFor = (asset: FirebaseAsset, natural: { width: number; height: number } | null, index: number): DesignElement => {
    const { canvasWidth, canvasHeight } = useDesignStore.getState();
    const type = isVideoAsset(asset) ? 'video' : 'image';
    const fallback = type === 'video' ? { width: 320, height: 180 } : { width: 200, height: 150 };
    const { width, height } = natural
        ? fitMediaToCanvas(natural.width, natural.height, canvasWidth, canvasHeight)
        : fallback;
    const pos = getSafeElementPosition(canvasWidth, canvasHeight, { type, width, height });
    const nudge = Math.min(index * 12, Math.max(0, Math.min(canvasWidth - width, canvasHeight - height) / 2));
    return {
        id: newLayerId(),
        type,
        x: pos.x + nudge,
        y: pos.y + nudge,
        width,
        height,
        ...(natural ? { naturalWidth: natural.width, naturalHeight: natural.height } : {}),
        src: asset.downloadUrl,
        name: asset.name,
    };
};

/**
 * Adds library files to the active size as new layers (one undo step) and
 * selects the top one. Bigger pictures go underneath, so a full-size
 * background added with a button never covers the button.
 */
export const addAssetsToCanvas = async (assets: FirebaseAsset[]): Promise<void> => {
    if (assets.length === 0) return;
    const sizes = await Promise.all(assets.map(loadMediaSize));
    const layers = assets.map((asset, i) => layerFor(asset, sizes[i], i));
    const area = (el: DesignElement) => (el.width || 0) * (el.height || 0);
    // Stable sort: equal sizes keep the order they were picked in.
    useDesignStore.getState().addElements([...layers].sort((a, b) => area(b) - area(a)));
};

/** Shows a library image in an existing image layer instead of its current picture. */
export const replaceLayerImage = async (layerId: string, asset: FirebaseAsset): Promise<boolean> => {
    const natural = await loadMediaSize(asset);
    const store = useDesignStore.getState();
    const el = store.elements.find((e) => e.id === layerId);
    if (!el || el.type !== 'image') return false;
    store.updateElement(layerId, replaceImagePatch(el, asset, natural));
    return true;
};
