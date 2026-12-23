import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  BanIcon,
  CheckCircle2Icon,
  HistoryIcon,
  MailIcon,
  MoreHorizontalIcon,
  PencilIcon,
  SearchIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UsersIcon,
} from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { api, ApiError, errorMessage } from '@/lib/api'
import { useCurrentUser } from '@/lib/auth'
import { formatDate, formatRelative } from '@/lib/format'
import { matchScore } from '@/lib/search'
import { useRoles, USERS_KEY, useUsers, type TeamUser, type UserStatus } from '@/lib/team'
import { cn } from '@/lib/utils'
import { DevicesTab } from '@/pages/profile/devices-tab'
import { LoginHistoryTab } from '@/pages/profile/login-history-tab'
import { fieldError } from '@/lib/validation'

const STATUS_BADGE: Record<UserStatus, string> = {
  ACTIVE: 'bg-tone-green text-tone-green-fg',
  INVITED: 'bg-tone-amber text-tone-amber-fg',
  DISABLED: 'bg-muted text-muted-foreground',
}

export function UsersSection() {
  const { t } = useTranslation()
  const me = useCurrentUser()
  const queryClient = useQueryClient()
  const users = useUsers()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'all' | UserStatus>('all')
  const [dialog, setDialog] = useState<{ kind: 'invite' } | { kind: 'edit' | 'activity' | 'disable'; user: TeamUser } | null>(null)

  const refresh = () => queryClient.invalidateQueries({ queryKey: USERS_KEY })
  const enable = useMutation({
    mutationFn: (u: TeamUser) => api.post(`/users/${u.id}/enable`),
    onSuccess: async () => {
      toast.success(t('team.users.enabled'))
      await refresh()
    },
  })
  const resend = useMutation({
    mutationFn: (u: TeamUser) => api.post<{ inviteSent: boolean }>(`/users/${u.id}/resend-invite`),
    onSuccess: ({ inviteSent }, u) =>
      inviteSent ? toast.success(t('team.users.inviteResent', { email: u.email })) : toast.error(t('team.users.inviteNotSent')),
  })

  const shown = (users.data ?? [])
    .filter((u) => status === 'all' || u.status === status)
    .map((u) => ({ u, score: matchScore(search, u.name, [u.email, u.role.name]) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.u)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('team.users.title')}</CardTitle>
        <CardDescription>{t('team.users.description')}</CardDescription>
        <CardAction>
          <Button size="sm" onClick={() => setDialog({ kind: 'invite' })}>
            <UserPlusIcon data-icon="inline-start" />
            {t('team.users.invite')}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="sm:w-72">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('team.users.searchPlaceholder')}
              aria-label={t('team.users.searchPlaceholder')}
            />
          </InputGroup>
          <ToggleGroup
            type="single"
            variant="outline"
            value={status}
            onValueChange={(v) => v && setStatus(v as typeof status)}
            aria-label={t('team.users.statusLabel')}
            className="flex-wrap"
          >
            {(['all', 'ACTIVE', 'INVITED', 'DISABLED'] as const).map((s) => (
              <ToggleGroupItem key={s} value={s}>
                {t(`team.users.status.${s}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {users.isPending ? (
          <RowsSkeleton />
        ) : users.error ? (
          <LoadError error={users.error} onRetry={() => void users.refetch()} />
        ) : !shown.length ? (
          <ListEmpty icon={UsersIcon} title={t('team.users.noMatchesTitle')} />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader className="bg-table-head">
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('team.users.user')}</TableHead>
                  <TableHead>{t('team.users.role')}</TableHead>
                  <TableHead>{t('team.users.statusLabel')}</TableHead>
                  <TableHead>{t('team.users.lastLogin')}</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">{t('settings.lists.actions')}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((u) => (
                  <TableRow key={u.id} className={cn('hover:bg-row-hover', u.status === 'DISABLED' && 'text-muted-foreground')}>
                    <TableCell className="max-w-72">
                      <div className="flex flex-col">
                        <span className="flex items-center gap-1.5 truncate font-medium">
                          {u.name}
                          {u.id === me.id && <Badge variant="outline">{t('team.users.you')}</Badge>}
                          {u.mfaEnabled && <ShieldCheckIcon className="size-3.5 text-success" aria-label={t('team.users.mfaOn')} />}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">{u.email}</span>
                      </div>
                    </TableCell>
                    <TableCell>{u.role.name}</TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[u.status]}>{t(`team.users.status.${u.status}`)}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground" title={formatDate(u.lastLoginAt)}>
                      {u.lastLoginAt ? formatRelative(u.lastLoginAt) : t('team.users.never')}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={t('team.users.actionsFor', { name: u.name })}>
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuGroup>
                            <DropdownMenuItem onSelect={() => setDialog({ kind: 'edit', user: u })}>
                              <PencilIcon />
                              {t('common.edit')}
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setDialog({ kind: 'activity', user: u })}>
                              <HistoryIcon />
                              {t('team.users.activity')}
                            </DropdownMenuItem>
                            {u.status === 'INVITED' && (
                              <DropdownMenuItem onSelect={() => resend.mutate(u)}>
                                <MailIcon />
                                {t('team.users.resendInvite')}
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuGroup>
                          {u.id !== me.id && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuGroup>
                                {u.status === 'DISABLED' ? (
                                  <DropdownMenuItem onSelect={() => enable.mutate(u)}>
                                    <CheckCircle2Icon />
                                    {t('team.users.enable')}
                                  </DropdownMenuItem>
                                ) : (
                                  <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ kind: 'disable', user: u })}>
                                    <BanIcon />
                                    {t('team.users.disable')}
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuGroup>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      {dialog?.kind === 'invite' && <UserDialog onClose={() => setDialog(null)} onSaved={refresh} />}
      {dialog?.kind === 'edit' && <UserDialog user={dialog.user} onClose={() => setDialog(null)} onSaved={refresh} />}
      {dialog?.kind === 'disable' && <DisableDialog user={dialog.user} onClose={() => setDialog(null)} onDone={refresh} />}
      <Sheet open={dialog?.kind === 'activity'} onOpenChange={(o) => !o && setDialog(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {dialog?.kind === 'activity' && (
            <>
              <SheetHeader>
                <SheetTitle>{dialog.user.name}</SheetTitle>
                <SheetDescription>{dialog.user.email}</SheetDescription>
              </SheetHeader>
              <Tabs defaultValue="devices" className="px-4 pb-4">
                <TabsList variant="line">
                  <TabsTrigger value="devices">{t('account.tabs.devices')}</TabsTrigger>
                  <TabsTrigger value="logins">{t('account.tabs.logins')}</TabsTrigger>
                </TabsList>
                <TabsContent value="devices" className="pt-3">
                  {/* Your own account: the profile's view, which keeps this browser signed in. */}
                  <DevicesTab userId={dialog.user.id === me.id ? undefined : dialog.user.id} />
                </TabsContent>
                <TabsContent value="logins" className="pt-3">
                  <LoginHistoryTab userId={dialog.user.id} />
                </TabsContent>
              </Tabs>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Card>
  )
}

const inviteSchema = z.object({
  email: z.string().trim().min(1, 'team.users.emailRequired').pipe(z.email('validation.email')),
  name: z.string().trim().min(1, 'team.users.nameRequired').max(100, 'validation.nameMax'),
  roleId: z.string().min(1, 'team.users.roleRequired'),
})
type Values = z.infer<typeof inviteSchema>

/** Invite (a new user gets an email to set a password) or edit name and role. */
function UserDialog({ user, onClose, onSaved }: { user?: TeamUser; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const { t } = useTranslation()
  const roles = useRoles()
  const form = useForm<Values>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: user?.email ?? '', name: user?.name ?? '', roleId: user?.role.id ?? '' },
  })
  const { errors } = form.formState

  const save = useMutation({
    mutationFn: async ({ email, ...v }: Values) => {
      const body = v
      if (user) {
        await api.patch(`/users/${user.id}`, body)
        return null
      }
      return api.post<{ inviteSent: boolean }>('/users', { ...body, email })
    },
    meta: { skipErrorToast: true },
    onSuccess: async (result, v) => {
      if (!result) toast.success(t('team.users.saved'))
      else if (result.inviteSent) toast.success(t('team.users.invited', { email: v.email.trim() }))
      // The account exists; only the email failed. Resend from the list.
      else toast.warning(t('team.users.inviteNotSent'))
      await onSaved()
      onClose()
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'ALREADY_EXISTS') form.setError('email', { message: 'team.users.emailTaken' })
      else toast.error(errorMessage(e))
    },
  })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form noValidate className="flex flex-col gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <DialogHeader>
            <DialogTitle>{user ? t('team.users.editTitle') : t('team.users.inviteTitle')}</DialogTitle>
            {!user && <DialogDescription>{t('team.users.inviteDescription')}</DialogDescription>}
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={!!errors.email} data-disabled={!!user}>
              <FieldLabel htmlFor="user-email">{t('auth.email')}</FieldLabel>
              <Input id="user-email" type="email" disabled={!!user} autoFocus={!user} aria-invalid={!!errors.email} {...form.register('email')} />
              <FieldError>{fieldError(t, errors.email)}</FieldError>
            </Field>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="user-name">{t('account.name')}</FieldLabel>
              <Input id="user-name" autoFocus={!!user} aria-invalid={!!errors.name} {...form.register('name')} />
              <FieldError>{fieldError(t, errors.name)}</FieldError>
            </Field>
            <Controller
              control={form.control}
              name="roleId"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="user-role">{t('team.users.role')}</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="user-role" className="w-full" aria-invalid={fieldState.invalid}>
                      <SelectValue placeholder={t('team.users.chooseRole')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {roles.data?.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldError>{fieldError(t, fieldState.error)}</FieldError>
                </Field>
              )}
            />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              {user ? t('common.save') : t('team.users.sendInvite')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DisableDialog({ user, onClose, onDone }: { user: TeamUser; onClose: () => void; onDone: () => Promise<unknown> }) {
  const { t } = useTranslation()
  const disable = useMutation({
    mutationFn: () => api.post(`/users/${user.id}/disable`),
    onSuccess: async () => {
      toast.success(t('team.users.disabled', { name: user.name }))
      await onDone()
      onClose()
    },
  })
  return (
    <AlertDialog open onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('team.users.disableTitle', { name: user.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t('team.users.disableDescription')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={disable.isPending}
            onClick={(e) => {
              e.preventDefault()
              disable.mutate()
            }}
          >
            {disable.isPending && <Spinner data-icon="inline-start" />}
            {t('team.users.disable')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
