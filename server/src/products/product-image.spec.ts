import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_SIDE, toWebp, UnsupportedImage } from './product-image.js';

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 120, b: 40 } } });

describe('toWebp', () => {
  it.each([
    ['jpeg', () => solid(40, 30).jpeg().toBuffer()],
    ['png', () => solid(40, 30).png().toBuffer()],
    ['webp', () => solid(40, 30).webp().toBuffer()],
    ['gif', () => solid(40, 30).gif().toBuffer()],
    ['tiff', () => solid(40, 30).tiff().toBuffer()],
    ['avif', () => solid(40, 30).avif().toBuffer()],
  ])('converts %s to WebP, same size', async (_, make) => {
    const out = await toWebp(await make());
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 40, height: 30 });
  });

  it(`shrinks to ${MAX_IMAGE_SIDE}px on the longest side, keeping the aspect ratio`, async () => {
    const out = await toWebp(await solid(4000, 1000).png().toBuffer());
    expect(await sharp(out).metadata()).toMatchObject({ width: MAX_IMAGE_SIDE, height: 512 });
  });

  it('applies EXIF orientation and strips metadata', async () => {
    const rotated = await solid(40, 20).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const meta = await sharp(await toWebp(rotated)).metadata();
    expect(meta).toMatchObject({ width: 20, height: 40 });
    expect(meta.exif).toBeUndefined();
  });

  it('refuses SVG, non-images and truncated files', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
    await expect(toWebp(svg)).rejects.toBeInstanceOf(UnsupportedImage);
    await expect(toWebp(Buffer.from('not an image at all'))).rejects.toBeInstanceOf(UnsupportedImage);
    await expect(toWebp(Buffer.alloc(0))).rejects.toBeInstanceOf(UnsupportedImage);
    const png = await solid(200, 200).png().toBuffer();
    await expect(toWebp(png.subarray(0, 60))).rejects.toBeInstanceOf(UnsupportedImage);
  });

  it('refuses decompression bombs', async () => {
    // 10000 x 10000 = 100 MP, over the 50 MP limit, in a tiny PNG.
    const bomb = await sharp({ create: { width: 10_000, height: 10_000, channels: 3, background: { r: 0, g: 0, b: 0 } } })
      .png({ compressionLevel: 9 })
      .toBuffer();
    await expect(toWebp(bomb)).rejects.toBeInstanceOf(UnsupportedImage);
  }, 30_000);
});
