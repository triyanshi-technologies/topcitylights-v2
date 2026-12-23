import {
  ChevronRightIcon,
  ClockIcon,
  FileTextIcon,
  FolderIcon,
  InboxIcon,
  MailIcon,
  MailOpenIcon,
  MailsIcon,
  PlusIcon,
  SendIcon,
  StarIcon,
  TagIcon,
  Trash2Icon,
  UsersRoundIcon,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { addFolder, addLabel, inView, labelView, ME, partiesOf, type BuiltInView, type Folder, type Label, type MailQuery, type Message } from '@/lib/mail'
import { SAMPLE_ACCOUNTS, SAMPLE_OWNERS } from '@/lib/mail-sample'
import { useCurrentUser } from '@/lib/auth'
import { matchScore } from '@/lib/search'
import { cn } from '@/lib/utils'

const MAIN: { view: BuiltInView; icon: LucideIcon; count?: 'unread' | 'all' }[] = [
  { view: 'unread', icon: MailOpenIcon, count: 'unread' },
  { view: 'inbox', icon: InboxIcon, count: 'unread' },
  { view: 'starred', icon: StarIcon },
  { view: 'drafts', icon: FileTextIcon, count: 'all' },
  { view: 'outbox', icon: ClockIcon, count: 'all' },
  { view: 'sent', icon: SendIcon },
]
const MORE: typeof MAIN = [
  { view: 'all', icon: MailsIcon },
  { view: 'trash', icon: Trash2Icon },
]

export function FolderPanel({
  query,
  messages,
  folders,
  labels,
  ownEmails,
  canReadOthers,
  onChange,
}: {
  query: MailQuery
  messages: Message[]
  folders: Folder[]
  labels: Label[]
  ownEmails: ReadonlySet<string>
  canReadOthers: boolean
  onChange: (changes: Record<string, string | undefined>) => void
}) {
  const { t } = useTranslation()
  const { email } = useCurrentUser()
  // The signed-in user is "Me", not a second time by name.
  const others = SAMPLE_OWNERS.filter((o) => SAMPLE_ACCOUNTS.some((a) => a.ownerId === o.id && a.email !== email))

  /** A folder starts clean: search, filters and contact belong to the list you leave. */
  const openView = (view: string, contact?: string) =>
    onChange({ folder: view === 'inbox' ? undefined : view, contact, q: undefined, unread: undefined, files: undefined })

  const unreadIn = (view: string) => messages.filter((m) => m.unread && inView(m, view)).length
  const isActive = (view: string) => !query.contact && query.view === view

  const row = ({ view, icon, count }: (typeof MAIN)[number]) => (
    <PanelRow
      key={view}
      icon={icon}
      label={t(`mail.views.${view}`)}
      count={count && messages.filter((m) => inView(m, view) && (count === 'all' || m.unread)).length}
      active={isActive(view)}
      onClick={() => openView(view)}
    />
  )

  return (
    <div className="flex h-full flex-col gap-2 overflow-y-auto p-3">
      {canReadOthers && (
        <Select value={query.owner ?? 'all'} onValueChange={(v) => onChange({ owner: v === ME ? undefined : v, account: undefined, contact: undefined })}>
          <SelectTrigger className="w-full" aria-label={t('mail.salesperson')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={ME}>{t('mail.me')}</SelectItem>
              {others.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
              <SelectItem value="all">{t('mail.everyone')}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      )}

      <Tabs defaultValue={query.contact ? 'contacts' : 'folders'}>
        <TabsList className="w-full">
          <TabsTrigger value="folders" aria-label={t('mail.folders')} title={t('mail.folders')}>
            <MailIcon />
          </TabsTrigger>
          <TabsTrigger value="contacts" aria-label={t('mail.contacts')} title={t('mail.contacts')}>
            <UsersRoundIcon />
          </TabsTrigger>
        </TabsList>
        <TabsContent value="folders" className="flex flex-col gap-2">
          <nav aria-label={t('mail.folders')} className="flex flex-col">
            {MAIN.map(row)}
          </nav>
          <Section label={t('mail.more')}>{MORE.map(row)}</Section>
          <OwnList
            title={t('mail.customFolders')}
            hint={t('mail.folderSearch')}
            icon={FolderIcon}
            items={folders}
            unread={(id) => unreadIn(id)}
            active={(id) => isActive(id)}
            onOpen={(id) => openView(id)}
            onAdd={addFolder}
          />
          <OwnList
            title={t('mail.labels')}
            hint={t('mail.labelSearch')}
            icon={TagIcon}
            items={labels}
            unread={(id) => unreadIn(labelView(id))}
            active={(id) => isActive(labelView(id))}
            onOpen={(id) => openView(labelView(id))}
            onAdd={addLabel}
          />
        </TabsContent>
        <TabsContent value="contacts">
          <Contacts messages={messages} ownEmails={ownEmails} active={query.contact} onOpen={(email) => openView('all', email)} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function PanelRow({ icon: Icon, label, count, active, onClick }: { icon?: LucideIcon; label: string; count?: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm outline-none hover:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring',
        active && 'bg-primary-bg font-semibold text-primary hover:bg-primary-bg',
      )}
    >
      {Icon && <Icon className={cn('size-4 shrink-0', !active && 'text-muted-foreground')} aria-hidden />}
      <span className="truncate">{label}</span>
      {!!count && <span className="ml-auto text-xs font-semibold text-primary">{count}</span>}
    </button>
  )
}

/** Native disclosure: closed or open without any state of ours. */
function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details open className="group/section border-t pt-2">
      <summary className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-lg px-1 text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className="size-3.5 transition-transform group-open/section:rotate-90" aria-hidden />
        {label}
      </summary>
      {children}
    </details>
  )
}

/** The user's own folders or labels, with one field that finds them and adds what is missing. */
function OwnList({
  title,
  hint,
  icon,
  items,
  unread,
  active,
  onOpen,
  onAdd,
}: {
  title: string
  hint: string
  icon: LucideIcon
  items: Folder[]
  unread: (id: string) => number
  active: (id: string) => boolean
  onOpen: (id: string) => void
  onAdd: (name: string) => Folder
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const name = search.trim()
  const exists = items.some((f) => f.name.toLowerCase() === name.toLowerCase())

  return (
    <Section label={title}>
      <Input value={search} maxLength={50} onChange={(e) => setSearch(e.target.value)} placeholder={hint} aria-label={hint} className="mb-1" />
      {items
        .filter((f) => matchScore(search, f.name) > 0)
        .map((f) => (
          <PanelRow key={f.id} icon={icon} label={f.name} count={unread(f.id)} active={active(f.id)} onClick={() => onOpen(f.id)} />
        ))}
      {name && !exists && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-primary"
          onClick={() => {
            setSearch('')
            onOpen(onAdd(name).id)
          }}
        >
          <PlusIcon data-icon="inline-start" />
          <span className="truncate">{t('mail.create', { name })}</span>
        </Button>
      )}
    </Section>
  )
}

/** Everyone the mailbox has written to or heard from. */
function Contacts({ messages, ownEmails, active, onOpen }: { messages: Message[]; ownEmails: ReadonlySet<string>; active?: string; onOpen: (email: string) => void }) {
  const { t } = useTranslation()
  const names = new Map<string, string>()
  for (const m of messages) {
    if (m.folder === 'trash') continue
    for (const a of partiesOf(m, ownEmails)) names.set(a.email, a.name || names.get(a.email) || a.email)
  }
  const contacts = [...names].sort((a, b) => a[1].localeCompare(b[1]))
  if (!contacts.length) return <p className="px-2 py-4 text-sm text-muted-foreground">{t('mail.noContacts')}</p>
  return (
    <nav aria-label={t('mail.contacts')} className="flex flex-col">
      {contacts.map(([email, name]) => (
        <PanelRow key={email} label={name} active={active === email} onClick={() => onOpen(email)} />
      ))}
    </nav>
  )
}
