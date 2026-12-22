import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { ArrowLeftIcon, CircleAlertIcon, MailCheckIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { z } from 'zod'
import { AuthHeading } from '@/components/layout/auth-layout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { api, errorMessage } from '@/lib/api'
import { emailField, fieldError } from '@/lib/validation'

const schema = z.object({ email: emailField })
type Values = z.infer<typeof schema>

export default function ForgotPasswordPage() {
  const { t } = useTranslation()
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '' } })
  const { errors } = form.formState

  const request = useMutation({
    mutationFn: (values: Values) => api.post('/auth/password/forgot', values),
    meta: { skipErrorToast: true },
  })

  if (request.isSuccess) {
    return (
      <div className="flex flex-col items-start gap-6">
        <span className="flex size-11 items-center justify-center rounded-full bg-primary-bg text-primary">
          <MailCheckIcon className="size-5" />
        </span>
        <AuthHeading
          title={t('auth.checkEmailTitle')}
          description={
            <Trans
              i18nKey="auth.checkEmailDescription"
              values={{ email: request.variables.email }}
              components={{ b: <strong className="font-semibold text-foreground" /> }}
            />
          }
        />
        <Button variant="outline" asChild>
          <Link to="/login">
            <ArrowLeftIcon data-icon="inline-start" />
            {t('auth.backToSignIn')}
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <>
      <AuthHeading title={t('auth.forgotTitle')} description={t('auth.forgotDescription')} />
      <form noValidate onSubmit={form.handleSubmit((v) => request.mutate(v))}>
        <FieldGroup>
          {request.error && (
            <Alert variant="destructive" role="alert">
              <CircleAlertIcon />
              <AlertDescription>{errorMessage(request.error)}</AlertDescription>
            </Alert>
          )}
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="email">{t('auth.email')}</FieldLabel>
            <Input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus
              placeholder="name@company.com"
              aria-invalid={!!errors.email}
              {...form.register('email')}
            />
            <FieldError>{fieldError(t, errors.email)}</FieldError>
          </Field>
          <Button type="submit" size="lg" disabled={request.isPending}>
            {request.isPending && <Spinner data-icon="inline-start" />}
            {t('auth.sendResetLink')}
          </Button>
          <Link to="/login" className="inline-flex items-center gap-1 self-center text-sm text-muted-foreground hover:text-primary">
            <ArrowLeftIcon className="size-3.5" />
            {t('auth.backToSignIn')}
          </Link>
        </FieldGroup>
      </form>
    </>
  )
}
