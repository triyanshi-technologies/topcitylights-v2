import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { ArrowLeftIcon } from 'lucide-react'
import { Controller, useForm, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { Combobox } from '@/components/combobox'
import { LoadError, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { api, ApiError } from '@/lib/api'
import { useCan, useCurrentUser } from '@/lib/auth'
import {
  canPickOwner,
  customerKey,
  CUSTOMERS_KEY,
  useActiveUsers,
  useCustomer,
  useLookup,
  type Customer,
  type CustomerFields,
  type LookupSlug,
} from '@/lib/customers'
import { countryName } from '@/lib/format'
import { fieldError } from '@/lib/validation'

/** Same rules as the server's customerFields; '' means empty and is sent as null. */
const text = (max: number) => z.string().trim().max(max, 'validation.tooLong')
const phone = z
  .string()
  .trim()
  .regex(/^(\+?[\d\s()-]{3,30})?$/, 'validation.phone')
const schema = z.object({
  name: z.string().trim().min(1, 'validation.customerNameRequired').max(200, 'validation.tooLong'),
  typeId: z.string(),
  sourceId: z.string(),
  gradeId: z.string(),
  businessTypeId: z.string(),
  countryCode: z.string(),
  email: z
    .string()
    .trim()
    .max(254, 'validation.tooLong')
    .refine((s) => !s || z.email().safeParse(s).success, 'validation.email'),
  phone,
  fax: phone,
  website: text(255),
  address: text(500),
  city: text(100),
  state: text(100),
  postalCode: text(20),
  bankName: text(100),
  bankAccount: text(50),
  notes: text(5000),
  ownerId: z.string(),
})
type Values = z.infer<typeof schema>
type FieldName = keyof Values

const toValues = (c?: Customer, ownerId = ''): Values => ({
  name: c?.name ?? '',
  typeId: c?.typeId ?? '',
  sourceId: c?.sourceId ?? '',
  gradeId: c?.gradeId ?? '',
  businessTypeId: c?.businessTypeId ?? '',
  countryCode: c?.countryCode ?? '',
  email: c?.email ?? '',
  phone: c?.phone ?? '',
  fax: c?.fax ?? '',
  website: c?.website ?? '',
  address: c?.address ?? '',
  city: c?.city ?? '',
  state: c?.state ?? '',
  postalCode: c?.postalCode ?? '',
  bankName: c?.bankName ?? '',
  bankAccount: c?.bankAccount ?? '',
  notes: c?.notes ?? '',
  ownerId: c?.ownerId ?? ownerId,
})

/** `/customers/new` and `/customers/:id/edit`. */
export default function CustomerFormPage() {
  const { id } = useParams()
  const customer = useCustomer(id ?? '', !!id)
  const types = useLookup('type')
  if (!id) {
    // New customers start with the first Type, as the server would give them ("Lead" unless reordered).
    if (types.isPending) return <RowsSkeleton rows={10} />
    return <CustomerForm defaultTypeId={types.data?.[0]?.id} />
  }
  if (customer.isPending) return <RowsSkeleton rows={10} />
  if (customer.error) return <LoadError error={customer.error} onRetry={() => void customer.refetch()} />
  return <CustomerForm customer={customer.data} />
}

function CustomerForm({ customer, defaultTypeId }: { customer?: Customer; defaultTypeId?: string }) {
  const { t } = useTranslation()
  const can = useCan()
  const me = useCurrentUser()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const editing = !!customer
  const pickOwner = !editing && canPickOwner(can)

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { ...toValues(customer, me.id), ...(!customer && defaultTypeId && { typeId: defaultTypeId }) },
  })
  const { errors, isDirty } = form.formState

  const save = useMutation({
    mutationFn: ({ ownerId, ...v }: Values) => {
      const body: Partial<CustomerFields> = Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, typeof x === 'string' && x.trim() === '' && k !== 'name' ? null : x]),
      )
      return editing
        ? api.patch<Customer>(`/customers/${customer.id}`, body)
        : api.post<Customer>('/customers', { ...body, ...(pickOwner && ownerId !== me.id && { ownerId }) })
    },
    meta: { skipErrorToast: true },
    onSuccess: (c) => {
      queryClient.setQueryData(customerKey(c.id), c)
      void queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY })
      toast.success(editing ? t('customers.form.saved') : t('customers.form.created', { code: c.code }))
      void navigate(`/customers/${c.id}`, { replace: true })
    },
    onError: (e) => {
      // The server names the bad fields: show each next to its input.
      if (e instanceof ApiError)
        for (const d of e.details ?? [])
          if (d.field && d.field in schema.shape) form.setError(d.field as FieldName, { message: d.message })
      if (!(e instanceof ApiError && e.details?.length)) toast.error(e instanceof ApiError ? e.message : String(e))
    },
  })

  const back = editing ? `/customers/${customer.id}` : '/customers'
  const props = { control: form.control, register: form.register, errors }

  return (
    <form noValidate className="mx-auto flex w-full max-w-4xl flex-col gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
      <PageHeader
        className="mb-0"
        title={editing ? t('customers.form.editTitle') : t('customers.form.newTitle')}
        description={editing ? `${customer.code} · ${customer.name}` : t('customers.form.newDescription')}
        actions={
          <Button variant="ghost" asChild>
            <Link to={back}>
              <ArrowLeftIcon data-icon="inline-start" />
              {t('common.goBack')}
            </Link>
          </Button>
        }
      />

      <Section title={t('customers.form.basicsTitle')}>
        <TextField {...props} name="name" label="customers.fields.name" required autoFocus className="sm:col-span-2" />
        <LookupField {...props} name="typeId" list="type" label="customers.fields.type" />
        <LookupField {...props} name="gradeId" list="grade" label="customers.fields.grade" />
        <LookupField {...props} name="sourceId" list="source" label="customers.fields.source" />
        <LookupField {...props} name="businessTypeId" list="business-type" label="customers.fields.businessType" />
        {pickOwner && <OwnerField control={form.control} />}
      </Section>

      <Section title={t('customers.form.contactTitle')}>
        <TextField {...props} name="email" label="customers.fields.email" type="email" />
        <TextField {...props} name="phone" label="customers.fields.phone" type="tel" />
        <TextField {...props} name="fax" label="customers.fields.fax" type="tel" />
        <TextField {...props} name="website" label="customers.fields.website" type="url" placeholder="https://" />
      </Section>

      <Section title={t('customers.form.addressTitle')}>
        <TextField {...props} name="address" label="customers.fields.address" className="sm:col-span-2" />
        <TextField {...props} name="city" label="customers.fields.city" />
        <TextField {...props} name="state" label="customers.fields.state" />
        <TextField {...props} name="postalCode" label="customers.fields.postalCode" />
        <CountryField control={form.control} />
      </Section>

      <Section title={t('customers.form.moreTitle')}>
        <TextField {...props} name="bankName" label="customers.fields.bankName" />
        <TextField {...props} name="bankAccount" label="customers.fields.bankAccount" />
        <Field data-invalid={!!errors.notes} className="sm:col-span-2">
          <FieldLabel htmlFor="notes">{t('customers.fields.notes')}</FieldLabel>
          <Textarea id="notes" rows={4} aria-invalid={!!errors.notes} {...form.register('notes')} />
          <FieldError>{fieldError(t, errors.notes)}</FieldError>
        </Field>
      </Section>

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:px-5">
        <Button type="button" variant="outline" asChild>
          <Link to={back}>{t('common.cancel')}</Link>
        </Button>
        <Button type="submit" disabled={save.isPending || (editing && !isDirty)}>
          {save.isPending && <Spinner data-icon="inline-start" />}
          {editing ? t('common.save') : t('customers.form.create')}
        </Button>
      </div>
    </form>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGroup className="grid gap-4 sm:grid-cols-2">{children}</FieldGroup>
      </CardContent>
    </Card>
  )
}

