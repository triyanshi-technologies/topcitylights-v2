import { useMutation, useQueryClient } from '@tanstack/react-query'
import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { ArrowLeftIcon, CircleAlertIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { FullPageSpinner } from '@/components/auth/require-auth'
import { AuthHeading } from '@/components/layout/auth-layout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { Spinner } from '@/components/ui/spinner'
import { api, errorMessage } from '@/lib/api'
import { isSignedOut, ME_KEY, useMe } from '@/lib/auth'
import { safeRedirect } from '@/lib/user'

type Body = { code: string } | { recoveryCode: string }

/** Second sign-in step for users with an authenticator app (password or Google sign-in). */
export default function VerifyPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const redirect = safeRedirect(params.get('redirect'))
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const me = useMe()

  const [mode, setMode] = useState<'code' | 'recovery'>('code')
  const [code, setCode] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')

  const verify = useMutation({
    mutationFn: (body: Body) => api.post('/auth/mfa/verify', body),
    meta: { skipErrorToast: true },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ME_KEY })
      void navigate(redirect, { replace: true })
    },
    onError: () => setCode(''),
  })

  if (me.isPending) return <FullPageSpinner />
  if (me.data && !me.error) return <Navigate to={redirect} replace />
  // No sign-in waiting for a code (opened directly, or it expired): start over.
  if (isSignedOut(me.error)) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} replace />
  }

  const switchMode = () => {
    setMode((m) => (m === 'code' ? 'recovery' : 'code'))
    verify.reset()
  }

  return (
    <>
      <AuthHeading
        title={t('auth.verifyTitle')}
        description={mode === 'code' ? t('auth.verifyDescription') : t('auth.recoveryDescription')}
      />

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (mode === 'code' && code.length === 6) verify.mutate({ code })
          if (mode === 'recovery' && recoveryCode.trim().length >= 6) verify.mutate({ recoveryCode: recoveryCode.trim() })
        }}
      >
        <FieldGroup>
          {verify.error && (
            <Alert variant="destructive" role="alert">
              <CircleAlertIcon />
              <AlertDescription>{errorMessage(verify.error)}</AlertDescription>
            </Alert>
          )}

          {mode === 'code' ? (
            <Field>
              <FieldLabel htmlFor="otp" className="sr-only">
                {t('auth.verificationCode')}
              </FieldLabel>
              <InputOTP
                id="otp"
                maxLength={6}
                pattern={REGEXP_ONLY_DIGITS}
                value={code}
                onChange={setCode}
                onComplete={(value: string) => verify.mutate({ code: value })}
                disabled={verify.isPending}
                autoFocus
                containerClassName="justify-center"
              >
                <InputOTPGroup className="*:data-[slot=input-otp-slot]:size-11 *:data-[slot=input-otp-slot]:text-lg">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <InputOTPSlot key={i} index={i} />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </Field>
          ) : (
            <Field>
              <FieldLabel htmlFor="recovery">{t('auth.recoveryCode')}</FieldLabel>
              <Input
                id="recovery"
                autoComplete="one-time-code"
                autoFocus
                spellCheck={false}
                className="font-mono"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
              />
              <FieldDescription>{t('auth.recoveryHint')}</FieldDescription>
            </Field>
          )}

          <Button
            type="submit"
            size="lg"
            disabled={verify.isPending || (mode === 'code' ? code.length < 6 : recoveryCode.trim().length < 6)}
          >
            {verify.isPending && <Spinner data-icon="inline-start" />}
            {t('auth.verify')}
          </Button>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Button type="button" variant="link" className="h-auto px-0" onClick={switchMode}>
              {mode === 'code' ? t('auth.useRecoveryCode') : t('auth.useAuthenticator')}
            </Button>
            <Link to="/login" className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary">
              <ArrowLeftIcon className="size-3.5" />
              {t('auth.backToSignIn')}
            </Link>
          </div>
        </FieldGroup>
      </form>
    </>
  )
}
