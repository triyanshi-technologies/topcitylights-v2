import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckIcon, CircleAlertIcon, CopyIcon, DownloadIcon, ShieldCheckIcon, ShieldOffIcon } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { CodeInput } from '@/components/auth/code-input'
import { PasswordInput } from '@/components/auth/password-input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { SESSIONS_KEY } from '@/lib/account'
import { api, ApiError, errorMessage } from '@/lib/api'
import { ME_KEY, useCurrentUser } from '@/lib/auth'
import { fieldError } from '@/lib/validation'

export function SecurityTab() {
  return (
    <div className="flex flex-col gap-4">
      <ChangePasswordCard />
      <TwoFactorCard />
    </div>
  )
}

// newPasswordSchema plus the current password (a refined zod object can't be extended).
const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'validation.currentPasswordRequired'),
    password: z.string().min(8, 'validation.passwordMin').max(128, 'validation.passwordMax'),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ['confirm'], message: 'validation.passwordMismatch' })
type PasswordValues = z.infer<typeof passwordSchema>

function ChangePasswordCard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', password: '', confirm: '' },
  })
  const { errors } = form.formState

  const change = useMutation({
    mutationFn: (v: PasswordValues) =>
      api.post<{ signedOutOtherSessions: number }>('/me/password', { currentPassword: v.currentPassword, newPassword: v.password }),
    meta: { skipErrorToast: true },
    onSuccess: ({ signedOutOtherSessions }) => {
      form.reset()
      void queryClient.invalidateQueries({ queryKey: SESSIONS_KEY })
      toast.success(t('account.passwordChanged'), {
        description: signedOutOtherSessions ? t('account.otherDevicesSignedOut', { count: signedOutOtherSessions }) : undefined,
      })
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'INVALID_CURRENT_PASSWORD') {
        form.setError('currentPassword', { message: 'errors.INVALID_CURRENT_PASSWORD' })
        form.setFocus('currentPassword')
      }
    },
  })

  const notSet = change.error instanceof ApiError && change.error.code === 'PASSWORD_NOT_SET'
  const otherError = change.error && !(change.error instanceof ApiError && change.error.code === 'INVALID_CURRENT_PASSWORD')

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('account.passwordTitle')}</CardTitle>
        <CardDescription>{t('account.passwordDescription')}</CardDescription>
      </CardHeader>
      <form noValidate onSubmit={form.handleSubmit((v) => change.mutate(v))}>
        <CardContent>
          <FieldGroup className="max-w-sm">
            {otherError && (
              <Alert variant="destructive">
                <CircleAlertIcon />
                <AlertDescription>
                  {errorMessage(change.error)}
                  {notSet && (
                    <Link to="/forgot-password" className="font-medium text-primary hover:underline">
                      {t('account.setPasswordByEmail')}
                    </Link>
                  )}
                </AlertDescription>
              </Alert>
            )}
            <Field data-invalid={!!errors.currentPassword}>
              <FieldLabel htmlFor="currentPassword">{t('account.currentPassword')}</FieldLabel>
              <PasswordInput
                id="currentPassword"
                autoComplete="current-password"
                aria-invalid={!!errors.currentPassword}
                {...form.register('currentPassword')}
              />
              <FieldError>{fieldError(t, errors.currentPassword)}</FieldError>
            </Field>
            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="newPassword">{t('auth.newPassword')}</FieldLabel>
              <PasswordInput id="newPassword" autoComplete="new-password" aria-invalid={!!errors.password} {...form.register('password')} />
              {errors.password ? (
                <FieldError>{fieldError(t, errors.password)}</FieldError>
              ) : (
                <FieldDescription>{t('account.newPasswordHint')}</FieldDescription>
              )}
            </Field>
            <Field data-invalid={!!errors.confirm}>
              <FieldLabel htmlFor="confirmPassword">{t('auth.confirmPassword')}</FieldLabel>
              <PasswordInput id="confirmPassword" autoComplete="new-password" aria-invalid={!!errors.confirm} {...form.register('confirm')} />
              <FieldError>{fieldError(t, errors.confirm)}</FieldError>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-6 justify-end">
          <Button type="submit" disabled={change.isPending}>
            {change.isPending && <Spinner data-icon="inline-start" />}
            {t('account.changePassword')}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}

function TwoFactorCard() {
  const { t } = useTranslation()
  const { mfaEnabled } = useCurrentUser()
  const [dialog, setDialog] = useState<'enable' | 'disable' | null>(null)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {t('account.mfaTitle')}
          {mfaEnabled ? (
            <Badge className="bg-success/10 text-success">{t('account.mfaOn')}</Badge>
          ) : (
            <Badge variant="secondary">{t('account.mfaOff')}</Badge>
          )}
        </CardTitle>
        <CardDescription>{t('account.mfaDescription')}</CardDescription>
        <CardAction>
          {mfaEnabled ? (
            <Button variant="outline" onClick={() => setDialog('disable')}>
              <ShieldOffIcon data-icon="inline-start" />
              {t('account.mfaDisable')}
            </Button>
          ) : (
            <Button onClick={() => setDialog('enable')}>
              <ShieldCheckIcon data-icon="inline-start" />
              {t('account.mfaEnable')}
            </Button>
          )}
        </CardAction>
      </CardHeader>
      {dialog === 'enable' && <EnableMfaDialog onClose={() => setDialog(null)} />}
      {dialog === 'disable' && <DisableMfaDialog onClose={() => setDialog(null)} />}
    </Card>
  )
}

