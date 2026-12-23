import { ArrowLeftIcon, DownloadIcon, ForwardIcon, FolderInputIcon, MailIcon, PaperclipIcon, ReplyAllIcon, ReplyIcon, StarIcon, TagIcon, Trash2Icon, Undo2Icon } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format'
import { formatAddress, formatSize, patchMessages, type Address, type Folder, type Label, type Message, type ReplyMode } from '@/lib/mail'
import { initials } from '@/lib/user'
import { cn } from '@/lib/utils'
import type { MailActions } from '.'
import { HtmlBody } from './html-body'
import { LabelMenu } from './label-menu'
import { MoveMenu } from './move-menu'

/** One message. Opening it marks it as read. `onReply` is missing without mail.send. */
export function MessageView({
  message: m,
  folders,
  labels,
  actions,
  onBack,
  onReply,
}: {
  message: Message
  folders: Folder[]
  labels: Label[]
  actions: MailActions
  onBack: () => void
  onReply?: (mode: ReplyMode) => void
}) {
  const { t } = useTranslation()
  useEffect(() => patchMessages([m.id], { unread: false }), [m.id])
  const starLabel = t(m.starred ? 'mail.unstar' : 'mail.star')
  const sentOrReceived = m.folder !== 'drafts' && m.folder !== 'outbox'

  return (
    <>
      <div className="flex flex-wrap items-center gap-1 border-b px-4 py-3">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeftIcon data-icon="inline-start" />
          {t('mail.back')}
        </Button>
        {onReply && sentOrReceived && (
          <>
            <Button variant="outline" onClick={() => onReply('reply')}>
              <ReplyIcon data-icon="inline-start" />
              {t('mail.reply')}
            </Button>
            <Button variant="outline" onClick={() => onReply('replyAll')}>
              <ReplyAllIcon data-icon="inline-start" />
              {t('mail.replyAll')}
            </Button>
            <Button variant="outline" onClick={() => onReply('forward')}>
              <ForwardIcon data-icon="inline-start" />
              {t('mail.forward')}
            </Button>
          </>
        )}
        {onReply && m.folder === 'outbox' && (
          <Button variant="outline" onClick={() => actions.move([m], 'drafts', t('mail.views.drafts'))}>
            <Undo2Icon data-icon="inline-start" />
            {t('mail.cancelSchedule')}
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('mail.markUnread')}
            title={t('mail.markUnread')}
            onClick={() => {
              patchMessages([m.id], { unread: true })
              onBack()
            }}
          >
            <MailIcon />
          </Button>
          <MoveMenu messages={[m]} folders={folders} onMove={actions.move}>
            <Button variant="ghost" size="icon" aria-label={t('mail.moveTo')} title={t('mail.moveTo')}>
              <FolderInputIcon />
            </Button>
          </MoveMenu>
          <LabelMenu messages={[m]}>
            <Button variant="ghost" size="icon" aria-label={t('mail.labels')} title={t('mail.labels')}>
              <TagIcon />
            </Button>
          </LabelMenu>
          <Button variant="ghost" size="icon" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => actions.remove([m])}>
            <Trash2Icon />
          </Button>
        </div>
      </div>

      <article className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-6">
        <div className="flex items-start gap-2">
          <h2 className="text-lg font-semibold break-words">{m.subject || t('mail.noSubject')}</h2>
          <Button variant="ghost" size="icon-sm" aria-label={starLabel} title={starLabel} aria-pressed={m.starred} onClick={() => patchMessages([m.id], { starred: !m.starred })}>
            <StarIcon className={cn(m.starred ? 'fill-warning text-warning' : 'text-muted-foreground')} />
          </Button>
          <span className="flex flex-wrap gap-1 pt-1">
            {labels
              .filter((l) => m.labels.includes(l.id))
              .map((l) => (
                <Badge key={l.id} variant="outline">
                  {l.name}
                </Badge>
              ))}
          </span>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <Avatar>
            <AvatarFallback className="bg-primary-bg text-primary">{initials(m.from)}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
            <span className="break-words">
              <span className="font-semibold">{m.from.name || m.from.email}</span> <span className="text-muted-foreground">{m.from.name && `<${m.from.email}>`}</span>
            </span>
            <People label={t('mail.to')} people={m.to} />
            <People label={t('mail.cc')} people={m.cc} />
            <People label={t('mail.bcc')} people={m.bcc} />
          </div>
          <time dateTime={m.date} className="text-sm text-muted-foreground">
            {m.folder === 'outbox' ? t('mail.scheduledFor', { date: formatDateTime(m.date) }) : formatDateTime(m.date)}
          </time>
        </div>
        {m.html ? <HtmlBody html={m.html} title={m.subject} /> : <div className="text-sm leading-relaxed break-words whitespace-pre-wrap">{m.body}</div>}
        {m.attachments.length > 0 && (
          <div className="flex flex-col gap-2 border-t pt-4">
            <h3 className="text-sm font-semibold">{t('mail.attachments', { count: m.attachments.length })}</h3>
            <ul className="flex flex-wrap gap-2">
              {m.attachments.map((a, i) => (
                <li key={i} className="max-w-full">
                  <a
                    href={a.url}
                    download={a.name}
                    className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm outline-none hover:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <PaperclipIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">{a.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatSize(a.size)}</span>
                    <DownloadIcon className="size-4 shrink-0 text-muted-foreground" aria-label={t('common.download')} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </article>
    </>
  )
}

function People({ label, people }: { label: string; people: Address[] }) {
  if (!people.length) return null
  return (
    <span className="break-words text-muted-foreground">
      {label}: {people.map(formatAddress).join(', ')}
    </span>
  )
}
