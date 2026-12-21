import { z } from 'zod';
import { text } from '../customers/customer.schemas.js';

const fields = {
  name: z.string().trim().min(1, 'Required').max(200),
  /** Unique ignoring case (index on lower(sku)). */
  sku: z.string().trim().min(1, 'Required').max(64),
  description: text(5000),
  isActive: z.boolean().optional(),
};
export const productCreateSchema = z.object(fields);
export const productUpdateSchema = z.object(fields).partial();
export const productListSchema = z.object({
  /** Name or SKU contains, ignoring case. */
  q: z.string().trim().max(100).optional(),
  active: z.stringbool().optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const customerProductSchema = z.object({ note: text(1000) });

export type ProductCreate = z.infer<typeof productCreateSchema>;
export type ProductUpdate = z.infer<typeof productUpdateSchema>;
export type ProductListQuery = z.infer<typeof productListSchema>;
export type CustomerProductInput = z.infer<typeof customerProductSchema>;

/** What every product response carries. The Drive file id only appears inside imageUrl, as a cache key. */
export const productSelect = {
  id: true,
  name: true,
  sku: true,
  description: true,
  isActive: true,
  imageFileId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const productView = ({ imageFileId, ...p }: { id: string; imageFileId: string | null } & Record<string, unknown>) => ({
  ...p,
  imageUrl: imageFileId ? `/products/${p.id}/image?v=${encodeURIComponent(imageFileId)}` : null,
});
