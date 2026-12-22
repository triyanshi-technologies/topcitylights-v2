import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { MailIcon, PencilIcon, PhoneIcon, PlusIcon, SmartphoneIcon, StarIcon, Trash2Icon, UserRoundIcon } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { api } from '@/lib/api'
import { customerKey, CUSTOMERS_KEY, type Contact, type Customer } from '@/lib/customers'
import { fieldError } from '@/lib/validation'

/** Contacts come with the customer; changes refresh it, and the timeline that records them. */
function useRefresh(customerId: string) {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: customerKey(customerId) }),
      queryClient.invalidateQueries({ queryKey: [...CUSTOMERS_KEY, 'events', customerId] }),
      queryClient.invalidateQueries({ queryKey: [...CUSTOMERS_KEY, 'list'] }),
    ])
}

export function ContactsTab({ customer, canEdit }: { customer: Customer; canEdit: boolean }) {
  const { t } = useTranslation()
  const refresh = useRefresh(customer.id)
  const [editing, setEditing] = useState<Contact | 'new' | null>(null)
  const [removing, setRemoving] = useState<Contact | null>(null)

  const makePrimary = useMutation({
    mutationFn: (c: Contact) => api.patch(`/customers/${customer.id}/contacts/${c.id}`, { isPrimary: true }),
    onSuccess: () => refresh(),
  })
  const remove = useMutation({
    mutationFn: (c: Contact) => api.delete(`/customers/${customer.id}/contacts/${c.id}`),
    onSuccess: async () => {
      setRemoving(null)
      toast.success(t('customers.contacts.removed'))
      await refresh()
    },
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('customers.contacts.title')}</CardTitle>
        {canEdit && (
          <CardAction>
            <Button size="sm" onClick={() => setEditing('new')}>
              <PlusIcon data-icon="inline-start" />
              {t('customers.contacts.add')}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {!customer.contacts.length ? (
          <ListEmpty icon={UserRoundIcon} title={t('customers.contacts.emptyTitle')} />
        ) : (
          <ul className="flex flex-col">
            {customer.contacts.map((c, i) => (
              <li key={c.id}>
                {i > 0 && <Separator />}
                <div className="flex flex-wrap items-start gap-3 py-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      {c.name}
                      {c.isPrimary && <Badge>{t('customers.contacts.primary')}</Badge>}
                      {c.title && <span className="text-sm font-normal text-muted-foreground">{c.title}</span>}
                    </span>
                    <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      {c.email && (
                        <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 hover:text-primary">
                          <MailIcon className="size-3.5" aria-hidden />
                          {c.email}
                        </a>
                      )}
                      {c.phone && (
                        <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 hover:text-primary">
                          <PhoneIcon className="size-3.5" aria-hidden />
                          {c.phone}
                        </a>
                      )}
                      {c.mobile && (
                        <a href={`tel:${c.mobile}`} className="inline-flex items-center gap-1 hover:text-primary">
                          <SmartphoneIcon className="size-3.5" aria-hidden />
                          {c.mobile}
                        </a>
                      )}
                    </span>
                  </div>
                  {canEdit && (
                    <div className="flex gap-1">
                      {!c.isPrimary && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={makePrimary.isPending}
                          onClick={() => makePrimary.mutate(c)}
                        >
                          <StarIcon data-icon="inline-start" />
                          {t('customers.contacts.makePrimary')}
                        </Button>
                      )}
                      <Button variant="ghost" size="icon-sm" aria-label={t('common.edit')} title={t('common.edit')} onClick={() => setEditing(c)}>
                        <PencilIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('common.delete')}
                        title={t('common.delete')}
                        onClick={() => setRemoving(c)}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      {editing && (
        <ContactDialog
          customerId={customer.id}
          contact={editing === 'new' ? undefined : editing}
          first={!customer.contacts.length}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('customers.contacts.removeTitle', { name: removing?.name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.isPrimary ? t('customers.contacts.removePrimaryDescription') : t('customers.contacts.removeDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (removing) remove.mutate(removing)
              }}
            >
              {remove.isPending && <Spinner data-icon="inline-start" />}
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

/** Same rules as the server's contactSchema. */
const phone = z
  .string()
  .trim()
  .regex(/^(\+?[\d\s()-]{3,30})?$/, 'validation.phone')
const schema = z.object({
  name: z.string().trim().min(1, 'validation.contactNameRequired').max(200, 'validation.tooLong'),
  title: z.string().trim().max(100, 'validation.tooLong'),
  email: z
    .string()
    .trim()
    .max(254, 'validation.tooLong')
    .refine((s) => !s || z.email().safeParse(s).success, 'validation.email'),
  phone,
  mobile: phone,
  isPrimary: z.boolean(),
})
type Values = z.infer<typeof schema>

function ContactDialog({
  customerId,
  contact,
  first,
  onClose,
  onSaved,
}: {
  customerId: string
  contact?: Contact
  first: boolean
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: contact?.name ?? '',
      title: contact?.title ?? '',
      email: contact?.email ?? '',
      phone: contact?.phone ?? '',
      mobile: contact?.mobile ?? '',
      isPrimary: contact?.isPrimary ?? first,
    },
  })
  const { errors } = form.formState
  const isPrimary = useWatch({ control: form.control, name: 'isPrimary' })

  const save = useMutation({
    mutationFn: ({ isPrimary, ...v }: Values) => {
      // '' clears a field on the server. isPrimary can only be set (moving the primary here), never unset.
      const body = { ...v, ...(isPrimary && !contact?.isPrimary && { isPrimary: true }) }
      return contact
        ? api.patch(`/customers/${customerId}/contacts/${contact.id}`, body)
        : api.post(`/customers/${customerId}/contacts`, body)
    },
    onSuccess: async () => {
      toast.success(contact ? t('customers.contacts.saved') : t('customers.contacts.added'))
      await onSaved()
      onClose()
    },
  })

  const field = (name: 'name' | 'title' | 'email' | 'phone' | 'mobile', label: ParseKeys, type = 'text') => (
    <Field data-invalid={!!errors[name]}>
      <FieldLabel htmlFor={`contact-${name}`}>{t(label)}</FieldLabel>
      <Input id={`contact-${name}`} type={type} aria-invalid={!!errors[name]} {...form.register(name)} />
      <FieldError>{fieldError(t, errors[name])}</FieldError>
    </Field>
  )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form noValidate className="flex flex-col gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <DialogHeader>
            <DialogTitle>{contact ? t('customers.contacts.editTitle') : t('customers.contacts.addTitle')}</DialogTitle>
          </DialogHeader>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            {field('name', 'customers.contacts.name')}
            {field('title', 'customers.contacts.jobTitle')}
            {field('email', 'customers.fields.email', 'email')}
            {field('phone', 'customers.fields.phone', 'tel')}
            {field('mobile', 'customers.contacts.mobile', 'tel')}
          </FieldGroup>
          {!contact?.isPrimary && (
            <Field orientation="horizontal">
              <Checkbox
                id="contact-primary"
                checked={isPrimary}
                disabled={first}
                onCheckedChange={(v) => form.setValue('isPrimary', v === true, { shouldDirty: true })}
              />
              <FieldLabel htmlFor="contact-primary" className="font-normal">
                {first ? t('customers.contacts.firstIsPrimary') : t('customers.contacts.setPrimary')}
              </FieldLabel>
            </Field>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              {t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
