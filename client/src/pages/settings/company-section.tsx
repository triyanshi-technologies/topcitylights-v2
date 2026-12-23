import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { Controller, useForm, useWatch, type Control } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { Combobox } from '@/components/combobox'
import { LoadError, RowsSkeleton } from '@/components/list-states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { api, ApiError, errorMessage } from '@/lib/api'
import { useLookup } from '@/lib/customers'
import { countryName } from '@/lib/format'
import { SETTINGS_KEY, type CompanySettings } from '@/lib/settings'
import { fieldError } from '@/lib/validation'


/** Same rules as the server's companySettingsSchema; '' is sent as null. */
const optional = (max: number) => z.string().trim().max(max, 'validation.tooLong')
const url = (pattern: RegExp, message: string) =>
  z
    .string()
    .trim()
    .max(2048, 'validation.urlMax')
    .refine((s) => !s || pattern.test(s), message)
const schema = z.object({
  crmName: z.string().trim().min(1, 'validation.crmNameRequired').max(100, 'validation.tooLong'),
  logoUrl: url(/^https:\/\/\S+$/i, 'validation.httpsUrl'),
  legalName: optional(200),
  address: optional(255),
  city: optional(100),
  state: optional(100),
  postalCode: optional(20),
  countryCode: z.string(),
  phone: optional(30),
  email: z
    .string()
    .trim()
    .max(254, 'validation.tooLong')
    .refine((s) => !s || z.email().safeParse(s).success, 'validation.email'),
  website: url(/^https?:\/\/\S+$/i, 'validation.httpUrl'),
  timezone: z.string().min(1),
})
type Values = z.infer<typeof schema>
type TextName = Exclude<keyof Values, 'countryCode' | 'timezone'>

const toValues = (s: CompanySettings): Values => ({
  crmName: s.crmName,
  logoUrl: s.logoUrl ?? '',
  legalName: s.legalName ?? '',
  address: s.address ?? '',
  city: s.city ?? '',
  state: s.state ?? '',
  postalCode: s.postalCode ?? '',
  countryCode: s.countryCode ?? '',
  phone: s.phone ?? '',
  email: s.email ?? '',
  website: s.website ?? '',
  timezone: s.timezone,
})

export function CompanySection() {
  const settings = useQuery({ queryKey: SETTINGS_KEY, queryFn: ({ signal }) => api.get<CompanySettings>('/settings', signal) })
  if (settings.isPending) return <RowsSkeleton rows={8} />
  if (settings.error) return <LoadError error={settings.error} onRetry={() => void settings.refetch()} />
  return <CompanyForm settings={settings.data} />
}

