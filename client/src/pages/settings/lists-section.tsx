import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { ListIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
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
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { api, ApiError, errorMessage } from '@/lib/api'
import { matchScore } from '@/lib/search'
import type { LookupSlug, LookupValue } from '@/lib/customers'
import { fieldError } from '@/lib/validation'

interface FullValue extends LookupValue {
  isActive: boolean
  sortOrder: number
}

const LISTS: { slug: LookupSlug; label: ParseKeys }[] = [
  { slug: 'type', label: 'customers.fields.type' },
  { slug: 'source', label: 'customers.fields.source' },
  { slug: 'grade', label: 'customers.fields.grade' },
  { slug: 'business-type', label: 'customers.fields.businessType' },
  { slug: 'country', label: 'customers.fields.country' },
]

/** ['lookups', list] is what the pickers use: refreshing it updates every form at once. */
const allKey = (list: LookupSlug) => ['lookups', list, 'all'] as const

export function ListsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const list = LISTS.find((l) => l.slug === params.get('list')) ?? LISTS[0]
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<FullValue | 'new' | null>(null)
  const [removing, setRemoving] = useState<FullValue | null>(null)

  const values = useQuery({
    queryKey: allKey(list.slug),
    queryFn: ({ signal }) => api.get<FullValue[]>(`/lookups/${list.slug}?all=true`, signal),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['lookups', list.slug] })

  // A switch answers at once; a refusal puts it back.
  const setActive = (id: string, isActive: boolean) =>
    queryClient.setQueryData<FullValue[]>(allKey(list.slug), (vs) => vs?.map((x) => (x.id === id ? { ...x, isActive } : x)))
  const toggle = useMutation({
    mutationFn: (v: FullValue) => api.patch(`/lookups/${list.slug}/${v.id}`, { isActive: !v.isActive }),
    onMutate: (v) => setActive(v.id, !v.isActive),
    onError: (_e, v) => setActive(v.id, v.isActive),
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: (v: FullValue) => api.delete(`/lookups/${list.slug}/${v.id}`),
    // IN_USE gets its own message in the dialog, which stays open.
    meta: { skipErrorToast: true },
    onSuccess: async () => {
      setRemoving(null)
      toast.success(t('settings.lists.deleted'))
      await refresh()
    },
  })

  const q = search.trim()
  // Starts-with (and the code) first: "IN" finds India before Argentina.
  const shown = (values.data ?? [])
    .map((v) => ({ v, score: matchScore(q, v.name, v.code ? [v.code] : []) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.v)
  const inUse = remove.error instanceof ApiError && remove.error.code === 'IN_USE'

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('settings.lists.title')}</CardTitle>
        <CardDescription>{t('settings.lists.description')}</CardDescription>
        <CardAction>
          <Button size="sm" onClick={() => setEditing('new')}>
            <PlusIcon data-icon="inline-start" />
            {t('settings.lists.add')}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ToggleGroup
          type="single"
          variant="outline"
          value={list.slug}
          onValueChange={(v) => {
            if (!v) return
            setSearch('')
            setParams({ list: v }, { replace: true })
          }}
          aria-label={t('settings.lists.which')}
          className="flex-wrap justify-start"
        >
          {LISTS.map((l) => (
            <ToggleGroupItem key={l.slug} value={l.slug}>
              {t(l.label)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <InputGroup className="sm:w-72">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('settings.lists.searchPlaceholder')}
            aria-label={t('settings.lists.searchPlaceholder')}
          />
        </InputGroup>

        {values.isPending ? (
          <RowsSkeleton />
        ) : values.error ? (
          <LoadError error={values.error} onRetry={() => void values.refetch()} />
        ) : !shown.length ? (
          <ListEmpty icon={ListIcon} title={q ? t('settings.lists.noMatchesTitle') : t('settings.lists.emptyTitle')} />
        ) : (
          <div className="max-h-128 overflow-auto rounded-lg border">
            <Table>
              <TableHeader className="sticky top-0 z-1 bg-field">
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('settings.lists.name')}</TableHead>
                  <TableHead>{t('settings.lists.code')}</TableHead>
                  <TableHead className="w-24">{t('settings.lists.order')}</TableHead>
                  <TableHead className="w-24">{t('settings.lists.active')}</TableHead>
                  <TableHead className="w-20">
                    <span className="sr-only">{t('settings.lists.actions')}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((v) => (
                  <TableRow key={v.id} className="hover:bg-row-hover">
                    <TableCell className={v.isActive ? 'font-medium' : 'text-muted-foreground'}>{v.name}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{v.code}</TableCell>
                    <TableCell className="text-muted-foreground">{v.sortOrder}</TableCell>
                    <TableCell>
                      <Switch
                        size="sm"
                        checked={v.isActive}
                        disabled={toggle.isPending && toggle.variables?.id === v.id}
                        onCheckedChange={() => toggle.mutate(v)}
                        aria-label={t('settings.lists.activeFor', { name: v.name })}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon-sm" aria-label={t('common.edit')} title={t('common.edit')} onClick={() => setEditing(v)}>
                          <PencilIcon />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('common.delete')}
                          title={t('common.delete')}
                          onClick={() => {
                            remove.reset()
                            setRemoving(v)
                          }}
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t('settings.lists.inactiveHint')}</p>
      </CardContent>

      {editing && (
        <ValueDialog
          list={list.slug}
          value={editing === 'new' ? undefined : editing}
          nextOrder={Math.max(0, ...(values.data ?? []).map((v) => v.sortOrder)) + 1}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.lists.deleteTitle', { name: removing?.name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {inUse ? t('settings.lists.inUseDescription') : remove.error ? errorMessage(remove.error) : t('settings.lists.deleteDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            {inUse && removing?.isActive ? (
              <AlertDialogAction
                onClick={() => {
                  toggle.mutate(removing)
                  setRemoving(null)
                }}
              >
                {t('settings.lists.deactivate')}
              </AlertDialogAction>
            ) : (
              !inUse && (
                <AlertDialogAction
                  variant="destructive"
                  disabled={remove.isPending}
                  onClick={(e) => {
                    e.preventDefault()
                    if (removing) remove.mutate(removing)
                  }}
                >
                  {remove.isPending && <Spinner data-icon="inline-start" />}
                  {t('common.delete')}
                </AlertDialogAction>
              )
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

/** Same rules as the server's lookup schemas. */
const schema = z.object({
  name: z.string().trim().min(1, 'validation.valueNameRequired').max(100, 'validation.tooLong'),
  code: z.string().trim().max(20, 'validation.tooLong'),
  sortOrder: z.number({ error: 'validation.wholeNumber' }).int('validation.wholeNumber').min(0, 'validation.wholeNumber').max(100_000, 'validation.tooLong'),
})
type Values = z.infer<typeof schema>

function ValueDialog({
  list,
  value,
  nextOrder,
  onClose,
  onSaved,
}: {
  list: LookupSlug
  value?: FullValue
  nextOrder: number
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: value?.name ?? '', code: value?.code ?? '', sortOrder: value?.sortOrder ?? nextOrder },
  })
  const { errors } = form.formState

  const save = useMutation({
    mutationFn: (v: Values) => {
      const body = { ...v, code: v.code || null }
      return value ? api.patch(`/lookups/${list}/${value.id}`, body) : api.post(`/lookups/${list}`, body)
    },
    meta: { skipErrorToast: true },
    onSuccess: async () => {
      toast.success(value ? t('settings.lists.saved') : t('settings.lists.added'))
      await onSaved()
      onClose()
    },
    onError: (e) => {
      // A duplicate name or code (ignoring case) in this list.
      if (e instanceof ApiError && e.code === 'ALREADY_EXISTS') form.setError('name', { message: 'settings.lists.duplicate' })
      else toast.error(errorMessage(e))
    },
  })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form noValidate className="flex flex-col gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <DialogHeader>
            <DialogTitle>{value ? t('settings.lists.editTitle') : t('settings.lists.addTitle')}</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="value-name">{t('settings.lists.name')}</FieldLabel>
              <Input id="value-name" autoFocus aria-invalid={!!errors.name} {...form.register('name')} />
              <FieldError>{fieldError(t, errors.name)}</FieldError>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.code}>
                <FieldLabel htmlFor="value-code">{t('settings.lists.code')}</FieldLabel>
                <Input id="value-code" className="font-mono" aria-invalid={!!errors.code} {...form.register('code')} />
                {errors.code ? (
                  <FieldError>{fieldError(t, errors.code)}</FieldError>
                ) : (
                  <FieldDescription>{list === 'country' ? t('settings.lists.countryCodeHint') : t('settings.lists.codeHint')}</FieldDescription>
                )}
              </Field>
              <Field data-invalid={!!errors.sortOrder}>
                <FieldLabel htmlFor="value-order">{t('settings.lists.order')}</FieldLabel>
                <Input
                  id="value-order"
                  type="number"
                  min={0}
                  step={1}
                  aria-invalid={!!errors.sortOrder}
                  {...form.register('sortOrder', { valueAsNumber: true })}
                />
                {errors.sortOrder ? (
                  <FieldError>{fieldError(t, errors.sortOrder)}</FieldError>
                ) : (
                  <FieldDescription>{t('settings.lists.orderHint')}</FieldDescription>
                )}
              </Field>
            </div>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              {t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
