import { LockIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { ListEmpty } from '@/components/list-states'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useCan, useCurrentUser } from '@/lib/auth'
import { formatDateTime } from '@/lib/format'
import { accountsOf, deleteForever, formatAddress, inMailboxes, mailboxesFor, ME, patchMessages, readMailQuery, replyFields, signatureBlock, useMail, type Message, type ReplyMode } from '@/lib/mail'
import { SAMPLE_ACCOUNTS } from '@/lib/mail-sample'
import { ComposeDialog, type ComposeStart } from './compose'
import { FolderPanel } from './folder-panel'
import { MessageList } from './message-list'
import { MessageView } from './message-view'
import { MailSettingsDialog } from './settings-dialog'

const ALL_EMAILS: ReadonlySet<string> = new Set(SAMPLE_ACCOUNTS.map((a) => a.email))

/** What every part of the page can do with messages. */
export interface MailActions {
  open: (m: Message) => void
  /** Moves to the trash; what is already there is deleted for good, after a warning. */
  remove: (messages: Message[]) => void
  move: (messages: Message[], folder: string, name: string) => void
}

/** `/mail` and `/mail/:id`: the folder, search, filters, sort and page live in the URL. */
export default function MailPage() {
  const { t } = useTranslation()
  const can = useCan()
  const navigate = useNavigate()
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { messages: all, folders, labels, signature } = useMail()
  const { email } = useCurrentUser()
  const allAccounts = useMemo(() => mailboxesFor(SAMPLE_ACCOUNTS, email), [email])
  const myAccounts = allAccounts.filter((a) => a.ownerId === ME)
  const newMail = (to = ''): ComposeStart => ({ accountId: myAccounts[0].id, to: to ? [{ name: '', email: to }] : [], cc: [], bcc: [], subject: '', body: signatureBlock(signature), attachments: [] })
  // `?to=` (from a customer's Mail tab) opens a new email to that address.
  const [compose, setCompose] = useState<ComposeStart | null>(() => (params.get('to') ? newMail(params.get('to')!) : null))
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [deleting, setDeleting] = useState<string[] | null>(null)

  const canSend = can('mail.send')
  const canReadOthers = can('mail.read_others')
  if (!canSend && !canReadOthers) {
    return <ListEmpty icon={LockIcon} title={t('mail.noAccessTitle')} description={t('mail.noAccessDescription')} />
  }

  const query = readMailQuery(params, canReadOthers)
  // Every mailbox of the chosen salesperson for the account picker; the lists also follow the picked account.
  const accounts = accountsOf(allAccounts, { owner: query.owner })
  const messages = inMailboxes(all, accountsOf(accounts, query))
  const message = id ? messages.find((m) => m.id === id) : undefined

  const listUrl = (p: URLSearchParams) => ({ pathname: '/mail', search: p.toString() })
  /** Changes the list (empty values are removed) and goes to it, on its first page. */
  const update = (changes: Record<string, string | undefined>, replace = false) => {
    // The live URL, not `params`: the router renders late, and a quick second change would undo the first.
    const next = new URLSearchParams(window.location.search)
    if (!('page' in changes)) next.delete('page')
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (id) void navigate(listUrl(next))
    else setParams(next, { replace })
  }
  const toList = () => void navigate(listUrl(params))

  const reply = (m: Message, mode: ReplyMode) => {
    const intro =
      mode === 'forward'
        ? t('mail.forwardIntro', { from: formatAddress(m.from), date: formatDateTime(m.date), subject: m.subject })
        : t('mail.replyIntro', { from: m.from.name || m.from.email, date: formatDateTime(m.date) })
    const quoted = mode === 'forward' ? m.body : m.body.replace(/^/gm, '> ')
    setCompose({
      accountId: myAccounts.find((a) => a.id === m.accountId)?.id ?? myAccounts[0].id,
      ...replyFields(m, mode, new Set(myAccounts.map((a) => a.email))),
      bcc: [],
      body: `${signatureBlock(signature)}\n\n${intro}\n${quoted}`,
      attachments: mode === 'forward' ? m.attachments : [],
    })
  }

  const actions: MailActions = {
    open: (m) => {
      if (m.folder === 'drafts' && canSend) setCompose({ ...m, draftId: m.id })
      else void navigate({ pathname: `/mail/${m.id}`, search: params.toString() })
    },
    remove: (list) => {
      const inTrash = list.filter((m) => m.folder === 'trash').map((m) => m.id)
      if (inTrash.length) return setDeleting(inTrash)
      patchMessages(list.map((m) => m.id), { folder: 'trash' })
      toast.success(t('mail.trashed', { count: list.length }))
      if (id) toList()
    },
    move: (list, folder, name) => {
      patchMessages(list.map((m) => m.id), { folder })
      toast.success(t('mail.moved', { count: list.length, folder: name }))
      if (id) toList()
    },
  }

  const panel = (
    <FolderPanel
      query={query}
      messages={messages}
      folders={folders}
      labels={labels}
      ownEmails={ALL_EMAILS}
      canReadOthers={canReadOthers}
      onChange={(changes) => {
        update(changes)
        if (!('owner' in changes)) setFoldersOpen(false)
      }}
    />
  )

  return (
    // Fills the area under the top bar, over the shell's page padding; the panel and the list scroll on their own.
    <div className="-m-4 flex h-[calc(100svh-var(--header-height))] min-w-0 bg-background sm:-m-5">
      <h1 className="sr-only">{t('mail.title')}</h1>
      <aside className="hidden w-48 shrink-0 border-r bg-canvas lg:block">{panel}</aside>
      <Sheet open={foldersOpen} onOpenChange={setFoldersOpen}>
        <SheetContent side="left" className="w-64 gap-0 p-0">
          <SheetHeader>
            <SheetTitle>{t('mail.folders')}</SheetTitle>
            <SheetDescription className="sr-only">{t('mail.foldersDescription')}</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1">{panel}</div>
        </SheetContent>
      </Sheet>

      <section className="flex min-w-0 flex-1 flex-col">
        {id ? (
          message ? (
            <MessageView key={id} message={message} folders={folders} labels={labels} actions={actions} onBack={toList} onReply={canSend ? (mode) => reply(message, mode) : undefined} />
          ) : (
            <ListEmpty title={t('mail.notFoundTitle')} description={t('mail.notFoundDescription')} />
          )
        ) : (
          <MessageList
            query={query}
            params={params}
            messages={messages}
            folders={folders}
            labels={labels}
            accounts={accounts}
            ownEmails={ALL_EMAILS}
            actions={actions}
            onChange={update}
            onOpenFolders={() => setFoldersOpen(true)}
            onCompose={canSend ? () => setCompose(newMail()) : undefined}
            onSettings={canSend ? () => setSettingsOpen(true) : undefined}
          />
        )}
      </section>

      {compose && (
        <ComposeDialog
          start={compose}
          accounts={myAccounts}
          onClose={() => {
            setCompose(null)
            if (params.has('to')) update({ to: undefined }, true)
          }}
        />
      )}
      {settingsOpen && <MailSettingsDialog onClose={() => setSettingsOpen(false)} />}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('mail.deleteTitle', { count: deleting?.length ?? 0 })}</AlertDialogTitle>
            <AlertDialogDescription>{t('mail.deleteDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                deleteForever(deleting ?? [])
                setDeleting(null)
                if (id) toList()
              }}
            >
              {t('mail.deleteForever')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
