import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleAlertIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { PasswordInput } from '@/components/auth/password-input'
import { AuthHeading } from '@/components/layout/auth-layout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { api, API_BASE, errorMessage } from '@/lib/api'
import { ME_KEY, useMe } from '@/lib/auth'
import { safeRedirect } from '@/lib/user'
import { emailField, fieldError } from '@/lib/validation'

const schema = z.object({
  email: emailField,
  password: z.string().min(1, 'validation.passwordRequired'),
})
type Values = z.infer<typeof schema>

export default function LoginPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const redirect = safeRedirect(params.get('redirect'))
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const me = useMe()

  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })
  const { errors } = form.formState

  const login = useMutation({
    mutationFn: (values: Values) => api.post<{ mfaRequired: boolean }>('/auth/login', values),
    meta: { skipErrorToast: true },
    onSuccess: ({ mfaRequired }) => {
      queryClient.removeQueries({ queryKey: ME_KEY })
      void navigate(mfaRequired ? `/login/verify?redirect=${encodeURIComponent(redirect)}` : redirect, { replace: true })
    },
    onError: () => form.resetField('password', { keepError: false }),
  })

  // Stays busy after success, until the next page is on screen.
  const busy = login.isPending || login.isSuccess

  if (me.data && !me.error) return <Navigate to={redirect} replace />

  const googleUrl = `${API_BASE}/auth/oidc/google?redirectTo=${encodeURIComponent(redirect)}`
  const error = login.error ? errorMessage(login.error) : params.get('error') === 'google' ? t('auth.googleFailed') : null

  return (
    <>
      <AuthHeading title={t('auth.signInTitle')} description={t('auth.signInDescription')} />

      <form noValidate onSubmit={form.handleSubmit((v) => login.mutate(v))}>
        <FieldGroup>
          {error && (
            <Alert variant="destructive" role="alert">
              <CircleAlertIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="email">{t('auth.email')}</FieldLabel>
            <Input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoFocus
              placeholder="name@company.com"
              aria-invalid={!!errors.email}
              {...form.register('email')}
            />
            <FieldError>{fieldError(t, errors.email)}</FieldError>
          </Field>

          <Field data-invalid={!!errors.password}>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="password">{t('auth.password')}</FieldLabel>
              <Link to="/forgot-password" className="text-sm text-primary hover:underline">
                {t('auth.forgotPassword')}
              </Link>
            </div>
            <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!errors.password} {...form.register('password')} />
            <FieldError>{fieldError(t, errors.password)}</FieldError>
          </Field>

          <Button type="submit" size="lg" disabled={busy}>
            {busy && <Spinner data-icon="inline-start" />}
            {busy ? t('auth.signingIn') : t('auth.signIn')}
          </Button>

          <FieldSeparator>{t('auth.or')}</FieldSeparator>

          <Button variant="outline" size="lg" asChild>
            <a href={googleUrl}>
              <GoogleIcon data-icon="inline-start" />
              {t('auth.signInWithGoogle')}
            </a>
          </Button>
        </FieldGroup>
      </form>
    </>
  )
}

function GoogleIcon(props: React.ComponentProps<'svg'>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...props}>
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.01-3.1z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.28 6.61l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z" />
    </svg>
  )
}
