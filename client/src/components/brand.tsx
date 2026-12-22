import { useTranslation } from 'react-i18next'
import { useBranding } from '@/hooks/use-branding'
import { cn } from '@/lib/utils'

/** The company logo, or its initial on a brand-blue tile, followed by the CRM name. */
export function Brand({ className, nameClassName }: { className?: string; nameClassName?: string }) {
  const { t } = useTranslation()
  const { data: branding } = useBranding()
  const name = branding?.crmName || t('app.name')

  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
        {branding?.logoUrl ? <img src={branding.logoUrl} alt="" className="size-full bg-white object-contain" /> : name.charAt(0).toUpperCase()}
      </span>
      <span className={cn('truncate font-semibold', nameClassName)}>{name}</span>
    </span>
  )
}
