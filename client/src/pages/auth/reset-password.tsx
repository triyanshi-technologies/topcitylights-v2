import { useMutation } from '@tanstack/react-query'
import { CircleCheckIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { InvalidLink } from '@/components/auth/invalid-link'
import { SetPasswordForm } from '@/components/auth/set-password-form'
import { AuthHeading } from '@/components/layout/auth-layout'
import { Button } from '@/components/ui/button'
import { api, ApiError, errorMessage } from '@/lib/api'

/** Opened from the reset email: /reset-password?token=… */
export default function ResetPasswordPage() {
  const { t } = useTranslation()
  const token = useSearchParams()[0].get('token')

  const reset = useMutation({
    mutationFn: (password: string) => api.post('/auth/password/reset', { token, password }),
    meta: { skipErrorToast: true },
  })

  if (!token || (reset.error instanceof ApiError && reset.error.code === 'INVALID_TOKEN')) {
    return <InvalidLink action={{ to: '/forgot-password', label: t('auth.requestNewLink') }} />
  }

  if (reset.isSuccess) {
    return (
      <div className="flex flex-col items-start gap-6">
        <span className="flex size-11 items-center justify-center rounded-full bg-primary-bg text-primary">
          <CircleCheckIcon className="size-5" />
        </span>
        <AuthHeading title={t('auth.resetDoneTitle')} description={t('auth.resetDoneDescription')} />
        <Button asChild>
          <Link to="/login" replace>
            {t('auth.signIn')}
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <>
      <AuthHeading title={t('auth.resetTitle')} description={t('auth.resetDescription')} />
      <SetPasswordForm
        submitLabel={t('auth.resetSubmit')}
        pending={reset.isPending}
        error={reset.error && errorMessage(reset.error)}
        onSubmit={(password) => reset.mutate(password)}
      />
    </>
  )
}
