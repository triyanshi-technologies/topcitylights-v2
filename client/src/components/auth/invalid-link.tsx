import { LinkIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { AuthHeading } from '@/components/layout/auth-layout'
import { Button } from '@/components/ui/button'

/** A reset or invite link that is missing its token, expired, or already used. */
export function InvalidLink({
  title,
  description,
  action,
}: {
  title?: string
  description?: string
  action?: { to: string; label: string }
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-start gap-6">
      <span className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <LinkIcon className="size-5" />
      </span>
      <AuthHeading title={title ?? t('auth.linkInvalidTitle')} description={description ?? t('auth.linkInvalidDescription')} />
      <div className="flex flex-wrap gap-2">
        {action && (
          <Button asChild>
            <Link to={action.to}>{action.label}</Link>
          </Button>
        )}
        <Button variant="outline" asChild>
          <Link to="/login">{t('auth.backToSignIn')}</Link>
        </Button>
      </div>
    </div>
  )
}
