import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleAlertIcon, CloudIcon, HardDriveIcon, LinkIcon, UnplugIcon, UsersRoundIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { LoadError, RowsSkeleton } from '@/components/list-states'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { api, ApiError, errorMessage } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { DRIVE_KEY, type DriveStatus } from '@/lib/settings'

const REASONS = ['code', 'api_disabled', 'scope', 'incomplete', 'google'] as const

/**
 * Where Google sends the browser back to (server DriveService.connect): ?connected=1, or
 * ?error=state|denied|drive, with &reason= for drive. Read once, then cleared so a reload doesn't repeat it.
 * Success is a toast; a failure stays on the page, since it may need steps in Google Cloud.
 */
function useConnectResult() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [problem] = useState(() => {
    const error = params.get('error')
    if (!error) return null
    if (error === 'denied') return t('settings.drive.denied')
    if (error === 'state') return t('settings.drive.expired')
    const reason = REASONS.find((r) => r === params.get('reason'))
    return reason ? t(`settings.drive.reasons.${reason}`) : t('settings.drive.failed')
  })
  const connected = params.get('connected')
  useEffect(() => {
    if (!connected && !params.get('error')) return
    // One id: StrictMode runs this twice in development.
    if (connected) toast.success(t('settings.drive.connectedToast'), { id: 'drive-connect-result' })
    setParams({}, { replace: true })
  }, [connected, params, setParams, t])
  return problem
}

export function DriveSection() {
  const { t } = useTranslation()
  const problem = useConnectResult()
  const status = useQuery({
    queryKey: DRIVE_KEY,
    queryFn: ({ signal }) => api.get<DriveStatus>('/settings/drive', signal),
    retry: false,
  })

  if (status.isPending) return <RowsSkeleton rows={3} />
  // The server answers 404 on every Drive route when Google isn't configured.
  if (status.error instanceof ApiError && status.error.status === 404)
    return (
      <Alert>
        <CircleAlertIcon />
        <AlertTitle>{t('settings.drive.unavailableTitle')}</AlertTitle>
        <AlertDescription>{t('settings.drive.unavailableDescription')}</AlertDescription>
      </Alert>
    )
  if (status.error) return <LoadError error={status.error} onRetry={() => void status.refetch()} />
  return (
    <div className="flex flex-col gap-4">
      {problem && !status.data.connected && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>{t('settings.drive.failedTitle')}</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {status.data.connected ? <Connected status={status.data} /> : <NotConnected />}
    </div>
  )
}

function NotConnected() {
  const { t } = useTranslation()
  const connect = useMutation({
    mutationFn: () => api.get<{ url: string }>('/settings/drive/connect'),
    // Google's consent page; it sends the browser back to /settings/drive.
    onSuccess: ({ url }) => window.location.assign(url),
  })
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {t('settings.drive.title')}
          <Badge variant="secondary">{t('settings.drive.notConnected')}</Badge>
        </CardTitle>
        <CardDescription>{t('settings.drive.description')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
          <li>{t('settings.drive.point1')}</li>
          <li>{t('settings.drive.point2')}</li>
          <li>{t('settings.drive.point3')}</li>
        </ul>
        <Button className="self-start" disabled={connect.isPending || connect.isSuccess} onClick={() => connect.mutate()}>
          {connect.isPending || connect.isSuccess ? <Spinner data-icon="inline-start" /> : <LinkIcon data-icon="inline-start" />}
          {t('settings.drive.connect')}
        </Button>
      </CardContent>
    </Card>
  )
}

function Connected({ status }: { status: Extract<DriveStatus, { connected: true }> }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const shared = status.storage.type === 'shared_drive'

  const disconnect = useMutation({
    mutationFn: () => api.delete<DriveStatus>('/settings/drive'),
    onSuccess: (s) => {
      queryClient.setQueryData(DRIVE_KEY, s)
      setConfirming(false)
      toast.success(t('settings.drive.disconnected'))
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {t('settings.drive.title')}
            <Badge className="bg-tone-green text-tone-green-fg">{t('settings.drive.connected')}</Badge>
          </CardTitle>
          <CardDescription>{t('settings.drive.connectedDescription')}</CardDescription>
          <CardAction>
            <Button variant="outline" onClick={() => setConfirming(true)}>
              <UnplugIcon data-icon="inline-start" />
              {t('settings.drive.disconnect')}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t('settings.drive.account')}</dt>
            <dd className="break-all">{status.email}</dd>
            <dt className="text-muted-foreground">{t('settings.drive.connectedBy')}</dt>
            <dd>
              {status.connectedBy?.name ?? '—'} · {formatDateTime(status.connectedAt)}
            </dd>
            <dt className="text-muted-foreground">{t('settings.drive.storage')}</dt>
            <dd className="flex items-center gap-1.5">
              {shared ? <UsersRoundIcon className="size-4" /> : <HardDriveIcon className="size-4" />}
              {shared ? t('settings.drive.sharedDrive') : t('settings.drive.myDrive')}
              {status.storage.type === 'shared_drive' && (
                <span className="font-mono text-xs text-muted-foreground">{status.storage.sharedDriveId}</span>
              )}
            </dd>
          </dl>
        </CardContent>
      </Card>

      <StorageCard shared={shared} />

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.drive.disconnectTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('settings.drive.disconnectDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={disconnect.isPending}
              onClick={(e) => {
                e.preventDefault()
                disconnect.mutate()
              }}
            >
              {disconnect.isPending && <Spinner data-icon="inline-start" />}
              {t('settings.drive.disconnect')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** Move new images to a Shared Drive (owned by the organization), or back to the account's My Drive. */
function StorageCard({ shared }: { shared: boolean }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [link, setLink] = useState('')

  const set = useMutation({
    mutationFn: (sharedDrive: string | null) => api.put<DriveStatus>('/settings/drive/storage', { sharedDrive }),
    meta: { skipErrorToast: true },
    onSuccess: (s) => {
      queryClient.setQueryData(DRIVE_KEY, s)
      setLink('')
      toast.success(t('settings.drive.storageSaved'))
    },
  })
  const error = set.error instanceof ApiError ? (set.error.details?.[0]?.message ?? errorMessage(set.error)) : set.error && errorMessage(set.error)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('settings.drive.storageTitle')}</CardTitle>
        <CardDescription>{t('settings.drive.storageDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (link.trim()) set.mutate(link.trim())
          }}
        >
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="shared-drive">{t('settings.drive.sharedDriveLink')}</FieldLabel>
            <div className="flex flex-wrap gap-2">
              <Input
                id="shared-drive"
                className="min-w-0 flex-1"
                placeholder="https://drive.google.com/drive/folders/…"
                value={link}
                aria-invalid={!!error}
                onChange={(e) => {
                  setLink(e.target.value)
                  set.reset()
                }}
              />
              <Button type="submit" disabled={!link.trim() || set.isPending}>
                {set.isPending && set.variables !== null ? <Spinner data-icon="inline-start" /> : <CloudIcon data-icon="inline-start" />}
                {t('settings.drive.useSharedDrive')}
              </Button>
            </div>
            {error ? <FieldError>{error}</FieldError> : <FieldDescription>{t('settings.drive.sharedDriveHint')}</FieldDescription>}
          </Field>
          {shared && (
            <Button type="button" variant="outline" className="self-start" disabled={set.isPending} onClick={() => set.mutate(null)}>
              {set.isPending && set.variables === null ? <Spinner data-icon="inline-start" /> : <HardDriveIcon data-icon="inline-start" />}
              {t('settings.drive.backToMyDrive')}
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  )
}
