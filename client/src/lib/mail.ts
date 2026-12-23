import { useSyncExternalStore } from 'react'
import { SAMPLE_FOLDERS, SAMPLE_LABELS, SAMPLE_SIGNATURE, SAMPLE_TEMPLATES, sampleMessages } from './mail-sample'

/*
 * Mail runs on sample data until the server has a mail API (server/docs/TASKS.md, Phase 5).
 * Only the store below is temporary: replace it with API calls and delete mail-sample.ts.
 */

export interface Address {
  name: string
  email: string
}
export interface Attachment {
  name: string
  size: number
  /** Where to download it from. */
  url: string
}
export interface Message {
  id: string
  /** A SYSTEM_FOLDERS entry or a custom folder's id. */
  folder: string
  accountId: string
  from: Address
  to: Address[]
  cc: Address[]
  bcc: Address[]
  subject: string
  /** Plain text: for search, previews and quoting. */
  body: string
  /** The HTML version, as received. Show it only through HtmlBody, which sanitizes it. */
  html?: string
  /** Received, sent or last saved; for the outbox, when it is due to be sent. */
  date: string
  unread: boolean
  starred: boolean
  /** Label ids. */
  labels: string[]
  attachments: Attachment[]
}
export interface Account {
  id: string
  email: string
  /** The salesperson whose mailbox it is; 'me' is the signed-in user. */
  ownerId: string
}
export interface Folder {
  id: string
  name: string
}
export type Label = Folder
export interface Template {
  id: string
  name: string
  body: string
}

export const ME = 'me'
export const SYSTEM_FOLDERS = ['inbox', 'drafts', 'outbox', 'sent', 'trash'] as const
export type SystemFolder = (typeof SYSTEM_FOLDERS)[number]
/** Lists that cut across folders. */
export const VIRTUAL_VIEWS = ['all', 'unread', 'starred'] as const
export type BuiltInView = SystemFolder | (typeof VIRTUAL_VIEWS)[number]
export const isBuiltIn = (view: string): view is BuiltInView => ([...SYSTEM_FOLDERS, ...VIRTUAL_VIEWS] as string[]).includes(view)
/** Written by us, so the list shows who they go to instead of who they are from. */
export const isOutgoing = (folder: string) => folder === 'drafts' || folder === 'outbox' || folder === 'sent'

export const SORTS = ['party', 'subject', 'date'] as const
export type MailSort = (typeof SORTS)[number]
export const PAGE_SIZES = [10, 20, 50]

export interface MailQuery {
  view: string
  q: string
  /** A salesperson, or undefined for everyone. */
  owner?: string
  account?: string
  contact?: string
  unread: boolean
  files: boolean
  sort: MailSort
  desc: boolean
}

/** The mail query in the URL. Without mail.read_others only your own mailboxes are read, whatever the URL says. */
export function readMailQuery(p: URLSearchParams, canReadOthers: boolean): MailQuery {
  const sort = SORTS.find((s) => s === p.get('sort')) ?? 'date'
  const owner = p.get('owner') ?? ME
  return {
    view: p.get('folder') ?? 'inbox',
    q: p.get('q') ?? '',
    owner: canReadOthers ? (owner === 'all' ? undefined : owner) : ME,
    account: p.get('account') ?? undefined,
    contact: p.get('contact') ?? undefined,
    unread: p.get('unread') === '1',
    files: p.get('files') === '1',
    sort,
    desc: p.has('dir') ? p.get('dir') === 'desc' : sort === 'date',
  }
}

/** The mailbox with the signed-in user's address is their own, and comes first: new mail is sent from it. */
export const mailboxesFor = (accounts: Account[], myEmail: string): Account[] => {
  const mine = accounts.find((a) => a.email === myEmail)
  return mine ? [{ ...mine, ownerId: ME }, ...accounts.filter((a) => a !== mine)] : accounts
}

/** The mailboxes the query covers. */
export const accountsOf = (accounts: Account[], q: Pick<MailQuery, 'owner' | 'account'>) =>
  accounts.filter((a) => (!q.owner || a.ownerId === q.owner) && (!q.account || a.id === q.account))

export const inMailboxes = (messages: Message[], accounts: Account[]) => {
  const ids = new Set(accounts.map((a) => a.id))
  return messages.filter((m) => ids.has(m.accountId))
}

/** A label's list in the URL: `folder=label:<id>`. */
export const labelView = (id: string) => `label:${id}`

export function inView(m: Message, view: string) {
  if (view === 'all') return m.folder !== 'trash'
  if (view === 'unread') return m.unread && m.folder !== 'trash'
  if (view === 'starred') return m.starred && m.folder !== 'trash'
  if (view.startsWith('label:')) return m.folder !== 'trash' && m.labels.some((l) => labelView(l) === view)
  return m.folder === view
}

/** Who the message is with: the recipients of our own mail, the sender of the rest. */
export const partiesOf = (m: Message, myEmails: ReadonlySet<string>) => (isOutgoing(m.folder) || myEmails.has(m.from.email) ? m.to : [m.from])

