import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Page } from '../common/api-response.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { skipRows } from '../common/paging.js';
import { decodeCursor, encodeCursor, escapeLike } from '../customers/customer.schemas.js';
import { DriveService } from '../drive/drive.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ACCEPTED_LABEL, toWebp, UnsupportedImage } from './product-image.js';
import {
  productOrder,
  productSelect,
  productView,
  type ProductCreate,
  type ProductListQuery,
  type ProductUpdate,
} from './product.schemas.js';

export const productNotFound = () => new AppError(404, ErrorCode.PRODUCT_NOT_FOUND, 'Product not found');

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly drive: DriveService,
  ) {}

  /** By name, by cursor on (name, id) or by page number. Search is ILIKE on name and SKU, backed by trigram indexes (3+ characters). */
  async list(q: ProductListQuery) {
    const where: Prisma.ProductWhereInput[] = [];
    if (q.q) {
      const term = escapeLike(q.q);
      where.push({
        OR: [{ name: { contains: term, mode: 'insensitive' } }, { sku: { contains: term, mode: 'insensitive' } }],
      });
    }
    if (q.active !== undefined) where.push({ isActive: q.active });
    const byCursor = q.sort === 'name' && q.dir !== 'desc';
    if (q.cursor) {
      const c = byCursor && decodeCursor(q.cursor);
      if (!c) throw new AppError(400, ErrorCode.BAD_REQUEST, 'Invalid cursor');
      const [name, id] = c;
      // The inclusive bound first, so Postgres range-scans (name, id) instead of filtering earlier pages.
      where.push({ name: { gte: name }, OR: [{ name: { gt: name } }, { id: { gt: id } }] });
    }
    const [rows, total] = await Promise.all([
      this.prisma.base.product.findMany({
        where: { AND: where },
        orderBy: productOrder(q),
        skip: skipRows(q),
        take: q.limit + 1,
        select: productSelect,
      }),
      q.page ? this.prisma.base.product.count({ where: { AND: where } }) : undefined,
    ]);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return new Page(page.map(productView), byCursor && rows.length > q.limit && last ? encodeCursor(last.name, last.id) : null, total);
  }

  async get(id: string) {
    return productView(await this.find(id));
  }

  async create(user: AuthUser, input: ProductCreate) {
    return productView(
      await this.prisma.db.product.create({ data: { ...input, createdById: user.id }, select: productSelect }),
    );
  }

  async update(id: string, input: ProductUpdate) {
    await this.find(id);
    return productView(await this.prisma.db.product.update({ where: { id }, data: input, select: productSelect }));
  }

  /** Only a product no customer has: otherwise 409, deactivate it instead. */
  async remove(id: string) {
    const p = await this.find(id);
    if (await this.prisma.base.customerProduct.count({ where: { productId: id } }))
      throw new AppError(409, ErrorCode.PRODUCT_IN_USE, 'Customers have this product. Deactivate it instead.');
    // The FK (Restrict) backs the count: a link added meanwhile turns this into a 409 IN_USE.
    await this.prisma.db.product.delete({ where: { id } });
    if (p.imageFileId) await this.drive.remove(p.imageFileId);
  }

  /** Converted to WebP, uploaded, then the product points at it only if nobody changed the image meanwhile. */
  async setImage(id: string, file: Express.Multer.File | undefined) {
    if (!file?.buffer?.length)
      throw new AppError(400, ErrorCode.VALIDATION_ERROR, 'Attach an image', [{ field: 'file', message: 'Required' }]);
    const p = await this.find(id);
    let webp: Buffer;
    try {
      webp = await toWebp(file.buffer);
    } catch (e) {
      if (e instanceof UnsupportedImage)
        throw new AppError(415, ErrorCode.UNSUPPORTED_MEDIA_TYPE, `Use a ${ACCEPTED_LABEL} image`);
      throw e;
    }
    const fileId = await this.drive.upload(`${p.sku}-${Date.now()}.webp`, 'image/webp', webp);
    await this.swapImage(p, fileId, 'image/webp');
    return this.get(id);
  }

  async clearImage(id: string) {
    const p = await this.find(id);
    if (p.imageFileId) await this.swapImage(p, null, null);
    return this.get(id);
  }

  /** The stored bytes, streamed from Drive. The URL carries the file id, so a day of browser caching is safe. */
  async image(id: string) {
    const p = await this.prisma.base.product.findUnique({
      where: { id },
      select: { imageFileId: true, imageMime: true },
    });
    if (!p?.imageFileId || !p.imageMime) throw new AppError(404, ErrorCode.NOT_FOUND, 'This product has no image');
    const res = await this.drive.download(p.imageFileId);
    return new Response(res.body, {
      headers: {
        'Content-Type': p.imageMime,
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  }

  private async swapImage(p: { id: string; imageFileId: string | null }, fileId: string | null, mime: string | null) {
    let swapped = false;
    try {
      const r = await this.prisma.db.product.updateMany({
        where: { id: p.id, imageFileId: p.imageFileId },
        data: { imageFileId: fileId, imageMime: mime },
      });
      swapped = r.count === 1;
    } finally {
      if (!swapped && fileId) await this.drive.remove(fileId);
    }
    if (!swapped) throw new AppError(409, ErrorCode.CONFLICT, 'The image was changed meanwhile. Try again.');
    if (p.imageFileId) await this.drive.remove(p.imageFileId);
  }

  private async find(id: string) {
    const p = await this.prisma.base.product.findUnique({ where: { id }, select: productSelect });
    if (!p) throw productNotFound();
    return p;
  }
}
