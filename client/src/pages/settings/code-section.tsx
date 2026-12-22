import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { LoadError, RowsSkeleton } from '@/components/list-states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { api, ApiError, errorMessage } from '@/lib/api'
import { CODE_KEY, formatCode, type CustomerCodeFormat } from '@/lib/settings'
import { fieldError } from '@/lib/validation'

export function CodeSection() {
  const code = useQuery({ queryKey: CODE_KEY, queryFn: ({ signal }) => api.get<CustomerCodeFormat>('/settings/customer-code', signal) })
  if (code.isPending) return <RowsSkeleton rows={4} />
  if (code.error) return <LoadError error={code.error} onRetry={() => void code.refetch()} />
  return <CodeForm format={code.data} />
}

/** Same rules as the server's customerCodeSchema; the next number can only go up. */
const affix = z.string().regex(/^[A-Za-z0-9\-_/.]{0,10}$/, 'settings.code.affixRule')
const makeSchema = (current: number) =>
  z.object({
    prefix: affix,
    suffix: affix,
    minDigits: z.number({ error: 'settings.code.digitsRule' }).int('settings.code.digitsRule').min(1, 'settings.code.digitsRule').max(10, 'settings.code.digitsRule'),
    nextNumber: z.number({ error: 'settings.code.nextRule' }).int('settings.code.nextRule').min(current, 'settings.code.nextRule'),
  })
type Values = z.infer<ReturnType<typeof makeSchema>>

function CodeForm({ format }: { format: CustomerCodeFormat }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<Values>({
    resolver: zodResolver(makeSchema(format.nextNumber)),
    values: { prefix: format.prefix, suffix: format.suffix, minDigits: format.minDigits, nextNumber: format.nextNumber },
  })
  const { errors, isDirty } = form.formState
  const v = useWatch({ control: form.control })
  const valid = affix.safeParse(v.prefix ?? '').success && affix.safeParse(v.suffix ?? '').success && Number.isInteger(v.minDigits) && (v.minDigits ?? 0) >= 1
  const preview = valid ? formatCode({ prefix: v.prefix ?? '', suffix: v.suffix ?? '', minDigits: v.minDigits! }, v.nextNumber || format.nextNumber) : '—'

  const save = useMutation({
    // The next number only when it changed: the sequence moves on as customers are created.
    mutationFn: ({ nextNumber, ...rest }: Values) =>
      api.patch<CustomerCodeFormat>('/settings/customer-code', { ...rest, ...(nextNumber !== format.nextNumber && { nextNumber }) }),
    meta: { skipErrorToast: true },
    onSuccess: (f) => {
      queryClient.setQueryData(CODE_KEY, f)
      toast.success(t('settings.saved'))
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'NEXT_NUMBER_TOO_LOW') {
        form.setError('nextNumber', { message: 'errors.NEXT_NUMBER_TOO_LOW' })
        void queryClient.invalidateQueries({ queryKey: CODE_KEY })
      } else toast.error(errorMessage(e))
    },
  })

  return (
    <form noValidate onSubmit={form.handleSubmit((x) => save.mutate(x))}>
      <Card>
        <CardHeader>
          <CardTitle>{t('settings.code.title')}</CardTitle>
          <CardDescription>{t('settings.code.description')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-1 rounded-lg bg-primary-bg px-4 py-3">
            <span className="text-xs text-muted-foreground">{t('settings.code.preview')}</span>
            <span className="font-mono text-2xl font-semibold text-primary" aria-live="polite">
              {preview}
            </span>
          </div>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.prefix}>
              <FieldLabel htmlFor="code-prefix">{t('settings.code.prefix')}</FieldLabel>
              <Input id="code-prefix" className="font-mono" aria-invalid={!!errors.prefix} {...form.register('prefix')} />
              <FieldError>{fieldError(t, errors.prefix)}</FieldError>
            </Field>
            <Field data-invalid={!!errors.suffix}>
              <FieldLabel htmlFor="code-suffix">{t('settings.code.suffix')}</FieldLabel>
              <Input id="code-suffix" className="font-mono" aria-invalid={!!errors.suffix} {...form.register('suffix')} />
              <FieldError>{fieldError(t, errors.suffix)}</FieldError>
            </Field>
            <Field data-invalid={!!errors.minDigits}>
              <FieldLabel htmlFor="code-digits">{t('settings.code.minDigits')}</FieldLabel>
              <Input id="code-digits" type="number" min={1} max={10} aria-invalid={!!errors.minDigits} {...form.register('minDigits', { valueAsNumber: true })} />
              {errors.minDigits ? (
                <FieldError>{fieldError(t, errors.minDigits)}</FieldError>
              ) : (
                <FieldDescription>{t('settings.code.minDigitsHint')}</FieldDescription>
              )}
            </Field>
            <Field data-invalid={!!errors.nextNumber}>
              <FieldLabel htmlFor="code-next">{t('settings.code.nextNumber')}</FieldLabel>
              <Input
                id="code-next"
                type="number"
                min={format.nextNumber}
                aria-invalid={!!errors.nextNumber}
                {...form.register('nextNumber', { valueAsNumber: true })}
              />
              {errors.nextNumber ? (
                <FieldError>{fieldError(t, errors.nextNumber)}</FieldError>
              ) : (
                <FieldDescription>{t('settings.code.nextNumberHint', { current: format.nextNumber })}</FieldDescription>
              )}
            </Field>
          </FieldGroup>
          <p className="text-sm text-muted-foreground">{t('settings.code.existingHint')}</p>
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