function CompanyForm({ settings }: { settings: CompanySettings }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<Values>({ resolver: zodResolver(schema), values: toValues(settings) })
  const { errors, isDirty } = form.formState
  const logoUrl = useWatch({ control: form.control, name: 'logoUrl' })

  const save = useMutation({
    mutationFn: (v: Values) =>
      api.patch<CompanySettings>(
        '/settings',
        Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === '' ? null : x])),
      ),
    meta: { skipErrorToast: true },
    onSuccess: (s) => {
      queryClient.setQueryData(SETTINGS_KEY, s)
      // The name and logo show in the top bar and on the sign-in page.
      void queryClient.invalidateQueries({ queryKey: ['branding'] })
      toast.success(t('settings.saved'))
    },
    onError: (e) => {
      const details = e instanceof ApiError ? (e.details ?? []) : []
      for (const d of details) if (d.field && d.field in schema.shape) form.setError(d.field as keyof Values, { message: d.message })
      if (!details.length) toast.error(errorMessage(e))
    },
  })

  const text = (name: TextName, label: ParseKeys, extra: { type?: string; placeholder?: string; className?: string } = {}) => (
    <Field data-invalid={!!errors[name]} className={extra.className}>
      <FieldLabel htmlFor={`company-${name}`}>{t(label)}</FieldLabel>
      <Input
        id={`company-${name}`}
        type={extra.type}
        placeholder={extra.placeholder}
        aria-invalid={!!errors[name]}
        {...form.register(name)}
      />
      <FieldError>{fieldError(t, errors[name])}</FieldError>
    </Field>
  )

  return (
    <form noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t('settings.company.brandTitle')}</CardTitle>
          <CardDescription>{t('settings.company.brandDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            {text('crmName', 'settings.company.crmName')}
            <Field data-invalid={!!errors.logoUrl}>
              <FieldLabel htmlFor="company-logoUrl">{t('settings.company.logoUrl')}</FieldLabel>
              <div className="flex items-center gap-2">
                {/^https:\/\/\S+$/i.test(logoUrl) && (
                  <img src={logoUrl} alt="" className="h-8 w-auto max-w-40 shrink-0 rounded-md border bg-white object-contain" />
                )}
                <Input id="company-logoUrl" type="url" placeholder="https://" aria-invalid={!!errors.logoUrl} {...form.register('logoUrl')} />
              </div>
              {errors.logoUrl ? (
                <FieldError>{fieldError(t, errors.logoUrl)}</FieldError>
              ) : (
                <FieldDescription>{t('settings.company.logoHint')}</FieldDescription>
              )}
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.company.detailsTitle')}</CardTitle>
          <CardDescription>{t('settings.company.detailsDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            {text('legalName', 'settings.company.legalName', { className: 'sm:col-span-2' })}
            {text('address', 'customers.fields.address', { className: 'sm:col-span-2' })}
            {text('city', 'customers.fields.city')}
            {text('state', 'customers.fields.state')}
            {text('postalCode', 'customers.fields.postalCode')}
            <CountryField control={form.control} />
            {text('phone', 'customers.fields.phone', { type: 'tel' })}
            {text('email', 'customers.fields.email', { type: 'email' })}
            {text('website', 'customers.fields.website', { type: 'url', placeholder: 'https://' })}
            <TimezoneField control={form.control} />
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-6 justify-end gap-2">
          <Button type="button" variant="outline" disabled={!isDirty || save.isPending} onClick={() => form.reset()}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={!isDirty || save.isPending}>
            {save.isPending && <Spinner data-icon="inline-start" />}
            {t('common.save')}
          </Button>
        </CardFooter>
      </Card>
    </form>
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
          <FieldLabel htmlFor="company-countryCode">{t('customers.fields.country')}</FieldLabel>
          <Combobox
            id="company-countryCode"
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

/** Every IANA zone the browser knows, with its current UTC offset ("Asia/Kolkata (GMT+5:30)"). */
function timezoneOptions(current: string) {
  const zones = Intl.supportedValuesOf('timeZone')
  // The server accepts aliases the list leaves out (Asia/Kolkata vs Asia/Calcutta): keep the saved one.
  if (current && !zones.includes(current)) zones.unshift(current)
  return zones.map((tz) => {
    let offset = ''
    try {
      offset = new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts().find((p) => p.type === 'timeZoneName')?.value ?? ''
    } catch {
      // an alias this browser can't format: show the name alone
    }
    return { value: tz, label: offset ? `${tz.replace(/_/g, ' ')} (${offset})` : tz, keywords: [tz, offset] }
  })
}

function TimezoneField({ control }: { control: Control<Values> }) {
  const { t } = useTranslation()
  return (
    <Controller
      control={control}
      name="timezone"
      render={({ field }) => (
        <Field>
          <FieldLabel htmlFor="company-timezone">{t('settings.company.timezone')}</FieldLabel>
          <Combobox
            id="company-timezone"
            options={timezoneOptions(field.value)}
            value={field.value}
            // A timezone is required: picking the current one again keeps it.
            onChange={(v) => field.onChange(v ?? field.value)}
            placeholder={t('settings.company.timezone')}
          />
          <FieldDescription>{t('settings.company.timezoneHint')}</FieldDescription>
        </Field>
      )}
    />
  )
}
