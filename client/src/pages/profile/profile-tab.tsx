import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { deviceName, locationLabel } from '@/lib/account'
import { api } from '@/lib/api'
import { ME_KEY, useCurrentUser, type Me } from '@/lib/auth'
import { formatDateTime } from '@/lib/format'
import { initials } from '@/lib/user'
import { fieldError } from '@/lib/validation'

/** Same rules as the server's profileUpdateSchema. */
const schema = z.object({
  name: z.string().trim().min(1, 'validation.nameRequired').max(100, 'validation.nameMax'),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[\d\s()-]{3,30})?$/, 'validation.phone'),
  avatarUrl: z
    .string()
    .trim()
    .max(2048, 'validation.urlMax')
    .refine((s) => !s || /^https:\/\/\S+$/i.test(s), 'validation.httpsUrl'),
})
type Values = z.infer<typeof schema>

export function ProfileTab() {
  const { t } = useTranslation()
  const user = useCurrentUser()
  const queryClient = useQueryClient()

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    values: { name: user.name ?? '', phone: user.phone ?? '', avatarUrl: user.avatarUrl ?? '' },
  })
  const { errors, isDirty } = form.formState
  const avatarUrl = useWatch({ control: form.control, name: 'avatarUrl' })

  const save = useMutation({
    mutationFn: (v: Values) => api.patch<Me>('/me', { name: v.name, phone: v.phone || null, avatarUrl: v.avatarUrl || null }),
    onSuccess: (me) => {
      queryClient.setQueryData(ME_KEY, me)
      toast.success(t('account.profileSaved'))
    },
  })

  const last = user.lastLogin

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t('account.profileTitle')}</CardTitle>
          <CardDescription>{t('account.profileDescription')}</CardDescription>
        </CardHeader>
        <form noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <CardContent>
            <FieldGroup>
              <div className="flex items-center gap-4">
                <Avatar className="size-16">
                  {/^https:\/\//i.test(avatarUrl) && <AvatarImage src={avatarUrl} alt="" />}
                  <AvatarFallback className="bg-primary text-lg font-semibold text-primary-foreground">{initials(user)}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="truncate font-medium">{user.email}</span>
                  <span className="flex flex-wrap gap-1">
                    <Badge variant="secondary">{user.role.name}</Badge>
                    {user.department && <Badge variant="outline">{user.department.name}</Badge>}
                  </span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.name}>
                  <FieldLabel htmlFor="name">{t('account.name')}</FieldLabel>
                  <Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...form.register('name')} />
                  <FieldError>{fieldError(t, errors.name)}</FieldError>
                </Field>
                <Field data-invalid={!!errors.phone}>
                  <FieldLabel htmlFor="phone">{t('account.phone')}</FieldLabel>
                  <Input id="phone" type="tel" autoComplete="tel" aria-invalid={!!errors.phone} {...form.register('phone')} />
                  <FieldError>{fieldError(t, errors.phone)}</FieldError>
                </Field>
              </div>

              <Field data-invalid={!!errors.avatarUrl}>
                <FieldLabel htmlFor="avatarUrl">{t('account.avatarUrl')}</FieldLabel>
                <Input
                  id="avatarUrl"
                  type="url"
                  inputMode="url"
                  placeholder="https://"
                  aria-invalid={!!errors.avatarUrl}
                  {...form.register('avatarUrl')}
                />
                {errors.avatarUrl ? (
                  <FieldError>{fieldError(t, errors.avatarUrl)}</FieldError>
                ) : (
                  <FieldDescription>{t('account.avatarHint')}</FieldDescription>
                )}
              </Field>

              <p className="text-sm text-muted-foreground">{t('account.emailHint')}</p>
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
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('account.lastLoginTitle')}</CardTitle>
          <CardDescription>{t('account.lastLoginDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          {last ? (
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
              <dt className="text-muted-foreground">{t('account.time')}</dt>
              <dd>{formatDateTime(last.at)}</dd>
              <dt className="text-muted-foreground">{t('account.device')}</dt>
              <dd>{deviceName(t, last)}</dd>
              <dt className="text-muted-foreground">{t('account.location')}</dt>
              <dd>
                {locationLabel(t, last.location)}
                {last.ip && <span className="text-muted-foreground"> · {last.ip}</span>}
              </dd>
            </dl>
          ) : (
            <p className="text-muted-foreground">{t('account.firstLogin')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
