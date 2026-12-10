/** Window event that opens the crop dialog: `detail: { id }` of an image layer. */
export const OPEN_IMAGE_CROP_EVENT = 'open-image-crop';

/** Opens the crop dialog (see ImageCropHost) for an image layer. */
export const openImageCrop = (id: string) =>
    window.dispatchEvent(new CustomEvent(OPEN_IMAGE_CROP_EVENT, { detail: { id } }));
