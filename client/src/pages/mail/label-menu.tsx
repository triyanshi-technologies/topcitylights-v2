import { useTranslation } from 'react-i18next'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { setLabel, useMail, type Message } from '@/lib/mail'

/** Ticks labels on one or more messages; stays open so several can be set at once. `children` opens it. */
export function LabelMenu({ messages, children }: { messages: Message[]; children: React.ReactNode }) {
  const { t } = useTranslation()
  const { labels } = useMail()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>{t('mail.labels')}</DropdownMenuLabel>
        <DropdownMenuGroup>
          {labels.map((l) => (
            <DropdownMenuCheckboxItem
              key={l.id}
              checked={messages.every((m) => m.labels.includes(l.id))}
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={(on) => setLabel(messages.map((m) => m.id), l.id, on)}
            >
              {l.name}
            </DropdownMenuCheckboxItem>
          ))}
          {!labels.length && <DropdownMenuItem disabled>{t('mail.noLabels')}</DropdownMenuItem>}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
