import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Product } from '@/lib/customers'

export type { Product }
export { productImage } from '@/lib/customers'

/** The full product (server productView). */
export interface ProductDetail extends Product {
  createdAt: string
  updatedAt: string
}

export const PRODUCT_STATUSES = ['active', 'inactive', 'all'] as const
export const PRODUCT_SORTS = ['name', 'sku', 'updatedAt'] as const
export type ProductSort = (typeof PRODUCT_SORTS)[number]

export const PRODUCTS_KEY = ['products'] as const
export const productKey = (id: string) => [...PRODUCTS_KEY, 'detail', id] as const

export function useProduct(id: string) {
  return useQuery({ queryKey: productKey(id), queryFn: ({ signal }) => api.get<ProductDetail>(`/products/${id}`, signal) })
}

/** The server's image rules (product-image.ts): it decodes the bytes itself, this only saves a pointless upload. */
export const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/gif,image/tiff,image/heic,image/heif,image/avif'
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024
