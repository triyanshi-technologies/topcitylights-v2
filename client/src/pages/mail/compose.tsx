import { zodResolver } from '@hookform/resolvers/zod'
import { ClockIcon, FileTextIcon, PaperclipIcon, SendIcon, Trash2Icon, XIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { DateTimeCalendar } from '@/components/date-picker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from '@/lib/format'
import { deleteForever, formatAddress, formatSize, parseAddresses, saveMessage, useMail, type Account, type Message } from '@/lib/mail'
import { fieldError } from '@/lib/validation'

export type ComposeStart = Pick<Message, 'accountId' | 'to' | 'cc' | 'bcc' | 'subject' | 'body' | 'attachments'> & { draftId?: string }

const addresses = z.string().refine((s) => parseAddresses(s).every((a) => z.email().safeParse(a.email).success), 'validation.recipients')
const schema = z.object({
  accountId: z.string(),
  to: addresses.refine((s) => parseAddresses(s).length > 0, 'validation.recipientRequired'),
  cc: addresses,
  bcc: addresses,
  subject: z.string().trim().max(255, 'validation.tooLong'),
  body: z.string(),
})
type Values = z.infer<typeof schema>

/** Closing keeps what was written as a draft; "Discard" throws it away. */
export function ComposeDialog({ start, accounts, onClose }: { start: ComposeStart; accounts: Account[]; onClose: () => void }) {
  const { t } = useTranslation()
  const { templates } = useMail()
  const [attachments, setAttachments] = useState(start.attachments)
  const [showCopies, setShowCopies] = useState(start.cc.length + start.bcc.length > 0)
  const fileInput = useRef<HTMLInputElement>(null)
  const text = (list: Message['to']) => list.map(formatAddress).join(', ')
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { accountId: start.accountId, to: text(start.to), cc: text(start.cc), bcc: text(start.bcc), subject: start.subject, body: start.body },
  })
  // isDirty is read here so the form keeps track of it.
  const { errors, isDirty } = form.formState

  const save = (v: Values, folder: 'drafts' | 'outbox' | 'sent', date = new Date()) =>
    saveMessage({
      ...v,
      id: start.draftId ?? crypto.randomUUID(),
      folder,
      from: { name: 'TopCity Lighting', email: accounts.find((a) => a.id === v.accountId)?.email ?? '' },
      to: parseAddresses(v.to),
      cc: parseAddresses(v.cc),
      bcc: parseAddresses(v.bcc),
      date: date.toISOString(),
      unread: false,
      starred: false,
      labels: [],
      attachments,
    })

  const close = () => {
    if (isDirty || attachments !== start.attachments) {
      save(form.getValues(), 'drafts')
      toast.success(t('mail.draftSaved'))
    }
    onClose()
  }
  const send = form.handleSubmit((v) => {
    save(v, 'sent')
    toast.success(t('mail.sentTitle'), { description: t('mail.sentDescription') })
    onClose()
  })
  const schedule = (at: Date) =>
    void form.handleSubmit((v) => {
      save(v, 'outbox', at)
      toast.success(t('mail.scheduledFor', { date: formatDateTime(at) }), { description: t('mail.sentDescription') })
      onClose()
    })()

  const recipients = (name: 'to' | 'cc' | 'bcc') => (
    <Field data-invalid={!!errors[name]}>
      <div className="flex items-center justify-between">
        <FieldLabel htmlFor={`mail-${name}`}>{t(`mail.${name}`)}</FieldLabel>
        {name === 'to' && !showCopies && (
          <Button type="button" variant="link" size="xs" onClick={() => setShowCopies(true)}>
            {t('mail.addCopies')}
          </Button>
        )}
      </div>
      <Input id={`mail-${name}`} aria-invalid={!!errors[name]} placeholder={name === 'to' ? t('mail.recipientsHint') : undefined} {...form.register(name)} />
      <FieldError>{fieldError(t, errors[name])}</FieldError>
    </Field>
  )

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-3xl">
        <form noValidate className="flex min-w-0 flex-col gap-4" onSubmit={send}>
          <DialogHeader>
            <DialogTitle>{t(start.draftId ? 'mail.editDraftTitle' : 'mail.composeTitle')}</DialogTitle>
            <DialogDescription>{t('mail.composeDescription')}</DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-3">
            <Controller
              control={form.control}
              name="accountId"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="mail-from">{t('mail.from')}</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="mail-from" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {accounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.email}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />
            {recipients('to')}
            {showCopies && (
              <>
                {recipients('cc')}
                {recipients('bcc')}
              </>
            )}
            <Field data-invalid={!!errors.subject}>
              <FieldLabel htmlFor="mail-subject">{t('mail.columns.subject')}</FieldLabel>
              <Input id="mail-subject" aria-invalid={!!errors.subject} {...form.register('subject')} />
              <FieldError>{fieldError(t, errors.subject)}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="mail-body">{t('mail.message')}</FieldLabel>
              <Textarea id="mail-body" className="field-sizing-fixed h-64 resize-y" {...form.register('body')} />
            </Field>
          </FieldGroup>

          {attachments.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {attachments.map((a, i) => (
                <li key={i} className="flex max-w-full items-center gap-2 rounded-lg border py-1 pr-1 pl-3 text-sm">
                  <span className="truncate">{a.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatSize(a.size)}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t('mail.removeAttachment', { name: a.name })}
                    onClick={() => setAttachments(attachments.filter((x) => x !== a))}
                  >
                    <XIcon />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit">
              <SendIcon data-icon="inline-start" />
              {t('mail.send')}
            </Button>
            <SchedulePicker onPick={schedule} />
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const added = [...(e.target.files ?? [])].map((f) => ({ name: f.name, size: f.size, url: URL.createObjectURL(f) }))
                setAttachments((list) => [...list, ...added])
                e.target.value = '' // the same file can be picked again
              }}
            />
            <Button type="button" variant="ghost" onClick={() => fileInput.current?.click()}>
              <PaperclipIcon data-icon="inline-start" />
              {t('mail.attach')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost">
                  <FileTextIcon data-icon="inline-start" />
                  {t('mail.templates')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuGroup>
                  {templates.map((x) => (
                    <DropdownMenuItem key={x.id} onSelect={() => form.setValue('body', x.body + '\n' + form.getValues('body'), { shouldDirty: true })}>
                      {x.name}
                    </DropdownMenuItem>
                  ))}
                  {!templates.length && <DropdownMenuItem disabled>{t('common.emptyTitle')}</DropdownMenuItem>}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              type="button"
              variant="ghost"
              className="ml-auto text-destructive"
              onClick={() => {
                if (start.draftId) deleteForever([start.draftId])
                onClose()
              }}
            >
              <Trash2Icon data-icon="inline-start" />
              {t('mail.discard')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SchedulePicker({ onPick }: { onPick: (at: Date) => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState('')
  const [past, setPast] = useState(false)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline">
          <ClockIcon data-icon="inline-start" />
          {t('mail.schedule')}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={t('mail.schedule')} align="start" className="w-auto gap-3">
        <Field data-invalid={past}>
          <FieldLabel htmlFor="mail-schedule-time">{t('mail.scheduleAt')}</FieldLabel>
          <DateTimeCalendar
            id="mail-schedule"
            value={value}
            onChange={(v) => {
              setValue(v)
              setPast(false)
            }}
          />
          {past && <FieldError>{t('mail.schedulePast')}</FieldError>}
        </Field>
        <Button
          type="button"
          disabled={!value}
          onClick={() => {
            const at = new Date(value)
            if (at.getTime() <= Date.now()) setPast(true)
            else onPick(at)
          }}
        >
          {t('mail.schedule')}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
