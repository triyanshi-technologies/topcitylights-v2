import { HistoryIcon, MonitorSmartphoneIcon, ShieldCheckIcon, UserIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DevicesTab } from './devices-tab'
import { LoginHistoryTab } from './login-history-tab'
import { ProfileTab } from './profile-tab'
import { SecurityTab } from './security-tab'

const TABS = ['profile', 'security', 'devices', 'logins'] as const
type Tab = (typeof TABS)[number]
const ICONS = { profile: UserIcon, security: ShieldCheckIcon, devices: MonitorSmartphoneIcon, logins: HistoryIcon }

/** The signed-in user's own account. The tab lives in the URL (?tab=), so it survives reloads and links. */
export default function ProfilePage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'profile'

  return (
    <div className="flex w-full max-w-5xl flex-col">
      <PageHeader title={t('account.title')} description={t('account.description')} />
      <Tabs value={tab} onValueChange={(v) => setParams(v === 'profile' ? {} : { tab: v }, { replace: true })}>
        <TabsList variant="menu" aria-label={t('account.title')}>
          {TABS.map((x) => {
            const Icon = ICONS[x]
            return (
              <TabsTrigger key={x} value={x}>
                <Icon />
                {t(`account.tabs.${x}`)}
              </TabsTrigger>
            )
          })}
        </TabsList>
        <TabsContent value="profile" className="pt-4">
          <ProfileTab />
        </TabsContent>
        <TabsContent value="security" className="pt-4">
          <SecurityTab />
        </TabsContent>
        <TabsContent value="devices" className="pt-4">
          <DevicesTab />
        </TabsContent>
        <TabsContent value="logins" className="pt-4">
          <LoginHistoryTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
