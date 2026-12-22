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

/** The signed-in user's own account. The tab lives in the URL (?tab=), so it survives reloads and links. */
export default function ProfilePage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'profile'

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col">
      <PageHeader title={t('account.title')} description={t('account.description')} />
      <Tabs value={tab} onValueChange={(v) => setParams(v === 'profile' ? {} : { tab: v }, { replace: true })}>
        <TabsList variant="line" className="w-full">
          <TabsTrigger value="profile">{t('account.tabs.profile')}</TabsTrigger>
          <TabsTrigger value="security">{t('account.tabs.security')}</TabsTrigger>
          <TabsTrigger value="devices">{t('account.tabs.devices')}</TabsTrigger>
          <TabsTrigger value="logins">{t('account.tabs.logins')}</TabsTrigger>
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
