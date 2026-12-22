import { useTranslation } from 'react-i18next'
import { useCurrentUser } from '@/lib/auth'
import { displayName } from '@/lib/user'

export default function DashboardPage() {
  const { t } = useTranslation()
  const user = useCurrentUser()

  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-xl font-semibold">{t('dashboard.title')}</h1>
      <p className="text-muted-foreground">{t('dashboard.welcomeDescription', { name: displayName(user) })}</p>
    </div>
  )
}
