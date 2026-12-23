import { useQuery } from '@tanstack/react-query'
import { AlarmClockIcon, ArrowRightIcon, ChartColumnIcon, ContactRoundIcon, FileClockIcon, PhoneCallIcon, PlusIcon, UserPlusIcon, UserRoundCheckIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { StatTile } from '@/components/charts'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { BreakdownCard, QuietCard, TrendCard } from '@/components/report-parts'
import { TypeBadge } from '@/components/type-badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import type { AuditEntry } from '@/lib/audit'
import { useCan, useCurrentUser } from '@/lib/auth'
import type { CustomerRow } from '@/lib/customers'
import { formatRelative } from '@/lib/format'
import { presetRange, quietLink, useReport } from '@/lib/reports'
import { useAuditText } from '@/lib/use-audit-text'
import { displayName } from '@/lib/user'
import { CustomerDialog } from '@/pages/customers/customer-dialog'

/** What needs attention and how the last 30 days went, each part shown only to users who may see that data. */
export default function DashboardPage() {
  const { t } = useTranslation()
  const user = useCurrentUser()
  const can = useCan()
  const customers = can('customer.read')
  const [creating, setCreating] = useState(false)
  const report = useReport(presetRange('last30'), { enabled: customers })
  const r = report.data

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={t('dashboard.title')}
        description={t('dashboard.welcomeDescription', { name: displayName(user) })}
        actions={
          <>
            {customers && (
              <Button variant="outline" asChild>
                <Link to="/reports">
                  <ChartColumnIcon data-icon="inline-start" />
                  {t('nav.reports')}
                </Link>
              </Button>
            )}
            {can('customer.create') && (
              <Button onClick={() => setCreating(true)}>
                <PlusIcon data-icon="inline-start" />
                {t('customers.new')}
              </Button>
            )}
          </>
        }
      />

      {customers &&
        (report.error ? (
          <LoadError error={report.error} onRetry={() => void report.refetch()} />
        ) : !r ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-24" />
              ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-72" />
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile label={t('reports.quiet')} value={r.totals.quiet} note={t('reports.quietNote', { days: r.period.quietDays })} icon={AlarmClockIcon} tone="amber" to={quietLink()} />
              <StatTile label={t('reports.followUps')} value={r.totals.followUps.current} change={r.totals.followUps} icon={PhoneCallIcon} tone="teal" to="/reports" />
              <StatTile label={t('reports.added')} value={r.totals.added.current} change={r.totals.added} icon={UserPlusIcon} tone="green" to="/customers" />
              {user.role.dataScope === 'ALL' ? (
                <StatTile
                  label={t('dashboard.myCustomers')}
                  value={r.team.find((m) => m.id === user.id)?.customers ?? 0}
                  note={t('dashboard.ofAll', { total: r.totals.customers.toLocaleString() })}
                  icon={UserRoundCheckIcon}
                  tone="blue"
                  to={`/customers?ownerId=${user.id}`}
                />
              ) : (
                <StatTile label={t('reports.customers')} value={r.totals.customers} icon={ContactRoundIcon} tone="blue" to="/customers" />
              )}
            </div>
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              <TrendCard report={r} measure="followUps" />
              <TrendCard report={r} measure="added" />
              <BreakdownCard report={r} by="type" className="lg:max-xl:col-span-2" />
            </div>
          </>
        ))}

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {r && <QuietCard report={r} limit={6} />}
        {customers && <RecentCustomers />}
        {can('audit.view') && <RecentChanges />}
      </div>

      {creating && <CustomerDialog onClose={() => setCreating(false)} />}
    </div>
  )
}

function RecentCustomers() {
  const { t } = useTranslation()
  const recent = useQuery({
    queryKey: ['customers', 'list', 'dashboard'],
    queryFn: ({ signal }) => api.page<CustomerRow>('/customers?sort=lastActivity&limit=6', signal),
  })
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('dashboard.recentCustomersTitle')}</CardTitle>
        <CardDescription>{t('dashboard.recentCustomersDescription')}</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/customers?sort=lastActivity">
              {t('dashboard.viewAll')}
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {recent.isPending ? (
          <RowsSkeleton rows={4} />
        ) : recent.error ? (
          <LoadError error={recent.error} onRetry={() => void recent.refetch()} />
        ) : !recent.data.items.length ? (
          <ListEmpty icon={ContactRoundIcon} title={t('customers.emptyTitle')} />
        ) : (
          <ul className="flex flex-col divide-y">
            {recent.data.items.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link to={`/customers/${c.id}`} className="truncate font-medium hover:text-primary hover:underline">
                    {c.name}
                  </Link>
                  <span className="truncate text-xs text-muted-foreground">
                    {c.code} · {c.owner.name}
                  </span>
                </div>
                {c.type && <TypeBadge type={c.type} />}
                <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(c.lastActivityAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function RecentChanges() {
  const { t } = useTranslation()
  const text = useAuditText()
  const log = useQuery({
    queryKey: ['audit', 'dashboard'],
    queryFn: ({ signal }) => api.page<AuditEntry>('/audit-logs?limit=6', signal),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('dashboard.recentChangesTitle')}</CardTitle>
        <CardDescription>{t('dashboard.recentChangesDescription')}</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/audit">
              {t('dashboard.viewAll')}
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {log.isPending ? (
          <RowsSkeleton rows={4} />
        ) : log.error ? (
          <LoadError error={log.error} onRetry={() => void log.refetch()} />
        ) : !log.data.items.length ? (
          <ListEmpty icon={FileClockIcon} title={t('audit.emptyTitle')} />
        ) : (
          <ul className="flex flex-col divide-y">
            {log.data.items.map((e) => (
              <li key={e.id} className="flex items-baseline gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{text.actor(e)}</span> {text.summary(e)}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(e.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
