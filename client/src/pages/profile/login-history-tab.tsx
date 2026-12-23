import type { ParseKeys } from 'i18next'
import { CheckCircle2Icon, Clock3Icon, XCircleIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageNav } from '@/components/page-nav'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { DEVICE_ICONS, deviceName, locationLabel, LOGINS_KEY, type LoginEvent } from '@/lib/account'
import { formatDateTime } from '@/lib/format'
import { usePaged } from '@/lib/paged'
import { cn } from '@/lib/utils'

/** The signed-in user's sign-ins, or with `userId` another user's (admins with user.manage). */
export function LoginHistoryTab({ userId }: { userId?: string } = {}) {
  const { t } = useTranslation()
  const logins = usePaged<LoginEvent>(
    userId ? ['users', userId, 'logins'] : LOGINS_KEY,
    `${userId ? `/users/${userId}` : '/me'}/logins`,
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('account.loginsTitle')}</CardTitle>
        <CardDescription>{userId ? t('account.userLoginsDescription') : t('account.loginsDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        {logins.isPending ? (
          <RowsSkeleton />
        ) : logins.error && !logins.items.length ? (
          <LoadError error={logins.error} onRetry={() => void logins.refetch()} />
        ) : !logins.items.length ? (
          <ListEmpty />
        ) : (
          <>
            <ul className="flex flex-col">
              {logins.items.map((e, i) => (
                <li key={e.id}>
                  {i > 0 && <Separator />}
                  <LoginRow event={e} />
                </li>
              ))}
            </ul>
            <PageNav {...logins} />
          </>
        )}
      </CardContent>
    </Card>
  )
}

// Explicit keys: i18next reads the ':' in "oidc:google" as a namespace separator.
const METHODS: Record<LoginEvent['method'], ParseKeys> = {
  password: 'account.methods.password',
  'oidc:google': 'account.methods.google',
  invite: 'account.methods.invite',
  totp: 'account.methods.totp',
  'recovery-code': 'account.methods.recoveryCode',
}
const FAILURES: Record<NonNullable<LoginEvent['failureReason']>, ParseKeys> = {
  wrong_password: 'account.failures.wrongPassword',
  disabled: 'account.failures.disabled',
  mfa_failed: 'account.failures.mfaFailed',
  mfa_locked: 'account.failures.mfaLocked',
}

function LoginRow({ event: e }: { event: LoginEvent }) {
  const { t } = useTranslation()
  const Icon = DEVICE_ICONS[e.deviceType] ?? DEVICE_ICONS.unknown
  const status = !e.success
    ? { icon: XCircleIcon, label: t('account.loginFailed'), className: 'text-destructive' }
    : e.mfaPending
      ? { icon: Clock3Icon, label: t('account.loginMfaPending'), className: 'text-warning' }
      : { icon: CheckCircle2Icon, label: t('account.loginSucceeded'), className: 'text-success' }

  return (
    <div className="flex flex-wrap items-start gap-3 py-3">
      <status.icon className={cn('mt-0.5 size-5 shrink-0', status.className)} aria-hidden />
      <div className="flex min-w-48 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{status.label}</span>
          <Badge variant="secondary">{METHODS[e.method] ? t(METHODS[e.method]) : e.method}</Badge>
          {e.failureReason && (
            <span className="text-sm text-destructive">{FAILURES[e.failureReason] ? t(FAILURES[e.failureReason]) : e.failureReason}</span>
          )}
        </span>
        <span className="flex items-start gap-1.5 text-sm text-muted-foreground">
          <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            {deviceName(t, e)} · {locationLabel(t, e.location)}
            {e.ip && ` · ${e.ip}`}
          </span>
        </span>
      </div>
      <time dateTime={e.at} className="text-sm whitespace-nowrap text-muted-foreground max-sm:pl-8">
        {formatDateTime(e.at)}
      </time>
    </div>
  )
}
