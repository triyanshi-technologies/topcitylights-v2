import { useTranslation } from 'react-i18next'
import { useBranding } from '@/hooks/use-branding'
import { cn } from '@/lib/utils'

/**
 * The company logo, which carries the name itself; without one, the CRM name after its initial on a brand-blue tile.
 * `sidebar`: above the side menu, lined up with it from md up. Collapsed, only the initial fits.
 */
export function Brand({
  className,
  nameClassName,
  sidebar,
}: {
  className?: string
  nameClassName?: string
  sidebar?: 'expanded' | 'collapsed'
}) {
  const { t } = useTranslation()
  const { data: branding } = useBranding()
  const name = branding?.crmName || t('app.name')

  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', className)}>
      {branding?.logoUrl && sidebar !== 'collapsed' ? (
        // Its own proportions, as large as fits. White plate: logos are often dark, or a JPEG with a white background.
        <img src={branding.logoUrl} alt={name} className={cn('h-auto max-h-8 w-auto max-w-40 rounded-sm bg-white object-contain', sidebar && 'max-h-9 md:max-w-full')} />
      ) : (
        <>
          <span
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground',
              // Centred over the menu's icons.
              sidebar && 'md:ml-1.5',
            )}
          >
            {name.charAt(0).toUpperCase()}
          </span>
          <span className={cn('truncate font-semibold', nameClassName, sidebar === 'collapsed' && 'sr-only')}>{name}</span>
        </>
      )}
    </span>
  )
}