interface FieldProps {
  control: Control<Values>
  register: UseFormRegister<Values>
  errors: FieldErrors<Values>
}

function TextField({
  register,
  errors,
  name,
  label,
  required,
  className,
  ...input
}: FieldProps & {
  name: Exclude<FieldName, 'ownerId'>
  label: ParseKeys
  required?: boolean
  className?: string
  type?: string
  placeholder?: string
  autoFocus?: boolean
}) {
  const { t } = useTranslation()
  const error = errors[name]
  return (
    <Field data-invalid={!!error} className={className}>
      <FieldLabel htmlFor={name}>
        {t(label)}
        {required && <span className="text-destructive">*</span>}
      </FieldLabel>
      <Input id={name} aria-invalid={!!error} aria-required={required} {...input} {...register(name)} />
      <FieldError>{fieldError(t, error)}</FieldError>
    </Field>
  )
}

/** Radix Select can't hold an empty value; this stands for "none". */
const NONE = '__none'

function LookupField({
  control,
  name,
  list,
  label,
}: FieldProps & { name: 'typeId' | 'sourceId' | 'gradeId' | 'businessTypeId'; list: LookupSlug; label: ParseKeys }) {
  const { t } = useTranslation()
  const values = useLookup(list)
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={name}>{t(label)}</FieldLabel>
          <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? '' : v)}>
            <SelectTrigger id={name} className="w-full" aria-invalid={fieldState.invalid}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={NONE}>{t('customers.form.none')}</SelectItem>
                {values.data?.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldError>{fieldError(t, fieldState.error)}</FieldError>
        </Field>
      )}
    />
  )
}

function CountryField({ control }: { control: Control<Values> }) {
  const { t } = useTranslation()
  const countries = useLookup('country')
  const options = (countries.data ?? [])
    .filter((c) => c.code)
    .map((c) => ({ value: c.code!, label: countryName(c.code), keywords: [c.code!, c.name] }))
    .sort((a, b) => a.label.localeCompare(b.label))
  return (
    <Controller
      control={control}
      name="countryCode"
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor="countryCode">{t('customers.fields.country')}</FieldLabel>
          <Combobox
            id="countryCode"
            options={options}
            value={field.value || undefined}
            onChange={(v) => field.onChange(v ?? '')}
            placeholder={t('customers.form.none')}
          />
          <FieldError>{fieldError(t, fieldState.error)}</FieldError>
        </Field>
      )}
    />
  )
}

function OwnerField({ control }: { control: Control<Values> }) {
  const { t } = useTranslation()
  const users = useActiveUsers(true)
  const options = (users.data ?? []).map((u) => ({ value: u.id, label: u.name || u.email, keywords: [u.email] }))
  return (
    <Controller
      control={control}
      name="ownerId"
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor="ownerId">{t('customers.fields.owner')}</FieldLabel>
          <Combobox
            id="ownerId"
            options={options}
            value={field.value || undefined}
            // An owner is required: picking the current one again keeps it.
            onChange={(v) => field.onChange(v ?? field.value)}
            placeholder={t('customers.bulk.chooseOwner')}
          />
          <FieldError>{fieldError(t, fieldState.error)}</FieldError>
        </Field>
      )}
    />
  )
}
