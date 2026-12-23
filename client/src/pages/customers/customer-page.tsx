import { ArrowLeftIcon, ArrowRightLeftIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { LoadError, RowsSkeleton } from '@/components/list-states'
import { TypeBadge } from '@/components/type-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, ApiError } from '@/lib/api'
import { useCan } from '@/lib/auth'
import { canPickOwner, customerKey, useCustomer, type BulkAction, type Customer } from '@/lib/customers'
import { CustomerActionDialog } from './bulk-bar'
import { ContactsTab } from './contacts-tab'
import { CustomerDialog } from './customer-dialog'
import { MailTab } from './mail-tab'
import { OverviewTab } from './overview-tab'
import { ProductsTab } from './products-tab'
import { TimelineTab } from './timeline-tab'

const TABS = ['overview', 'contacts', 'timeline', 'mail', 'products'] as const
type Tab = (typeof TABS)[number]

/** `/customers/:id`. A customer outside the user's scope is a 404 from the server. */
export default function CustomerPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const can = useCan()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'overview'
  const [action, setAction] = useState<BulkAction | null>(null)
  const [editing, setEditing] = useState(false)
  const customer = useCustomer(id)

  if (customer.isPending) return <RowsSkeleton rows={8} />
  // A 404 (deleted, or out of scope) goes to the route's not-found page.
  if (customer.error) {
    if (customer.error instanceof ApiError && customer.error.status === 404) throw customer.error
    return <LoadError error={customer.error} onRetry={() => void customer.refetch()} />
  }
  const c = customer.data
  const canEdit = can('customer.update')
  const canMail = can('mail.send') || can('mail.read_others')

  return (
    <div className="flex w-full flex-col">
      <Button variant="ghost" size="sm" className="mb-2 self-start" asChild>
        <Link to="/customers">
          <ArrowLeftIcon data-icon="inline-start" />
          {t('customers.title')}
        </Link>
      </Button>

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="text-xl font-semibold break-words">{c.name}</h1>
          <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <span className="font-mono">{c.code}</span>
            {c.type && <TypeBadge type={c.type} />}
            {c.grade && <Badge variant="outline">{c.grade.name}</Badge>}
            <span>· {t('customers.ownedBy', { name: c.owner.name })}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <PencilIcon data-icon="inline-start" />
              {t('common.edit')}
            </Button>
          )}
          {canPickOwner(can) && (
            <Button variant="outline" onClick={() => setAction('transfer')}>
              <ArrowRightLeftIcon data-icon="inline-start" />
              {t('customers.bulk.transfer')}
            </Button>
          )}
          {can('customer.delete') && (
            <Button variant="destructive" onClick={() => setAction('delete')}>
              <Trash2Icon data-icon="inline-start" />
              {t('customers.bulk.delete')}
            </Button>
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setParams(v === 'overview' ? {} : { tab: v }, { replace: true })}>
        <TabsList variant="menu" aria-label={c.name}>
          <TabsTrigger value="overview">
            {t('customers.tabs.overview')}
          </TabsTrigger>
          <TabsTrigger value="contacts">
            {t('customers.tabs.contacts')}
            {c.contacts.length > 0 && <span className="text-xs opacity-80">{c.contacts.length}</span>}
          </TabsTrigger>
          <TabsTrigger value="timeline">
            {t('customers.tabs.timeline')}
          </TabsTrigger>
          {canMail && (
            <TabsTrigger value="mail">
              {t('customers.tabs.mail')}
            </TabsTrigger>
          )}
          <TabsTrigger value="products">
            {t('customers.tabs.products')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="pt-4">
          <OverviewTab customer={c} />
        </TabsContent>
        <TabsContent value="contacts" className="pt-4">
          <ContactsTab customer={c} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="timeline" className="pt-4">
          <TimelineTab customer={c} canEdit={canEdit} />
        </TabsContent>
        {canMail && (
          <TabsContent value="mail" className="pt-4">
            <MailTab customer={c} />
          </TabsContent>
        )}
        <TabsContent value="products" className="pt-4">
          <ProductsTab customer={c} canEdit={canEdit} />
        </TabsContent>
      </Tabs>

      {editing && <CustomerDialog customer={c} onClose={() => setEditing(false)} />}
      {action && (
        <CustomerActionDialog
          action={action}
          ids={[c.id]}
          onClose={() => setAction(null)}
          onDone={() => {
            if (action === 'delete') return void navigate('/customers', { replace: true })
            // A transfer may move it out of the user's scope: fetched directly, so a 404 leads
            // back to the list instead of the not-found page.
            api.get<Customer>(`/customers/${c.id}`).then(
              (fresh) => queryClient.setQueryData(customerKey(c.id), fresh),
              () => navigate('/customers', { replace: true }),
            )
          }}
        />
      )}
    </div>
  )
}
