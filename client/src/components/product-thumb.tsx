import { PackageIcon } from 'lucide-react'
import { productImage, type Product } from '@/lib/customers'
import { cn } from '@/lib/utils'

/** A product's image, or a package icon when it has none. Size it with className. */
export function ProductThumb({ product, className }: { product: Pick<Product, 'imageUrl'>; className?: string }) {
  const src = productImage(product)
  return src ? (
    <img src={src} alt="" loading="lazy" className={cn('size-10 shrink-0 rounded-md border bg-muted object-cover', className)} />
  ) : (
    <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground', className)}>
      <PackageIcon className="size-1/3 min-w-4" />
    </span>
  )
}
