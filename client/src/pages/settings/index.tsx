import { BuildingIcon, HardDriveIcon, HashIcon, ListIcon, LockIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams } from 'react-router'
import { ListEmpty } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCan } from '@/lib/auth'
import { CodeSection } from './code-section'
import { CompanySection } from './company-section'
import { DriveSection } from './drive-section'
import { ListsSection } from './lists-section'

const SECTIONS = ['company', 'lists', 'customer-code', 'drive'] as const
const ICONS = { company: BuildingIcon, lists: ListIcon, 'customer-code': HashIcon, drive: HardDriveIcon }

/**
 * `/settings/:section`. Each section has its own path: Google sends the browser back to
 * /settings/drive after connecting Drive.
 */
export default function SettingsPage() {
  const { t } = useTranslation()
  const can = useCan()
  const navigate = useNavigate()
  const { section } = useParams()
  const current = SECTIONS.find((s) => s === section)

  if (!can('settings.manage'))
    return <ListEmpty icon={LockIcon} title={t('settings.noAccessTitle')} description={t('settings.noAccessDescription')} />
  if (!current) return <Navigate to="/settings/company" replace />

  return (
    <div className="flex w-full max-w-5xl flex-col">
      <PageHeader title={t('settings.title')} description={t('settings.description')} />
      <Tabs value={current} onValueChange={(v) => void navigate(`/settings/${v}`)}>
        <TabsList variant="menu" aria-label={t('settings.title')}>
          {SECTIONS.map((s) => {
            const Icon = ICONS[s]
            return (
              <TabsTrigger key={s} value={s}>
                <Icon />
                {t(`settings.tabs.${s}` as const)}
              </TabsTrigger>
            )
          })}
        </TabsList>
        <TabsContent value="company" className="pt-4">
          <CompanySection />
        </TabsContent>
        <TabsContent value="lists" className="pt-4">
          <ListsSection />
        </TabsContent>
        <TabsContent value="customer-code" className="pt-4">
          <CodeSection />
        </TabsContent>
        <TabsContent value="drive" className="pt-4">
          <DriveSection />
        </TabsContent>
      </Tabs>
    </div>
  )
}
