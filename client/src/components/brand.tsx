import { useTranslation } from 'react-i18next'
import { useBranding } from '@/hooks/use-branding'
import { cn } from '@/lib/utils'

/** The company logo, which carries the name itself; without one, the CRM name after its initial on a brand-blue tile. */
export function Brand({ className, nameClassName }: { className?: string; nameClassName?: string }) {
  const { t } = useTranslation()
  const { data: branding } = useBranding()
  const name = branding?.crmName || t('app.name')

  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', className)}>
      {branding?.logoUrl ? (
        // White plate: logos are often dark, or a JPEG with a white background.
        <img src={branding.logoUrl} alt={name} className="h-8 w-auto max-w-40 rounded-lg bg-white object-contain" />
      ) : (
        <>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
            {name.charAt(0).toUpperCase()}
          </span>
          <span className={cn('truncate font-semibold', nameClassName)}>{name}</span>
        </>
      )}
    </span>
  )
}
