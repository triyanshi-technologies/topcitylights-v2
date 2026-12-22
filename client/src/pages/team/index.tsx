import { LockIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams } from 'react-router'
import { ListEmpty } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCan, type Permission } from '@/lib/auth'
import { RolesSection } from './roles-section'
import { UsersSection } from './users-section'

/** Each section and who may open it (the server checks the same; /roles is readable with user.manage too). */
const SECTIONS: { id: 'users' | 'roles'; any: Permission[] }[] = [
  { id: 'users', any: ['user.manage'] },
  { id: 'roles', any: ['role.manage', 'user.manage'] },
]

/** `/team/:section`: users and roles. */
export default function TeamPage() {
  const { t } = useTranslation()
  const can = useCan()
  const navigate = useNavigate()
  const { section } = useParams()
  const allowed = SECTIONS.filter((s) => s.any.some(can))
  const current = allowed.find((s) => s.id === section)

  if (!allowed.length) return <ListEmpty icon={LockIcon} title={t('team.noAccessTitle')} description={t('team.noAccessDescription')} />
  if (!current) return <Navigate to={`/team/${allowed[0].id}`} replace />

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      <PageHeader title={t('team.title')} description={t('team.description')} />
      <Tabs value={current.id} onValueChange={(v) => void navigate(`/team/${v}`)}>
        <TabsList variant="line" className="w-full justify-start">
          {allowed.map((s) => (
            <TabsTrigger key={s.id} value={s.id} className="flex-none">
              {t(`team.tabs.${s.id}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="users" className="pt-4">
          <UsersSection />
        </TabsContent>
        <TabsContent value="roles" className="pt-4">
          <RolesSection />
        </TabsContent>
      </Tabs>
    </div>
  )
}
