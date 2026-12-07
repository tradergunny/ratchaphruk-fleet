/**
 * Making a photo smaller on the device before it is sent (issue 26), so a
 * slow workshop connection still works. A plain module: the limits are read
 * by the server (lib/photos.ts) and the resizing runs in the browser.
 *
 * Drawing the photo again also drops what the camera wrote into the file
 * besides the picture, such as where it was taken.
 */

/** The most one photo may weigh, after it is made smaller. */
export const MAX_PHOTO_BYTES = 1_500_000;
/** The longest side of a photo as it is kept, in pixels. */
export const PHOTO_MAX_SIDE = 1600;

/** Tries, best first: the longest side and the JPEG quality. */
const ATTEMPTS = [
  { side: PHOTO_MAX_SIDE, quality: 0.82 },
  { side: 1280, quality: 0.72 },
  { side: 1024, quality: 0.6 },
] as const;

/**
 * The photo as a JPEG no larger than PHOTO_MAX_SIDE on its longest side and
 * MAX_PHOTO_BYTES in weight, turned the right way up. Null when the browser
 * cannot read the file as an image.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    for (const attempt of ATTEMPTS) {
      const scale = Math.min(1, attempt.side / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", attempt.quality));
      if (blob && blob.size <= MAX_PHOTO_BYTES) return blob;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
