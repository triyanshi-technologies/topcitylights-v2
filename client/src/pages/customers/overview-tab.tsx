import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Customer } from '@/lib/customers'
import { countryName, formatDateTime } from '@/lib/format'
import { TONES, type Tone } from '@/lib/tone'
import { cn } from '@/lib/utils'

type Row = [ParseKeys, React.ReactNode]

/** A website as typed ("acme.com") still needs a scheme to be a link. */
const href = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)

export function OverviewTab({ customer: c }: { customer: Customer }) {
  const { t } = useTranslation()
  const address = [c.address, c.city, c.state, c.postalCode, countryName(c.countryCode)].filter(Boolean).join(', ')

  const groups: { title: ParseKeys; tone: Tone; rows: Row[] }[] = [
    {
      title: 'customers.form.basicsTitle',
      tone: 'blue',
      rows: [
        ['customers.fields.type', c.type?.name],
        ['customers.fields.grade', c.grade?.name],
        ['customers.fields.source', c.source?.name],
        ['customers.fields.businessType', c.businessType?.name],
        ['customers.fields.owner', c.owner.name],
        ['customers.fields.createdBy', c.createdBy?.name],
        ['customers.fields.createdAt', formatDateTime(c.createdAt)],
        ['customers.fields.lastActivity', formatDateTime(c.lastActivityAt)],
      ],
    },
    {
      title: 'customers.form.contactTitle',
      tone: 'teal',
      rows: [
        ['customers.fields.email', c.email && <a href={`mailto:${c.email}`} className="text-primary hover:underline">{c.email}</a>],
        ['customers.fields.phone', c.phone && <a href={`tel:${c.phone}`} className="text-primary hover:underline">{c.phone}</a>],
        ['customers.fields.fax', c.fax],
        [
          'customers.fields.website',
          c.website && (
            <a href={href(c.website)} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">
              {c.website}
            </a>
          ),
        ],
      ],
    },
    { title: 'customers.form.addressTitle', tone: 'amber', rows: [['customers.fields.address', address]] },
    {
      title: 'customers.form.moreTitle',
      tone: 'violet',
      rows: [
        ['customers.fields.bankName', c.bankName],
        ['customers.fields.bankAccount', c.bankAccount],
      ],
    },
  ]

  return (
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
      {groups.map((g) => (
        <Card key={g.title} className="pt-0">
          <CardHeader className={cn('border-b py-2.5!', TONES[g.tone].soft)}>
            <CardTitle className={TONES[g.tone].icon}>{t(g.title)}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
              {g.rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{t(label)}</dt>
                  <dd className="min-w-0 break-words">{value || <span className="text-muted-foreground">-</span>}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      ))}
      <Card className="col-span-full">
        <CardHeader>
          <CardTitle>{t('customers.fields.notes')}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm whitespace-pre-wrap">
          {c.notes || <span className="text-muted-foreground">{t('customers.noNotes')}</span>}
        </CardContent>
      </Card>
    </div>
  )
}
