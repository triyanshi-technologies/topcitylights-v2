import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { CopyIcon, EyeIcon, PencilIcon, PlusIcon, ShieldIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm, type Control } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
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
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { api, ApiError, errorMessage } from '@/lib/api'
import { useCan, type Permission } from '@/lib/auth'
import { DATA_SCOPES, permissionLabel, ROLES_KEY, usePermissionGroups, useRoles, type DataScope, type Role } from '@/lib/team'
import { fieldError } from '@/lib/validation'

export function RolesSection() {
  const { t } = useTranslation()
  const can = useCan()
  const manage = can('role.manage')
  const queryClient = useQueryClient()
  const roles = useRoles()
  const [editing, setEditing] = useState<{ role?: Role; readOnly?: boolean } | null>(null)
  const [removing, setRemoving] = useState<Role | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ROLES_KEY })

  const clone = useMutation({
    mutationFn: (r: Role) => api.post<Role>(`/roles/${r.id}/clone`, {}),
    onSuccess: async (copy) => {
      toast.success(t('team.roles.cloned', { name: copy.name }))
      await refresh()
      setEditing({ role: { ...copy, userCount: 0 } }) // straight into editing the copy
    },
  })
  const remove = useMutation({
    mutationFn: (r: Role) => api.delete(`/roles/${r.id}`),
    onSuccess: async () => {
      setRemoving(null)
      toast.success(t('team.roles.deleted'))
      await refresh()
    },
    onError: () => setRemoving(null),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('team.roles.title')}</CardTitle>
        <CardDescription>{t('team.roles.description')}</CardDescription>
        {manage && (
          <CardAction>
            <Button size="sm" onClick={() => setEditing({})}>
              <PlusIcon data-icon="inline-start" />
              {t('team.roles.new')}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {roles.isPending ? (
          <RowsSkeleton />
        ) : roles.error ? (
          <LoadError error={roles.error} onRetry={() => void roles.refetch()} />
        ) : !roles.data.length ? (
          <ListEmpty icon={ShieldIcon} />
        ) : (
          <ul className="flex flex-col">
            {roles.data.map((r, i) => (
              <li key={r.id}>
                {i > 0 && <Separator />}
                <div className="flex flex-wrap items-start gap-3 py-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      {r.name}
                    </span>
                    {r.description && <span className="text-sm text-muted-foreground">{r.description}</span>}
                    <span className="text-xs text-muted-foreground">
                      {t(`team.scopes.${r.dataScope}`)} · {t('team.roles.permissionCount', { count: r.permissions.length })} ·{' '}
                      {t('team.roles.userCount', { count: r.userCount })}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    {r.isSystem || !manage ? (
                      <Button variant="ghost" size="sm" onClick={() => setEditing({ role: r, readOnly: true })}>
                        <EyeIcon data-icon="inline-start" />
                        {t('team.roles.view')}
                      </Button>
                    ) : (
                      <Button variant="ghost" size="icon-sm" aria-label={t('common.edit')} title={t('common.edit')} onClick={() => setEditing({ role: r })}>
                        <PencilIcon />
                      </Button>
                    )}
                    {manage && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('team.roles.clone')}
                        title={t('team.roles.clone')}
                        disabled={clone.isPending}
                        onClick={() => clone.mutate(r)}
                      >
                        <CopyIcon />
                      </Button>
                    )}
                    {manage && !r.isSystem && (
                      <Button variant="ghost" size="icon-sm" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => setRemoving(r)}>
                        <Trash2Icon />
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      {editing && <RoleDialog {...editing} onClose={() => setEditing(null)} onSaved={refresh} />}

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('team.roles.deleteTitle', { name: removing?.name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.userCount ? t('team.roles.inUseDescription', { count: removing.userCount }) : t('team.roles.deleteDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            {!removing?.userCount && (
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
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

const schema = z.object({
  name: z.string().trim().min(1, 'team.roles.nameRequired').max(60, 'validation.tooLong'),
  description: z.string().trim().max(300, 'validation.tooLong'),
  dataScope: z.enum(DATA_SCOPES),
  permissions: z.array(z.string()),
})
type Values = z.infer<typeof schema>

function RoleDialog({
  role,
  readOnly,
  onClose,
  onSaved,
}: {
  role?: Role
  readOnly?: boolean
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const groups = usePermissionGroups()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: role?.name ?? '',
      description: role?.description ?? '',
      dataScope: role?.dataScope ?? 'OWN',
      permissions: role?.permissions ?? ['customer.read'],
    },
  })
  const { errors } = form.formState

  const save = useMutation({
    mutationFn: (v: Values) => (role ? api.patch(`/roles/${role.id}`, v) : api.post('/roles', v)),
    meta: { skipErrorToast: true },
    onSuccess: async () => {
      toast.success(role ? t('team.roles.saved') : t('team.roles.created'))
      await onSaved()
      onClose()
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'ALREADY_EXISTS') form.setError('name', { message: 'team.roles.nameTaken' })
      else toast.error(errorMessage(e)) // e.g. LAST_ADMIN: removing user management from the last admins
    },
  })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <form noValidate className="flex flex-col gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <DialogHeader>
            <DialogTitle>{readOnly ? role?.name : role ? t('team.roles.editTitle') : t('team.roles.newTitle')}</DialogTitle>
            {readOnly && <DialogDescription>{t('team.roles.builtInDescription')}</DialogDescription>}
          </DialogHeader>
          <fieldset disabled={readOnly} className="flex flex-col gap-4">
            {!readOnly && (
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.name}>
                  <FieldLabel htmlFor="role-name">{t('team.roles.name')}</FieldLabel>
                  <Input id="role-name" autoFocus aria-invalid={!!errors.name} {...form.register('name')} />
                  <FieldError>{fieldError(t, errors.name)}</FieldError>
                </Field>
                <ScopeField control={form.control} />
                <Field data-invalid={!!errors.description} className="sm:col-span-2">
                  <FieldLabel htmlFor="role-description">{t('team.roles.roleDescription')}</FieldLabel>
                  <Textarea id="role-description" rows={2} aria-invalid={!!errors.description} {...form.register('description')} />
                  <FieldError>{fieldError(t, errors.description)}</FieldError>
                </Field>
              </FieldGroup>
            )}
            {readOnly && <ScopeField control={form.control} disabled />}

            <Controller
              control={form.control}
              name="permissions"
              render={({ field }) => (
                <div className="grid gap-4 sm:grid-cols-2">
                  {Object.entries(groups.data ?? {}).map(([group, perms]) => (
                    <FieldSet key={group} className="rounded-lg border p-3">
                      <FieldLegend variant="label">{t(`team.permGroups.${group}` as ParseKeys, { defaultValue: group })}</FieldLegend>
                      <div className="flex flex-col gap-2">
                        {perms.map((p: Permission) => (
                          <Field key={p} orientation="horizontal">
                            <Checkbox
                              id={`perm-${p}`}
                              disabled={readOnly}
                              checked={field.value.includes(p)}
                              onCheckedChange={(on) => {
                                // The current list, not this render's copy: two quick ticks must both count.
                                const now = form.getValues('permissions')
                                field.onChange(on ? [...new Set([...now, p])] : now.filter((x) => x !== p))
                              }}
                            />
                            <FieldLabel htmlFor={`perm-${p}`} className="font-normal">
                              {t(permissionLabel(p), { defaultValue: p })}
                            </FieldLabel>
                          </Field>
                        ))}
                      </div>
                    </FieldSet>
                  ))}
                </div>
              )}
            />
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {readOnly ? t('team.roles.close') : t('common.cancel')}
            </Button>
            {!readOnly && (
              <Button type="submit" disabled={save.isPending}>
                {save.isPending && <Spinner data-icon="inline-start" />}
                {role ? t('common.save') : t('team.roles.create')}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ScopeField({ control, disabled }: { control: Control<Values>; disabled?: boolean }) {
  const { t } = useTranslation()
  return (
    <Controller
      control={control}
      name="dataScope"
      render={({ field }) => (
        <Field>
          <FieldLabel htmlFor="role-scope">{t('team.roles.dataScope')}</FieldLabel>
          <Select value={field.value} disabled={disabled} onValueChange={(v) => field.onChange(v as DataScope)}>
            <SelectTrigger id="role-scope" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {DATA_SCOPES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`team.scopes.${s}`)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldDescription>{t(`team.scopeHints.${field.value}`)}</FieldDescription>
        </Field>
      )}
    />
  )
}
