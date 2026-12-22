import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlertIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import type { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { fieldError, newPasswordSchema } from '@/lib/validation'
import { PasswordInput } from './password-input'

type Values = z.infer<typeof newPasswordSchema>

/** New password + confirmation: used by reset-password and accept-invite. */
export function SetPasswordForm({
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  submitLabel: string
  pending: boolean
  error?: React.ReactNode
  onSubmit: (password: string) => void
}) {
  const { t } = useTranslation()
  const form = useForm<Values>({ resolver: zodResolver(newPasswordSchema), defaultValues: { password: '', confirm: '' } })
  const { errors } = form.formState

  return (
    <form noValidate onSubmit={form.handleSubmit((v) => onSubmit(v.password))}>
      <FieldGroup>
        {error && (
          <Alert variant="destructive" role="alert">
            <CircleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">{t('auth.newPassword')}</FieldLabel>
          <PasswordInput id="password" autoComplete="new-password" autoFocus aria-invalid={!!errors.password} {...form.register('password')} />
          {errors.password ? (
            <FieldError>{fieldError(t, errors.password)}</FieldError>
          ) : (
            <FieldDescription>{t('auth.passwordHint')}</FieldDescription>
          )}
        </Field>

        <Field data-invalid={!!errors.confirm}>
          <FieldLabel htmlFor="confirm">{t('auth.confirmPassword')}</FieldLabel>
          <PasswordInput id="confirm" autoComplete="new-password" aria-invalid={!!errors.confirm} {...form.register('confirm')} />
          <FieldError>{fieldError(t, errors.confirm)}</FieldError>
        </Field>

        <Button type="submit" size="lg" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {submitLabel}
        </Button>
      </FieldGroup>
    </form>
  )
}
