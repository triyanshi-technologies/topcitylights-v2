import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FilterIcon,
  FolderInputIcon,
  MailIcon,
  MailOpenIcon,
  MailSearchIcon,
  PanelLeftIcon,
  PaperclipIcon,
  SearchIcon,
  SettingsIcon,
  SquarePenIcon,
  StarIcon,
  TagIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ListEmpty } from '@/components/list-states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDateTime, formatShortDateTime } from '@/lib/format'
import {
  dayGroup,
  isBuiltIn,
  isOutgoing,
  labelView,
  PAGE_SIZES,
  pageNumbers,
  partiesOf,
  patchMessages,
  selectMessages,
  SORTS,
  type Account,
  type DayGroup,
  type Folder,
  type Label,
  type MailQuery,
  type MailSort,
  type Message,
} from '@/lib/mail'
import { cn } from '@/lib/utils'
import type { MailActions } from '.'
import { LabelMenu } from './label-menu'
import { MoveMenu } from './move-menu'

const ALL_ACCOUNTS = 'all'
/** Shared by the header and the rows, so the columns line up. */
const COLUMN: Record<MailSort, string> = { party: 'md:w-52 md:shrink-0', subject: 'min-w-0 md:flex-1', date: 'w-24 shrink-0' }

export function MessageList({
  query,
  params,
  messages,
  folders,
  labels,
  accounts,
  ownEmails,
  actions,
  onChange,
  onOpenFolders,
  onCompose,
  onSettings,
}: {
  query: MailQuery
  params: URLSearchParams
  messages: Message[]
  folders: Folder[]
  labels: Label[]
  accounts: Account[]
  ownEmails: ReadonlySet<string>
  actions: MailActions
  onChange: (changes: Record<string, string | undefined>, replace?: boolean) => void
  onOpenFolders: () => void
  /** Both are missing without mail.send. */
  onCompose?: () => void
  onSettings?: () => void
}) {
  const { t } = useTranslation()
  const [closed, setClosed] = useState<ReadonlySet<DayGroup>>(new Set())

  const list = selectMessages(messages, query, ownEmails)
  const size = PAGE_SIZES.find((s) => String(s) === params.get('size')) ?? 20
  const pages = Math.max(1, Math.ceil(list.length / size))
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(params.get('page'))) || 1))
  const rows = list.slice((page - 1) * size, page * size)

  // Selection belongs to one page of one list, and drops messages that left it.
  const key = params.toString()
  const [selection, setSelection] = useState({ key, ids: new Set<string>() })
  const selected = selection.key === key ? rows.filter((m) => selection.ids.has(m.id)) : []
  const select = (ids: string[], on: boolean) => {
    const next = new Set(selected.map((m) => m.id))
    for (const id of ids) {
      if (on) next.add(id)
      else next.delete(id)
    }
    setSelection({ key, ids: next })
  }
  const allSelected = rows.length > 0 && selected.length === rows.length

  const view = query.contact ?? (isBuiltIn(query.view) ? t(`mail.views.${query.view}`) : ([...folders, ...labels.map((l) => ({ ...l, id: labelView(l.id) }))].find((f) => f.id === query.view)?.name ?? t('mail.title')))
  const filters = Number(query.unread) + Number(query.files)
  const sortBy = (sort: MailSort) => {
    const desc = query.sort === sort ? !query.desc : sort === 'date'
    onChange({ sort: sort === 'date' ? undefined : sort, dir: desc === (sort === 'date') ? undefined : desc ? 'desc' : 'asc' })
  }

  // Days only make sense in date order.
  const groups: { group?: DayGroup; rows: Message[] }[] = []
  for (const m of rows) {
    const group = query.sort === 'date' ? dayGroup(m.date) : undefined
    const last = groups.at(-1)
    if (last && last.group === group) last.rows.push(m)
    else groups.push({ group, rows: [m] })
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <Button variant="outline" size="icon" className="lg:hidden" aria-label={t('mail.folders')} title={t('mail.folders')} onClick={onOpenFolders}>
          <PanelLeftIcon />
        </Button>
        <h2 className="mr-1 max-w-48 truncate font-semibold">{view}</h2>
        <Select value={query.account ?? ALL_ACCOUNTS} onValueChange={(v) => onChange({ account: v === ALL_ACCOUNTS ? undefined : v })}>
          <SelectTrigger className="w-auto max-w-56" aria-label={t('mail.account')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={ALL_ACCOUNTS}>{t('mail.allAccounts')}</SelectItem>
              {accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.email}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <InputGroup className="w-full sm:w-64">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          {/* Uncontrolled: the URL holds the text. A new folder clears it, so the field starts over too. */}
          <InputGroupInput
            key={`${query.view} ${query.contact ?? ''}`}
            type="search"
            defaultValue={query.q}
            onChange={(e) => onChange({ q: e.target.value }, true)}
            placeholder={t('mail.searchPlaceholder')}
            aria-label={t('mail.searchPlaceholder')}
          />
        </InputGroup>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <FilterIcon data-icon="inline-start" />
              {t('customers.filters')}
              {filters > 0 && <Badge className="ml-0.5 h-4 min-w-4 px-1">{filters}</Badge>}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-48">
            <DropdownMenuGroup>
              <DropdownMenuCheckboxItem checked={query.unread} onCheckedChange={(on) => onChange({ unread: on ? '1' : undefined })}>
                {t('mail.onlyUnread')}
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={query.files} onCheckedChange={(on) => onChange({ files: on ? '1' : undefined })}>
                {t('mail.withAttachments')}
              </DropdownMenuCheckboxItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex items-center gap-1">
          {query.view === 'trash' ? (
            <Button variant="ghost" disabled={!list.length} onClick={() => actions.remove(list)}>
              <Trash2Icon data-icon="inline-start" />
              {t('mail.emptyTrash')}
            </Button>
          ) : (
            <Button variant="ghost" disabled={!list.some((m) => m.unread)} onClick={() => patchMessages(list.map((m) => m.id), { unread: false })}>
              <MailOpenIcon data-icon="inline-start" />
              {t('mail.markAllRead')}
            </Button>
          )}
          {onSettings && (
            <Button variant="ghost" size="icon" aria-label={t('mail.settingsTitle')} title={t('mail.settingsTitle')} onClick={onSettings}>
              <SettingsIcon />
            </Button>
          )}
          {onCompose && (
            <Button className="ml-1" onClick={onCompose}>
              <SquarePenIcon data-icon="inline-start" />
              {t('mail.compose')}
            </Button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 flex min-h-10 items-center gap-3 border-b bg-field px-4 text-sm">
          <Checkbox
            checked={allSelected || (selected.length > 0 && 'indeterminate')}
            disabled={!rows.length}
            onCheckedChange={(on) => select(rows.map((m) => m.id), on === true)}
            aria-label={t('mail.selectAll')}
          />
          {selected.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1 py-1">
              <span className="mr-2 text-primary">{t('mail.selected', { count: selected.length })}</span>
              <Button variant="ghost" size="sm" onClick={() => patchMessages(selected.map((m) => m.id), { unread: false })}>
                <MailOpenIcon data-icon="inline-start" />
                {t('mail.markRead')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => patchMessages(selected.map((m) => m.id), { unread: true })}>
                <MailIcon data-icon="inline-start" />
                {t('mail.markUnread')}
              </Button>
              <MoveMenu messages={selected} folders={folders} onMove={actions.move}>
                <Button variant="ghost" size="sm">
                  <FolderInputIcon data-icon="inline-start" />
                  {t('mail.moveTo')}
                </Button>
              </MoveMenu>
              <LabelMenu messages={selected}>
                <Button variant="ghost" size="sm">
                  <TagIcon data-icon="inline-start" />
                  {t('mail.labels')}
                </Button>
              </LabelMenu>
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => actions.remove(selected)}>
                <Trash2Icon data-icon="inline-start" />
                {t('common.delete')}
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={t('mail.clearSelection')} title={t('mail.clearSelection')} onClick={() => select(rows.map((m) => m.id), false)}>
                <XIcon />
              </Button>
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-3 md:pl-5">
              {SORTS.map((s) => (
                <div key={s} className={cn(COLUMN[s], s === 'subject' && 'md:pl-7')}>
                  <button
                    type="button"
                    onClick={() => sortBy(s)}
                    className="flex items-center gap-1 rounded-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={t('mail.sortBy', { column: t(s === 'party' && isOutgoing(query.view) ? 'mail.to' : `mail.columns.${s}`) })}
                  >
                    {t(s === 'party' && isOutgoing(query.view) ? 'mail.to' : `mail.columns.${s}`)}
                    {query.sort === s && (query.desc ? <ArrowDownIcon className="size-3.5" /> : <ArrowUpIcon className="size-3.5" />)}
                  </button>
                </div>
              ))}
              <div className="hidden w-24 shrink-0 md:block" />
            </div>
          )}
        </div>

        {!rows.length && (
          <ListEmpty
            icon={query.q || filters ? MailSearchIcon : undefined}
            title={query.q || filters ? t('mail.noMatchesTitle') : t('mail.emptyTitle')}
            description={query.q || filters ? t('mail.noMatchesDescription') : undefined}
          />
        )}
        {groups.map(({ group, rows }) => (
          <div key={group ?? 'all'}>
            {group && (
              <button
                type="button"
                aria-expanded={!closed.has(group)}
                onClick={() => {
                  const next = new Set(closed)
                  if (!next.delete(group)) next.add(group)
                  setClosed(next)
                }}
                className="flex h-9 w-full items-center gap-1.5 border-b bg-muted/30 px-4 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <ChevronRightIcon className={cn('size-3.5 transition-transform', !closed.has(group) && 'rotate-90')} aria-hidden />
                {t(`mail.groups.${group}`)} ({list.filter((m) => dayGroup(m.date) === group).length})
              </button>
            )}
            {!(group && closed.has(group)) && (
              <ul>
                {rows.map((m) => (
                  <Row
                    key={m.id}
                    message={m}
                    folders={folders}
                    labels={labels}
                    ownEmails={ownEmails}
                    search={key}
                    selected={selected.includes(m)}
                    onSelect={(on) => select([m.id], on)}
                    actions={actions}
                  />
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      <Pager total={list.length} page={page} pages={pages} size={size} onChange={onChange} />
    </>
  )
}

function Row({
  message: m,
  folders,
  labels,
  ownEmails,
  search,
  selected,
  onSelect,
  actions,
}: {
  message: Message
  folders: Folder[]
  labels: Label[]
  ownEmails: ReadonlySet<string>
  search: string
  selected: boolean
  onSelect: (on: boolean) => void
  actions: MailActions
}) {
  const { t } = useTranslation()
  const parties = partiesOf(m, ownEmails)
  const folder = isBuiltIn(m.folder) ? t(`mail.views.${m.folder}`) : (folders.find((f) => f.id === m.folder)?.name ?? '')
  const unreadLabel = t(m.unread ? 'mail.markRead' : 'mail.markUnread')
  const starLabel = t(m.starred ? 'mail.unstar' : 'mail.star')

  return (
    // The subject link is the real control; the rest of the row is a bigger mouse target for it.
    <li
      onClick={(e) => {
        if (!(e.target as Element).closest('a,button,[role=menuitem]')) actions.open(m)
      }}
      className={cn('group flex min-h-10 cursor-pointer items-center gap-3 border-b px-4 py-1.5 text-sm hover:bg-row-hover', selected && 'bg-primary-bg hover:bg-primary-bg')}
    >
      <Checkbox checked={selected} onCheckedChange={(on) => onSelect(on === true)} aria-label={t('mail.selectOne', { subject: m.subject || t('mail.noSubject') })} />
      <span className="flex w-2 shrink-0">
        {m.unread && (
          <span className="size-2 rounded-full bg-warning">
            <span className="sr-only">{t('mail.unread')}</span>
          </span>
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-3">
        <span className={cn('truncate', COLUMN.party, m.unread && 'font-semibold')} title={parties.map((a) => a.email).join(', ')}>
          {parties.map((a) => a.name || a.email).join(', ') || t('mail.noRecipient')}
        </span>
        <div className={cn('flex items-center gap-2', COLUMN.subject)}>
          <button
            type="button"
            aria-label={starLabel}
            title={starLabel}
            aria-pressed={m.starred}
            onClick={() => patchMessages([m.id], { starred: !m.starred })}
            className="shrink-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <StarIcon className={cn('size-4', m.starred ? 'fill-warning text-warning' : 'text-muted-foreground/60')} />
          </button>
          <span className="truncate">
            <span className="text-muted-foreground">[{folder}] </span>
            <Link
              to={{ pathname: `/mail/${m.id}`, search }}
              onClick={(e) => {
                // Drafts open in the editor; new-tab clicks stay with the browser.
                if (e.ctrlKey || e.metaKey || e.shiftKey) return
                e.preventDefault()
                actions.open(m)
              }}
              className={cn('text-primary outline-none hover:underline focus-visible:underline', m.unread && 'font-semibold')}
            >
              {m.subject || t('mail.noSubject')}
            </Link>
            <span className="text-muted-foreground"> - {m.body.trim().replace(/\s+/g, ' ').slice(0, 160)}</span>
          </span>
          {labels
            .filter((l) => m.labels.includes(l.id))
            .map((l) => (
              <Badge key={l.id} variant="outline" className="hidden shrink-0 sm:inline-flex">
                {l.name}
              </Badge>
            ))}
          {m.attachments.length > 0 && <PaperclipIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label={t('mail.withAttachments')} />}
        </div>
      </div>
      <time dateTime={m.date} title={formatDateTime(m.date)} className={cn('self-start text-xs whitespace-nowrap text-muted-foreground md:self-center', COLUMN.date)}>
        {formatShortDateTime(m.date)}
      </time>
      <div className="hidden w-24 shrink-0 justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100 has-aria-expanded:opacity-100 md:flex pointer-coarse:opacity-100">
        <Button variant="ghost" size="icon-sm" aria-label={unreadLabel} title={unreadLabel} onClick={() => patchMessages([m.id], { unread: !m.unread })}>
          {m.unread ? <MailOpenIcon /> : <MailIcon />}
        </Button>
        <MoveMenu messages={[m]} folders={folders} onMove={actions.move}>
          <Button variant="ghost" size="icon-sm" aria-label={t('mail.moveTo')} title={t('mail.moveTo')}>
            <FolderInputIcon />
          </Button>
        </MoveMenu>
        <Button variant="ghost" size="icon-sm" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => actions.remove([m])}>
          <Trash2Icon />
        </Button>
      </div>
    </li>
  )
}

function Pager({ total, page, pages, size, onChange }: { total: number; page: number; pages: number; size: number; onChange: (changes: Record<string, string | undefined>) => void }) {
  const { t } = useTranslation()
  const go = (n: number) => onChange({ page: n > 1 ? String(Math.min(n, pages)) : undefined })
  return (
    <div className="flex flex-wrap items-center gap-2 border-t px-4 py-2 text-sm">
      <p className="mr-auto text-muted-foreground" aria-live="polite">
        {t('mail.total', { count: total })}
      </p>
      <nav aria-label={t('mail.pages')} className="flex items-center gap-1">
        <Button variant="outline" size="icon-sm" disabled={page === 1} aria-label={t('mail.previousPage')} onClick={() => go(page - 1)}>
          <ChevronLeftIcon />
        </Button>
        {pageNumbers(page, pages).map((n, i) =>
          n === 'gap' ? (
            <span key={`gap-${i}`} className="px-1 text-muted-foreground">
              …
            </span>
          ) : (
            <Button key={n} variant={n === page ? 'default' : 'outline'} size="icon-sm" aria-current={n === page ? 'page' : undefined} onClick={() => go(n)}>
              {n}
            </Button>
          ),
        )}
        <Button variant="outline" size="icon-sm" disabled={page === pages} aria-label={t('mail.nextPage')} onClick={() => go(page + 1)}>
          <ChevronRightIcon />
        </Button>
      </nav>
      <Select value={String(size)} onValueChange={(v) => onChange({ size: v === '20' ? undefined : v })}>
        <SelectTrigger size="sm" className="w-auto" aria-label={t('mail.pageSize')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {PAGE_SIZES.map((s) => (
              <SelectItem key={s} value={String(s)}>
                {t('mail.perPage', { count: s })}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <form
        className="hidden items-center gap-2 sm:flex"
        onSubmit={(e) => {
          e.preventDefault()
          const n = Number(new FormData(e.currentTarget).get('page'))
          if (n >= 1) go(Math.trunc(n))
          e.currentTarget.reset()
        }}
      >
        <label htmlFor="mail-go-to" className="text-muted-foreground">
          {t('mail.goTo')}
        </label>
        <Input id="mail-go-to" name="page" type="number" min={1} max={pages} className="h-7 w-14" />
      </form>
    </div>
  )
}
