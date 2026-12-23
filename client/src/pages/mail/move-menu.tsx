import { FolderInputIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { Folder, Message } from '@/lib/mail'
import type { MailActions } from '.'

/** Unsent mail stays where it is: a draft in the inbox would read as received. */
const movable = (m: Message) => m.folder !== 'drafts' && m.folder !== 'outbox'

/** "Move to" with the inbox and the custom folders. `children` is the button that opens it. */
export function MoveMenu({ messages, folders, onMove, children }: { messages: Message[]; folders: Folder[]; onMove: MailActions['move']; children: React.ReactNode }) {
  const { t } = useTranslation()
  const list = messages.filter(movable)
  if (!list.length) return null
  const targets = [{ id: 'inbox', name: t('mail.views.inbox') }, ...folders].filter((f) => list.some((m) => m.folder !== f.id))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('mail.moveTo')}</DropdownMenuLabel>
        <DropdownMenuGroup>
          {targets.map((f) => (
            <DropdownMenuItem key={f.id} onSelect={() => onMove(list, f.id, f.name)}>
              <FolderInputIcon />
              {f.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