/** Messages of a list, filtered and sorted. `messages` are already limited to the right mailboxes. */
export function selectMessages(messages: Message[], q: MailQuery, myEmails: ReadonlySet<string>) {
  const text = q.q.trim().toLowerCase()
  const party = (m: Message) => partiesOf(m, myEmails).map((a) => a.name || a.email).join(', ')
  const matches = (m: Message) =>
    [m.subject, m.body, ...[m.from, ...m.to, ...m.cc].flatMap((a) => [a.name, a.email]), ...m.attachments.map((a) => a.name)].some((s) =>
      s.toLowerCase().includes(text),
    )
  const compare = (a: Message, b: Message) =>
    q.sort === 'date' ? a.date.localeCompare(b.date) : q.sort === 'subject' ? a.subject.localeCompare(b.subject) : party(a).localeCompare(party(b))
  return messages
    .filter(
      (m) =>
        inView(m, q.view) &&
        (!q.unread || m.unread) &&
        (!q.files || m.attachments.length > 0) &&
        (!q.contact || [m.from, ...m.to, ...m.cc].some((a) => a.email === q.contact)) &&
        (!text || matches(m)),
    )
    // Same name or subject: newest first.
    .sort((a, b) => (q.desc ? compare(b, a) : compare(a, b)) || b.date.localeCompare(a.date))
}

/** Mail to or from any of these addresses, newest first, without the trash. */
export function messagesWith(messages: Message[], emails: string[]) {
  const wanted = new Set(emails.map((e) => e.toLowerCase()))
  return messages
    .filter((m) => m.folder !== 'trash' && [m.from, ...m.to, ...m.cc, ...m.bcc].some((a) => wanted.has(a.email.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date))
}

export type DayGroup = 'scheduled' | 'today' | 'yesterday' | 'week' | 'older'
export function dayGroup(date: string, now = new Date()): DayGroup {
  const d = new Date(date)
  if (d > now) return 'scheduled'
  const startOf = (daysAgo: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo)
  if (d >= startOf(0)) return 'today'
  if (d >= startOf(1)) return 'yesterday'
  return d >= startOf(7) ? 'week' : 'older'
}

/** Page buttons with gaps: 1 … 4 5 6 … 12. */
export function pageNumbers(page: number, pages: number): (number | 'gap')[] {
  const shown = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => pages <= 7 || n === 1 || n === pages || Math.abs(n - page) <= 1)
  return shown.flatMap((n, i) => (i > 0 && n - shown[i - 1] > 1 ? ['gap' as const, n] : [n]))
}

export const formatAddress = (a: Address) => (a.name ? `${a.name} <${a.email}>` : a.email)

/** "Ann <ann@x.com>, bob@x.com" → addresses. The emails are not checked here. */
export function parseAddresses(text: string): Address[] {
  return text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(.*)<([^<>]*)>$/.exec(s)
      return m ? { name: m[1].trim().replace(/^"|"$/g, ''), email: m[2].trim() } : { name: '', email: s }
    })
}

export type ReplyMode = 'reply' | 'replyAll' | 'forward'
/** Recipients and subject of an answer. `myEmails` are left out of "reply all". */
export function replyFields(m: Message, mode: ReplyMode, myEmails: ReadonlySet<string>) {
  const prefix = mode === 'forward' ? 'Fwd: ' : 'Re: '
  const subject = m.subject.toLowerCase().startsWith(prefix.trim().toLowerCase()) ? m.subject : prefix + m.subject
  if (mode === 'forward') return { to: [], cc: [], subject }
  // Answering our own message goes on to the people it was sent to.
  const to = myEmails.has(m.from.email) ? m.to : [m.from]
  if (mode === 'reply') return { to, cc: [], subject }
  const seen = new Set([...myEmails, ...to.map((a) => a.email)])
  const cc = [...m.to, ...m.cc].filter((a) => !seen.has(a.email) && seen.add(a.email))
  return { to, cc, subject }
}

export function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// ---------------------------------------------------------------------------
// Temporary store: in memory, so a reload brings the sample data back.
// ---------------------------------------------------------------------------

let state = { messages: sampleMessages(), folders: SAMPLE_FOLDERS, labels: SAMPLE_LABELS, signature: SAMPLE_SIGNATURE, templates: SAMPLE_TEMPLATES }
const listeners = new Set<() => void>()
const set = (next: Partial<typeof state>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useMail = () => useSyncExternalStore(subscribe, () => state)

export const patchMessages = (ids: string[], patch: Partial<Pick<Message, 'unread' | 'starred' | 'folder'>>) =>
  set({ messages: state.messages.map((m) => (ids.includes(m.id) ? { ...m, ...patch } : m)) })

export const deleteForever = (ids: string[]) => set({ messages: state.messages.filter((m) => !ids.includes(m.id)) })

/** Adds the message, or replaces the draft with the same id. */
export const saveMessage = (message: Message) => set({ messages: [message, ...state.messages.filter((m) => m.id !== message.id)] })

export function addFolder(name: string) {
  const folder = { id: crypto.randomUUID(), name }
  set({ folders: [...state.folders, folder] })
  return folder
}

export function addLabel(name: string) {
  const label = { id: crypto.randomUUID(), name }
  set({ labels: [...state.labels, label] })
  return label
}

export const setLabel = (ids: string[], label: string, on: boolean) =>
  set({
    messages: state.messages.map((m) => (ids.includes(m.id) ? { ...m, labels: [...m.labels.filter((l) => l !== label), ...(on ? [label] : [])] } : m)),
  })

export const setSignature = (signature: string) => set({ signature })
/** What a new message starts with: room to write, then the signature. */
export const signatureBlock = (signature: string) => (signature ? `\n\n--\n${signature}` : '')

export const saveTemplate = (template: Template) =>
  set({ templates: state.templates.some((x) => x.id === template.id) ? state.templates.map((x) => (x.id === template.id ? template : x)) : [...state.templates, template] })
export const deleteTemplate = (id: string) => set({ templates: state.templates.filter((x) => x.id !== id) })
