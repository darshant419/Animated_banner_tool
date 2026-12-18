/** Opens the editor's image library; `detail.replaceId` targets an image layer to swap. */
export const OPEN_IMAGE_LIBRARY_EVENT = 'open-image-library';

/**
 * Opens the image library. With `replaceId`, its "Replace" action swaps that
 * image layer's picture; without it, the selected image layer (if any).
 */
export const openImageLibrary = (replaceId?: string) =>
    window.dispatchEvent(new CustomEvent(OPEN_IMAGE_LIBRARY_EVENT, { detail: { replaceId } }));
