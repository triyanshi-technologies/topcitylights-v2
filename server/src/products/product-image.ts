import sharp from 'sharp';

/** The upload limit (multer). The stored WebP is much smaller: see toWebp(). */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
/** Longest side of the stored image. */
export const MAX_IMAGE_SIDE = 2048;
/** Decompression-bomb guard: a 20 MB file can still claim billions of pixels. 50 MP covers phone cameras. */
const MAX_INPUT_PIXELS = 50_000_000;

/** What sharp reports for the formats we take. HEIF covers HEIC and AVIF. SVG and RAW are refused. */
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'gif', 'tiff', 'heif']);
export const ACCEPTED_LABEL = 'JPEG, PNG, WebP, GIF, TIFF, HEIC or AVIF';

export class UnsupportedImage extends Error {}

/**
 * Any accepted image → a WebP: EXIF orientation applied, metadata (GPS included) stripped,
 * at most MAX_IMAGE_SIDE on the longest side, first frame of an animation. sharp runs on
 * libuv's thread pool, so this doesn't block the event loop.
 * The format comes from sharp decoding the bytes, never from the file name or Content-Type.
 */
export async function toWebp(input: Buffer): Promise<Buffer> {
  const opts = { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' } as const;
  let format: string | undefined;
  try {
    format = (await sharp(input, opts).metadata()).format;
  } catch {
    throw new UnsupportedImage();
  }
  if (!format || !ACCEPTED.has(format)) throw new UnsupportedImage();
  try {
    return await sharp(input, opts)
      .rotate()
      .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    // Declared a known format but doesn't decode (truncated, corrupt, or a HEVC codec this build lacks).
    throw new UnsupportedImage();
  }
}
