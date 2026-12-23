import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftIcon, ImagePlusIcon, ImageUpIcon, PencilIcon, Trash2Icon, UsersIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageNav } from '@/components/page-nav'
import { ProductThumb } from '@/components/product-thumb'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useRowLink } from '@/hooks/use-row-link'
import { api, ApiError } from '@/lib/api'
import { useCan } from '@/lib/auth'
import type { CustomerRow } from '@/lib/customers'
import { countryName, formatDateTime } from '@/lib/format'
import { usePaged } from '@/lib/paged'
import { IMAGE_TYPES, MAX_IMAGE_BYTES, productKey, PRODUCTS_KEY, useProduct, type ProductDetail } from '@/lib/products'
import { ProductDialog } from './product-dialog'

/** `/products/:id`. */
export default function ProductPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const can = useCan()
  const manage = can('product.manage')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const product = useProduct(id)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const remove = useMutation({
    mutationFn: () => api.delete(`/products/${id}`),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: productKey(id) })
      void queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY })
      toast.success(t('products.deleted'))
      void navigate('/products', { replace: true })
    },
    // PRODUCT_IN_USE is shown by the global toast; the dialog closes so the hint underneath is visible.
    onError: () => setDeleting(false),
  })

  if (product.isPending) return <RowsSkeleton rows={6} />
  if (product.error) {
    if (product.error instanceof ApiError && product.error.status === 404) throw product.error
    return <LoadError error={product.error} onRetry={() => void product.refetch()} />
  }
  const p = product.data

  return (
    <div className="flex w-full flex-col gap-4">
      <Button variant="ghost" size="sm" className="self-start" asChild>
        <Link to="/products">
          <ArrowLeftIcon data-icon="inline-start" />
          {t('products.title')}
        </Link>
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="text-xl font-semibold break-words">{p.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="font-mono">{p.sku}</span>
            {p.isActive ? (
              <Badge className="bg-tone-green text-tone-green-fg">{t('products.status.active')}</Badge>
            ) : (
              <Badge variant="outline">{t('products.inactive')}</Badge>
            )}
          </div>
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setEditing(true)}>
              <PencilIcon data-icon="inline-start" />
              {t('common.edit')}
            </Button>
            <Button variant="destructive" onClick={() => setDeleting(true)}>
              <Trash2Icon data-icon="inline-start" />
              {t('common.delete')}
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <ImageCard product={p} manage={manage} />
        <Card>
          <CardHeader>
            <CardTitle>{t('products.fields.description')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <p className="whitespace-pre-wrap">{p.description || <span className="text-muted-foreground">{t('products.descriptionEmpty')}</span>}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-muted-foreground">
              <dt>{t('customers.fields.createdAt')}</dt>
              <dd>{formatDateTime(p.createdAt)}</dd>
              <dt>{t('products.updatedAt')}</dt>
              <dd>{formatDateTime(p.updatedAt)}</dd>
            </dl>
          </CardContent>
        </Card>
      </div>

      {can('customer.read') && <ProductCustomers productId={p.id} />}

      {editing && <ProductDialog product={p} onClose={() => setEditing(false)} />}

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('products.deleteTitle', { name: p.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t('products.deleteDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault()
                remove.mutate()
              }}
            >
              {remove.isPending && <Spinner data-icon="inline-start" />}
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** One image per product, stored in the company Google Drive by the server. */
function ImageCard({ product: p, manage }: { product: ProductDetail; manage: boolean }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const done = (fresh: ProductDetail) => {
    queryClient.setQueryData(productKey(p.id), fresh)
    void queryClient.invalidateQueries({ queryKey: [...PRODUCTS_KEY, 'list'] })
  }

  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return api.put<ProductDetail>(`/products/${p.id}/image`, form)
    },
    onSuccess: (fresh) => {
      done(fresh)
      toast.success(t('products.imageSaved'))
    },
  })
  const clear = useMutation({
    mutationFn: () => api.delete<ProductDetail>(`/products/${p.id}/image`),
    onSuccess: done,
  })
  const busy = upload.isPending || clear.isPending
  const can = useCan()
  const noDrive = upload.error instanceof ApiError && upload.error.code === 'DRIVE_NOT_CONNECTED'

  const choose = (file?: File) => {
    if (!file) return
    if (file.size > MAX_IMAGE_BYTES) return void toast.error(t('products.imageTooLarge'))
    upload.mutate(file)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('products.image')}</CardTitle>
        {manage && <CardDescription>{t('products.imageHint')}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="relative">
          <ProductThumb product={p} className="aspect-square size-auto w-full" />
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center rounded-md bg-background/70">
              <Spinner className="size-6 text-primary" />
            </div>
          )}
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            <input
              ref={input}
              type="file"
              accept={IMAGE_TYPES}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                choose(e.target.files?.[0])
                e.target.value = '' // the same file can be chosen again
              }}
            />
            <Button variant="outline" size="sm" className="flex-1" disabled={busy} onClick={() => input.current?.click()}>
              {p.imageUrl ? <ImageUpIcon data-icon="inline-start" /> : <ImagePlusIcon data-icon="inline-start" />}
              {p.imageUrl ? t('products.replaceImage') : t('products.addImage')}
            </Button>
            {noDrive && can('settings.manage') && (
              <Link to="/settings/drive" className="w-full text-sm text-primary hover:underline">
                {t('products.connectDrive')}
              </Link>
            )}
            {p.imageUrl && (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => clear.mutate()}>
                <Trash2Icon data-icon="inline-start" />
                {t('products.removeImage')}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** The customers that have this product, in the user's data scope (GET /customers?productId=). */
function ProductCustomers({ productId }: { productId: string }) {
  const { t } = useTranslation()
  const rowLink = useRowLink()
  const list = usePaged<CustomerRow>(['customers', 'list', 'product', productId], `/customers?productId=${productId}&sort=name`)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('products.customersTitle')}</CardTitle>
        <CardDescription>{t('products.customersDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        {list.isPending ? (
          <RowsSkeleton rows={3} />
        ) : list.error && !list.items.length ? (
          <LoadError error={list.error} onRetry={() => void list.refetch()} />
        ) : !list.items.length ? (
          <ListEmpty icon={UsersIcon} title={t('products.noCustomersTitle')} />
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader className="bg-table-head">
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t('customers.fields.code')}</TableHead>
                    <TableHead>{t('customers.fields.name')}</TableHead>
                    <TableHead>{t('customers.fields.location')}</TableHead>
                    <TableHead>{t('customers.fields.owner')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.items.map((c) => (
                    <TableRow key={c.id} className="cursor-pointer hover:bg-row-hover" {...rowLink(`/customers/${c.id}?tab=products`)}>
                      <TableCell className="font-mono text-xs text-foreground">{c.code}</TableCell>
                      <TableCell className="max-w-64 truncate">
                        <Link to={`/customers/${c.id}?tab=products`} className="font-semibold hover:text-primary hover:underline">
                          {c.name}
                        </Link>
                      </TableCell>
                      <TableCell className="max-w-48 truncate">{[c.city, countryName(c.countryCode)].filter(Boolean).join(', ')}</TableCell>
                      <TableCell className="max-w-40 truncate">{c.owner.name}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <PageNav {...list} />
          </>
        )}
      </CardContent>
    </Card>
  )
}
