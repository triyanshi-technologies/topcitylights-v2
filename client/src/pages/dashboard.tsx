import { useTranslation } from 'react-i18next'
import { useBranding } from '@/hooks/use-branding'

export default function DashboardPage() {
  const { t } = useTranslation()
  const { data: branding } = useBranding()

  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold tracking-tight">{t('dashboard.title')}</h1>
      <p className="text-muted-foreground">{t('dashboard.welcome', { name: branding?.crmName ?? t('app.name') })}</p>
    </div>
  )
}
