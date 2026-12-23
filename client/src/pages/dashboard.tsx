import { useQuery } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { ArrowRightIcon, CalendarPlusIcon, ContactRoundIcon, FileClockIcon, UserRoundCheckIcon, UsersIcon, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { TypeBadge } from '@/components/type-badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import type { AuditEntry } from '@/lib/audit'
import { useCan, useCurrentUser } from '@/lib/auth'
import type { CustomerRow } from '@/lib/customers'
import { formatRelative, qs } from '@/lib/format'
import { useUsers } from '@/lib/team'
import { TONES, type Tone } from '@/lib/tone'
import { useAuditText } from '@/lib/use-audit-text'
import { displayName } from '@/lib/user'
import { cn } from '@/lib/utils'

const startOfMonth = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString()
}

function useCount(filters: Record<string, string | undefined>, enabled: boolean) {
  return useQuery({
    queryKey: ['customers', 'count', 'dashboard', filters],
    queryFn: ({ signal }) => api.get<{ count: number }>(`/customers/count${qs(filters)}`, signal),
    enabled,
  })
}

/** Summary cards and recent activity, each shown only to users who may see that data. */
export default function DashboardPage() {
  const { t } = useTranslation()
  const user = useCurrentUser()
  const can = useCan()
  const customers = can('customer.read')
  const total = useCount({}, customers)
  const thisMonth = useCount({ createdFrom: startOfMonth() }, customers)
  const mine = useCount({ ownerId: user.id }, customers)
  const team = useUsers(can('user.manage'))

  const stats: { label: ParseKeys; value?: number; icon: LucideIcon; tone: Tone; to?: string; show: boolean }[] = [
    { label: 'dashboard.totalCustomers', value: total.data?.count, icon: ContactRoundIcon, tone: 'blue', to: '/customers', show: customers },
    { label: 'dashboard.newThisMonth', value: thisMonth.data?.count, icon: CalendarPlusIcon, tone: 'green', to: '/customers', show: customers },
    { label: 'dashboard.myCustomers', value: mine.data?.count, icon: UserRoundCheckIcon, tone: 'amber', to: `/customers?ownerId=${user.id}`, show: customers },
    {
      label: 'dashboard.activeUsers',
      value: team.data?.filter((u) => u.status === 'ACTIVE').length,
      icon: UsersIcon,
      tone: 'violet',
      to: '/team/users',
      show: can('user.manage'),
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader className="mb-0" title={t('dashboard.title')} description={t('dashboard.welcomeDescription', { name: displayName(user) })} />

      {stats.some((s) => s.show) && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats
            .filter((s) => s.show)
            .map((s) => (
              <Link
                key={s.label}
                to={s.to ?? '#'}
                className={cn(
                  'flex items-center gap-4 rounded-lg border p-4 transition-shadow outline-none hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring',
                  TONES[s.tone].soft,
                )}
              >
                <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg bg-card', TONES[s.tone].icon)}>
                  <s.icon className="size-5" />
                </span>
                <span className="flex flex-col">
                  <span className="text-sm text-muted-foreground">{t(s.label)}</span>
                  {s.value === undefined ? (
                    <Skeleton className="mt-1 h-7 w-12" />
                  ) : (
                    <span className="text-2xl font-semibold tabular-nums">{s.value.toLocaleString()}</span>
                  )}
                </span>
              </Link>
            ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {customers && <RecentCustomers />}
        {can('audit.view') && <RecentChanges />}
      </div>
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
    queryFn: ({ signal }) => api.page<AuditEntry>('/audit-logs?limit=8', signal),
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