/** Step 1 scan the QR code, step 2 type a code, step 3 save the recovery codes (shown once). */
function EnableMfaDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')
  // A query, not a mutation: concurrent fetches are deduped (StrictMode mounts twice), and gcTime 0
  // drops the secret when the dialog closes, so the next opening starts a new enrollment.
  const enroll = useQuery({
    queryKey: ['me', 'mfa-enroll'],
    queryFn: () => api.post<{ secret: string; uri: string }>('/me/mfa/enroll'),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })

  const confirm = useMutation({
    mutationFn: (value: string) => api.post<{ recoveryCodes: string[] }>('/me/mfa/confirm', { code: value }),
    meta: { skipErrorToast: true },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ME_KEY }),
    onError: () => setCode(''),
  })

  const codes = confirm.data?.recoveryCodes

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-md"
        // Recovery codes are shown once: closing by accident would lose them.
        onInteractOutside={(e) => codes && e.preventDefault()}
      >
        {codes ? (
          <RecoveryCodes codes={codes} onDone={onClose} />
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (code.length === 6) confirm.mutate(code)
            }}
          >
            <DialogHeader>
              <DialogTitle>{t('account.mfaSetupTitle')}</DialogTitle>
              <DialogDescription>{t('account.mfaSetupDescription')}</DialogDescription>
            </DialogHeader>

            {enroll.error ? (
              <Alert variant="destructive">
                <CircleAlertIcon />
                <AlertDescription>{errorMessage(enroll.error)}</AlertDescription>
              </Alert>
            ) : !enroll.data ? (
              <div className="flex h-56 items-center justify-center">
                <Spinner className="size-6 text-primary" />
              </div>
            ) : (
              <>
                <div className="flex flex-col items-center gap-3">
                  <div className="rounded-lg border bg-white p-3">
                    <QRCodeSVG value={enroll.data.uri} size={176} marginSize={0} title={t('account.mfaQrLabel')} />
                  </div>
                  <details className="w-full text-center text-sm">
                    <summary className="cursor-pointer text-primary">{t('account.mfaCantScan')}</summary>
                    <p className="mt-2 text-muted-foreground">{t('account.mfaManualHint')}</p>
                    <code className="mt-1 block rounded-md bg-muted p-2 font-mono text-xs break-all select-all">{enroll.data.secret}</code>
                  </details>
                </div>

                <Field>
                  <FieldLabel htmlFor="mfa-code" className="justify-center">
                    {t('account.mfaEnterCode')}
                  </FieldLabel>
                  <CodeInput id="mfa-code" value={code} onChange={setCode} onComplete={(v) => confirm.mutate(v)} disabled={confirm.isPending} />
                  {confirm.error && <FieldError className="text-center">{errorMessage(confirm.error)}</FieldError>}
                </Field>
              </>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={!enroll.data || code.length < 6 || confirm.isPending}>
                {confirm.isPending && <Spinner data-icon="inline-start" />}
                {t('auth.verify')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const text = codes.join('\n')

  const copy = async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
  }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain' }))
    a.download = 'recovery-codes.txt'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{t('account.recoveryCodesTitle')}</DialogTitle>
        <DialogDescription>{t('account.recoveryCodesDescription')}</DialogDescription>
      </DialogHeader>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-3 font-mono text-sm">
        {codes.map((c) => (
          <li key={c} className="text-center select-all">
            {c}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={() => void copy()}>
          {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
          {copied ? t('common.copied') : t('common.copy')}
        </Button>
        <Button variant="outline" className="flex-1" onClick={download}>
          <DownloadIcon data-icon="inline-start" />
          {t('common.download')}
        </Button>
      </div>
      <DialogFooter>
        <Button onClick={onDone}>{t('account.recoveryCodesSaved')}</Button>
      </DialogFooter>
    </div>
  )
}

function DisableMfaDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')

  const disable = useMutation({
    mutationFn: (value: string) => api.delete('/me/mfa', { code: value }),
    meta: { skipErrorToast: true },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ME_KEY })
      toast.success(t('account.mfaDisabled'))
      onClose()
    },
    onError: () => setCode(''),
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (code.length === 6) disable.mutate(code)
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('account.mfaDisableTitle')}</DialogTitle>
            <DialogDescription>{t('account.mfaDisableDescription')}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="mfa-off-code" className="sr-only">
              {t('auth.verificationCode')}
            </FieldLabel>
            <CodeInput id="mfa-off-code" value={code} onChange={setCode} disabled={disable.isPending} />
            {disable.error && <FieldError className="text-center">{errorMessage(disable.error)}</FieldError>}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="destructive" disabled={code.length < 6 || disable.isPending}>
              {disable.isPending && <Spinner data-icon="inline-start" />}
              {t('account.mfaDisable')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
