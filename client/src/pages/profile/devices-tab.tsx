import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOutIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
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
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { DEVICE_ICONS, deviceName, locationLabel, SESSIONS_KEY, type Session } from '@/lib/account'
import { api } from '@/lib/api'
import { formatDateTime, formatRelative } from '@/lib/format'

/** The signed-in user's devices, or with `userId` another user's (admins with user.manage). */
export function DevicesTab({ userId }: { userId?: string } = {}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [confirmAll, setConfirmAll] = useState(false)
  const base = userId ? `/users/${userId}` : '/me'
  const key = userId ? ['users', userId, 'sessions'] : SESSIONS_KEY
  // An admin looking at someone else has no "this device": every session is one they may end.
  const all = !!userId
  const sessions = useQuery({ queryKey: key, queryFn: ({ signal }) => api.get<Session[]>(`${base}/sessions`, signal) })

  const refresh = () => queryClient.invalidateQueries({ queryKey: key })
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`${base}/sessions/${encodeURIComponent(id)}`),
    onSuccess: () => {
      toast.success(t('account.deviceSignedOut'))
      return refresh()
    },
  })
  const revokeAll = useMutation({
    mutationFn: () => api.delete<{ revoked: number }>(`${base}/sessions`),
    onSuccess: ({ revoked }) => {
      setConfirmAll(false)
      toast.success(t('account.otherDevicesSignedOut', { count: revoked }))
      return refresh()
    },
  })

  const others = sessions.data?.filter((s) => !s.current).length ?? 0

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('account.devicesTitle')}</CardTitle>
        <CardDescription>{all ? t('account.userDevicesDescription') : t('account.devicesDescription')}</CardDescription>
        {others > 0 && (
          <CardAction>
            <Button variant="outline" onClick={() => setConfirmAll(true)}>
              <LogOutIcon data-icon="inline-start" />
              {all ? t('account.signOutAll') : t('account.signOutOthers')}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {sessions.isPending ? (
          <RowsSkeleton rows={3} />
        ) : sessions.error ? (
          <LoadError error={sessions.error} onRetry={() => void sessions.refetch()} />
        ) : !sessions.data.length ? (
          <ListEmpty />
        ) : (
          <ul className="flex flex-col">
            {sessions.data.map((s, i) => {
              const Icon = DEVICE_ICONS[s.deviceType] ?? DEVICE_ICONS.unknown
              return (
                <li key={s.id}>
                  {i > 0 && <Separator />}
                  <div className="flex flex-wrap items-center gap-3 py-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <Icon className="size-5" />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {deviceName(t, s)}
                        {s.current && <Badge className="bg-tone-green text-tone-green-fg">{t('account.thisDevice')}</Badge>}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {locationLabel(t, s.location)}
                        {s.ip && ` · ${s.ip}`}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        <span title={formatDateTime(s.lastActiveAt)}>
                          {s.current ? t('account.activeNow') : t('account.lastActive', { time: formatRelative(s.lastActiveAt) })}
                        </span>
                        {' · '}
                        {t('account.signedInAt', { time: formatDateTime(s.createdAt) })}
                      </span>
                    </div>
                    {!s.current && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={revoke.isPending && revoke.variables === s.id}
                        onClick={() => revoke.mutate(s.id)}
                      >
                        {revoke.isPending && revoke.variables === s.id && <Spinner data-icon="inline-start" />}
                        {t('account.signOutDevice')}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={confirmAll} onOpenChange={setConfirmAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{all ? t('account.signOutAllTitle') : t('account.signOutOthersTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {all ? t('account.signOutAllDescription', { count: others }) : t('account.signOutOthersDescription', { count: others })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={revokeAll.isPending}
              onClick={(e) => {
                e.preventDefault() // stay open until it's done
                revokeAll.mutate()
              }}
            >
              {revokeAll.isPending && <Spinner data-icon="inline-start" />}
              {all ? t('account.signOutAll') : t('account.signOutOthers')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
