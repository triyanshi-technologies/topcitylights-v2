import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { api, ApiError, errorMessage } from '@/lib/api'
import { productKey, PRODUCTS_KEY, type ProductDetail } from '@/lib/products'
import { fieldError } from '@/lib/validation'

/** Same rules as the server's productCreateSchema. */
const schema = z.object({
  name: z.string().trim().min(1, 'validation.productNameRequired').max(200, 'validation.tooLong'),
  sku: z.string().trim().min(1, 'validation.skuRequired').max(64, 'validation.tooLong'),
  description: z.string().trim().max(5000, 'validation.tooLong'),
  isActive: z.boolean(),
})
type Values = z.infer<typeof schema>

/** Create or edit a product's details. The image is handled on the product page. */
export function ProductDialog({
  product,
  onClose,
  onSaved,
}: {
  product?: ProductDetail
  onClose: () => void
  onSaved?: (p: ProductDetail) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: product?.name ?? '',
      sku: product?.sku ?? '',
      description: product?.description ?? '',
      isActive: product?.isActive ?? true,
    },
  })
  const { errors, isDirty } = form.formState
  const isActive = useWatch({ control: form.control, name: 'isActive' })

  const save = useMutation({
    mutationFn: (v: Values) =>
      product ? api.patch<ProductDetail>(`/products/${product.id}`, v) : api.post<ProductDetail>('/products', v),
    meta: { skipErrorToast: true },
    onSuccess: (p) => {
      queryClient.setQueryData(productKey(p.id), p)
      void queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY })
      toast.success(product ? t('products.saved') : t('products.created'))
      onSaved?.(p)
      onClose()
    },
    onError: (e) => {
      // SKUs are unique ignoring case: show it on the field.
      if (e instanceof ApiError && e.code === 'ALREADY_EXISTS') {
        form.setError('sku', { message: 'products.skuTaken' })
      } else if (e instanceof ApiError && e.details?.length) {
        for (const d of e.details) {
          if (d.field && d.field in schema.shape) form.setError(d.field as keyof Values, { message: d.message })
        }
      } else {
        toast.error(errorMessage(e))
      }
    },
  })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form noValidate className="flex flex-col gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <DialogHeader>
            <DialogTitle>{product ? t('products.editTitle') : t('products.newTitle')}</DialogTitle>
            {!product && <DialogDescription>{t('products.newDescription')}</DialogDescription>}
          </DialogHeader>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="product-name">{t('products.fields.name')}</FieldLabel>
                <Input id="product-name" autoFocus aria-invalid={!!errors.name} {...form.register('name')} />
                <FieldError>{fieldError(t, errors.name)}</FieldError>
              </Field>
              <Field data-invalid={!!errors.sku}>
                <FieldLabel htmlFor="product-sku">{t('products.fields.sku')}</FieldLabel>
                <Input id="product-sku" className="font-mono" aria-invalid={!!errors.sku} {...form.register('sku')} />
                <FieldError>{fieldError(t, errors.sku)}</FieldError>
              </Field>
            </div>
            <Field data-invalid={!!errors.description}>
              <FieldLabel htmlFor="product-description">{t('products.fields.description')}</FieldLabel>
              <Textarea id="product-description" rows={4} aria-invalid={!!errors.description} {...form.register('description')} />
              <FieldError>{fieldError(t, errors.description)}</FieldError>
            </Field>
            <Field orientation="horizontal">
              <Switch
                id="product-active"
                checked={isActive}
                onCheckedChange={(v) => form.setValue('isActive', v, { shouldDirty: true })}
              />
              <FieldContent>
                <FieldLabel htmlFor="product-active">{t('products.fields.active')}</FieldLabel>
                <FieldDescription>{t('products.activeHint')}</FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending || (!!product && !isDirty)}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              {product ? t('common.save') : t('products.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
