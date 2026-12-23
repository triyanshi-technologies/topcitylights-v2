import { useQuery } from '@tanstack/react-query'
import {
  AlarmClockIcon,
  ArrowRightIcon,
  ChartColumnIcon,
  ContactRoundIcon,
  FileClockIcon,
  PhoneCallIcon,
  PlusIcon,
  UserPlusIcon,
  UserRoundCheckIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { StatTile } from '@/components/charts'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { ActivityCard, DonutBreakdownCard, QuietCard } from '@/components/report-parts'
import { TypeBadge } from '@/components/type-badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import type { AuditEntry } from '@/lib/audit'
import { useCan, useCurrentUser } from '@/lib/auth'
import type { CustomerRow } from '@/lib/customers'
import { formatRelative } from '@/lib/format'
import { presetRange, quietLink, useReport } from '@/lib/reports'
import { useAuditText } from '@/lib/use-audit-text'
import { displayName } from '@/lib/user'
import { cn } from '@/lib/utils'
import { CustomerDialog } from '@/pages/customers/customer-dialog'

/** Warm time-of-day greeting for the dashboard header. */
function greetingKey() {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return 'dashboard.greetingMorning' as const
  if (hour >= 12 && hour < 18) return 'dashboard.greetingAfternoon' as const
  if (hour >= 18 && hour < 22) return 'dashboard.greetingEvening' as const
  return 'dashboard.greetingDefault' as const
}

/** Actionable overview of the last 30 days, scoped to what the signed-in user may see. */
export default function DashboardPage() {
  const { t } = useTranslation()
  const user = useCurrentUser()
  const can = useCan()
  const customers = can('customer.read')
  const showAudit = can('audit.view')
  const [creating, setCreating] = useState(false)
  const report = useReport(presetRange('last30'), { enabled: customers })
  const r = report.data

  const bottomCols = customers && showAudit ? 'lg:grid-cols-2 xl:grid-cols-3' : customers ? 'lg:grid-cols-2' : ''

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="mb-0"
        title={t(greetingKey(), { name: displayName(user) })}
        description={t('dashboard.subtitle')}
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
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-[112px] rounded-xl" />
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-12">
              <Skeleton className="h-[350px] rounded-xl xl:col-span-8" />
              <Skeleton className="h-[350px] rounded-xl xl:col-span-4" />
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
              <StatTile
                label={t('reports.quiet')}
                value={r.totals.quiet}
                note={t('reports.quietNote', { days: r.period.quietDays })}
                icon={AlarmClockIcon}
                tone="amber"
                to={quietLink()}
              />
              <StatTile
                label={t('reports.followUps')}
                value={r.totals.followUps.current}
                change={r.totals.followUps}
                icon={PhoneCallIcon}
                tone="teal"
                to="/reports"
              />
              <StatTile
                label={t('reports.added')}
                value={r.totals.added.current}
                change={r.totals.added}
                icon={UserPlusIcon}
                tone="green"
                to="/customers"
              />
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

            <div className="grid gap-4 xl:grid-cols-12">
              <ActivityCard report={r} className="xl:col-span-8" />
              <DonutBreakdownCard report={r} by="type" compact className="xl:col-span-4" />
            </div>
          </>
        ))}

      {(customers || showAudit) && (
        <div className={cn('grid items-stretch gap-4', bottomCols)}>
          {r && <QuietCard report={r} limit={5} />}
          {customers && <RecentCustomers />}
          {showAudit && <RecentChanges />}
        </div>
      )}

      {creating && <CustomerDialog onClose={() => setCreating(false)} />}
    </div>
  )
}

function RecentCustomers() {
  const { t } = useTranslation()
  const recent = useQuery({
    queryKey: ['customers', 'list', 'dashboard'],
    queryFn: ({ signal }) => api.page<CustomerRow>('/customers?sort=lastActivity&limit=5', signal),
  })
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{t('dashboard.recentCustomersTitle')}</CardTitle>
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
          <RowsSkeleton rows={5} />
        ) : recent.error ? (
          <LoadError error={recent.error} onRetry={() => void recent.refetch()} />
        ) : !recent.data.items.length ? (
          <ListEmpty icon={ContactRoundIcon} title={t('customers.emptyTitle')} />
        ) : (
          <ul className="flex flex-col divide-y">
            {recent.data.items.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link to={`/customers/${c.id}`} className="truncate font-medium text-foreground hover:text-primary hover:underline">
                    {c.name}
                  </Link>
                  <span className="truncate text-xs text-muted-foreground">
                    {c.code} · {c.owner.name}
                  </span>
                </div>
                {c.type && <TypeBadge type={c.type} />}
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatRelative(c.lastActivityAt)}</span>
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
    queryFn: ({ signal }) => api.page<AuditEntry>('/audit-logs?limit=5', signal),
  })

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{t('dashboard.recentChangesTitle')}</CardTitle>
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
          <RowsSkeleton rows={5} />
        ) : log.error ? (
          <LoadError error={log.error} onRetry={() => void log.refetch()} />
        ) : !log.data.items.length ? (
          <ListEmpty icon={FileClockIcon} title={t('audit.emptyTitle')} />
        ) : (
          <ul className="flex flex-col divide-y">
            {log.data.items.map((e) => (
              <li key={e.id} className="flex items-start gap-2.5 py-2.5 text-sm">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary/60" aria-hidden />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="line-clamp-2 text-foreground">
                    <span className="font-medium">{text.actor(e)}</span>{' '}
                    <span className="text-muted-foreground">{text.summary(e)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">{formatRelative(e.createdAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
