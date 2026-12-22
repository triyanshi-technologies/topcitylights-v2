import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { InvalidLink } from '@/components/auth/invalid-link'
import { SetPasswordForm } from '@/components/auth/set-password-form'
import { AuthHeading } from '@/components/layout/auth-layout'
import { api, ApiError, errorMessage } from '@/lib/api'
import { ME_KEY } from '@/lib/auth'

/** Opened from the invitation email: /accept-invite?token=… Sets the first password and signs in. */
export default function AcceptInvitePage() {
  const { t } = useTranslation()
  const token = useSearchParams()[0].get('token')
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const accept = useMutation({
    mutationFn: (password: string) => api.post('/auth/invite/accept', { token, password }),
    meta: { skipErrorToast: true },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ME_KEY })
      toast.success(t('auth.inviteDone'))
      void navigate('/', { replace: true })
    },
  })

  const code = accept.error instanceof ApiError ? accept.error.code : null
  if (!token || code === 'INVALID_TOKEN') return <InvalidLink description={t('auth.inviteInvalidDescription')} />
  if (code === 'INVITE_ALREADY_ACCEPTED') {
    return <InvalidLink title={t('auth.inviteUsedTitle')} description={t('auth.inviteUsedDescription')} />
  }

  return (
    <>
      <AuthHeading title={t('auth.inviteTitle')} description={t('auth.inviteDescription')} />
      <SetPasswordForm
        submitLabel={t('auth.inviteSubmit')}
        pending={accept.isPending}
        error={accept.error && errorMessage(accept.error)}
        onSubmit={(password) => accept.mutate(password)}
      />
    </>
  )
}
