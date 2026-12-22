import { useMutation, useQueryClient } from '@tanstack/react-query'
import { PackageIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ListEmpty, LoadError, LoadMore, RowsSkeleton } from '@/components/list-states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { customerKey, CUSTOMERS_KEY, productImage, type Customer, type CustomerProduct, type Product } from '@/lib/customers'
import { qs } from '@/lib/format'
import { usePaged } from '@/lib/paged'

const linksKey = (id: string) => [...CUSTOMERS_KEY, 'products', id] as const

function useRefresh(customerId: string) {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: linksKey(customerId) }),
      queryClient.invalidateQueries({ queryKey: [...CUSTOMERS_KEY, 'events', customerId] }),
      queryClient.invalidateQueries({ queryKey: customerKey(customerId) }),
    ])
}

function Thumb({ product }: { product: Pick<Product, 'imageUrl' | 'name'> }) {
  const src = productImage(product)
  return src ? (
    <img src={src} alt="" loading="lazy" className="size-10 shrink-0 rounded-md border object-cover" />
  ) : (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
      <PackageIcon className="size-4" />
    </span>
  )
}

export function ProductsTab({ customer, canEdit }: { customer: Customer; canEdit: boolean }) {
  const { t } = useTranslation()
  const links = usePaged<CustomerProduct>(linksKey(customer.id), `/customers/${customer.id}/products?limit=50`)
  const refresh = useRefresh(customer.id)
  const [adding, setAdding] = useState(false)
  const [noteFor, setNoteFor] = useState<CustomerProduct | null>(null)

  const remove = useMutation({
    mutationFn: (productId: string) => api.delete(`/customers/${customer.id}/products/${productId}`),
    onSuccess: async () => {
      toast.success(t('customers.products.removed'))
      await refresh()
    },
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('customers.products.title')}</CardTitle>
        {canEdit && (
          <CardAction>
            <Button size="sm" onClick={() => setAdding(true)}>
              <PlusIcon data-icon="inline-start" />
              {t('customers.products.add')}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {links.isPending ? (
          <RowsSkeleton rows={3} />
        ) : links.error && !links.items.length ? (
          <LoadError error={links.error} onRetry={() => void links.refetch()} />
        ) : !links.items.length ? (
          <ListEmpty icon={PackageIcon} title={t('customers.products.emptyTitle')} />
        ) : (
          <>
            <ul className="flex flex-col">
              {links.items.map((l, i) => (
                <li key={l.product.id}>
                  {i > 0 && <Separator />}
                  <div className="flex items-start gap-3 py-3">
                    <Thumb product={l.product} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {l.product.name}
                        {!l.product.isActive && <Badge variant="outline">{t('customers.products.inactive')}</Badge>}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">{l.product.sku}</span>
                      {l.note && <p className="text-sm whitespace-pre-wrap">{l.note}</p>}
                    </div>
                    {canEdit && (
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('customers.products.editNote')}
                          title={t('customers.products.editNote')}
                          onClick={() => setNoteFor(l)}
                        >
                          <PencilIcon />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('common.delete')}
                          title={t('common.delete')}
                          disabled={remove.isPending && remove.variables === l.product.id}
                          onClick={() => remove.mutate(l.product.id)}
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <LoadMore {...links} />
          </>
        )}
      </CardContent>

      {adding && (
        <AddProductsDialog
          customerId={customer.id}
          linked={new Set(links.items.map((l) => l.product.id))}
          onClose={() => setAdding(false)}
          onSaved={refresh}
        />
      )}
      {noteFor && <NoteDialog customerId={customer.id} link={noteFor} onClose={() => setNoteFor(null)} onSaved={refresh} />}
    </Card>
  )
}

function AddProductsDialog({
  customerId,
  linked,
  onClose,
  onSaved,
}: {
  customerId: string
  linked: Set<string>
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const products = usePaged<Product>(['products', 'picker'], `/products${qs({ q, active: true, limit: 25 })}`)

  const add = useMutation({
    mutationFn: () =>
      api.post<{ added: number; skipped: number }>(`/customers/${customerId}/products`, {
        productIds: [...picked],
        ...(note.trim() && { note: note.trim() }),
      }),
    onSuccess: async ({ added }) => {
      toast.success(t('customers.products.added', { count: added }))
      await onSaved()
      onClose()
    },
  })

  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('customers.products.addTitle')}</DialogTitle>
          <DialogDescription>{t('customers.products.addDescription')}</DialogDescription>
        </DialogHeader>
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('customers.products.searchPlaceholder')}
            aria-label={t('customers.products.searchPlaceholder')}
          />
        </InputGroup>
        <div className="max-h-72 overflow-y-auto rounded-lg border">
          {products.isPending ? (
            <div className="p-3">
              <RowsSkeleton rows={4} />
            </div>
          ) : !products.items.length ? (
            <ListEmpty icon={PackageIcon} title={t('customers.products.noProductsTitle')} />
          ) : (
            <ul>
              {products.items.map((p) => {
                const already = linked.has(p.id)
                return (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-row-hover has-disabled:cursor-default has-disabled:opacity-60">
                      <Checkbox
                        checked={already || picked.has(p.id)}
                        disabled={already}
                        onCheckedChange={(v) => toggle(p.id, v === true)}
                      />
                      <Thumb product={p} />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">{p.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {p.sku}
                          {already && ` · ${t('customers.products.alreadyLinked')}`}
                        </span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          <LoadMore {...products} />
        </div>
        <Field>
          <FieldLabel htmlFor="link-note">{t('customers.products.note')}</FieldLabel>
          <Textarea id="link-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!picked.size || add.isPending} onClick={() => add.mutate()}>
            {add.isPending && <Spinner data-icon="inline-start" />}
            {t('customers.products.addSubmit', { count: picked.size })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function NoteDialog({
  customerId,
  link,
  onClose,
  onSaved,
}: {
  customerId: string
  link: CustomerProduct
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const [note, setNote] = useState(link.note ?? '')
  const save = useMutation({
    // '' clears the note.
    mutationFn: () => api.put(`/customers/${customerId}/products/${link.product.id}`, { note: note.trim() }),
    onSuccess: async () => {
      await onSaved()
      onClose()
    },
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('customers.products.noteTitle', { name: link.product.name })}</DialogTitle>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="edit-link-note" className="sr-only">
            {t('customers.products.note')}
          </FieldLabel>
          <Textarea id="edit-link-note" rows={4} maxLength={1000} autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Spinner data-icon="inline-start" />}
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
