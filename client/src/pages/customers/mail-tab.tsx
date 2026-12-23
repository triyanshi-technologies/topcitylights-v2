import { MailIcon, PaperclipIcon, SquarePenIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ListEmpty } from '@/components/list-states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useCan, useCurrentUser } from '@/lib/auth'
import type { Customer } from '@/lib/customers'
import { formatRelative } from '@/lib/format'
import { accountsOf, inMailboxes, isOutgoing, mailboxesFor, ME, messagesWith, useMail } from '@/lib/mail'
import { SAMPLE_ACCOUNTS } from '@/lib/mail-sample'
import { cn } from '@/lib/utils'

/** Mail with any of the customer's contacts, matched by email address. */
export function MailTab({ customer }: { customer: Customer }) {
  const { t } = useTranslation()
  const can = useCan()
  const { email } = useCurrentUser()
  const { messages } = useMail()
  const others = can('mail.read_others')
  const emails = customer.contacts.flatMap((c) => (c.email ? [c.email] : []))
  const list = messagesWith(inMailboxes(messages, accountsOf(mailboxesFor(SAMPLE_ACCOUNTS, email), { owner: others ? undefined : ME })), emails)
  const to = customer.contacts.find((c) => c.isPrimary && c.email)?.email ?? emails[0]

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('customers.mail.title')}</CardTitle>
        <CardDescription>{t('customers.mail.description')}</CardDescription>
        {can('mail.send') && to && (
          <CardAction>
            <Button size="sm" asChild>
              <Link to={{ pathname: '/mail', search: new URLSearchParams({ to }).toString() }}>
                <SquarePenIcon data-icon="inline-start" />
                {t('mail.compose')}
              </Link>
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {!list.length ? (
          <ListEmpty icon={MailIcon} title={t(emails.length ? 'customers.mail.emptyTitle' : 'customers.mail.noAddressTitle')} />
        ) : (
          <ul className="flex flex-col divide-y">
            {list.map((m) => (
              <li key={m.id} className="flex items-start gap-3 py-3 text-sm">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link
                    to={{ pathname: `/mail/${m.id}`, search: others ? 'owner=all' : '' }}
                    className={cn('truncate text-primary hover:underline', m.unread && 'font-semibold')}
                  >
                    {m.subject || t('mail.noSubject')}
                  </Link>
                  <span className="truncate text-muted-foreground">{m.body.trim().replace(/\s+/g, ' ').slice(0, 160)}</span>
                </div>
                {m.attachments.length > 0 && <PaperclipIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-label={t('mail.withAttachments')} />}
                <Badge variant="secondary">{t(isOutgoing(m.folder) ? 'customers.mail.sent' : 'customers.mail.received')}</Badge>
                <time dateTime={m.date} className="whitespace-nowrap text-muted-foreground">
                  {formatRelative(m.date)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
