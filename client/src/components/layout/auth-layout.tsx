import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router'
import { Brand } from '@/components/brand'
import { useBranding } from '@/hooks/use-branding'
import { LanguageSwitcher } from './header-controls'

export function AuthLayout() {
  const { t } = useTranslation()
  const { data: branding } = useBranding()

  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-header p-10 text-header-foreground lg:flex">
        <div aria-hidden className="pointer-events-none absolute -right-32 -bottom-32 size-[28rem] rounded-full bg-tone-amber-light/15 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-tone-blue-light/10 blur-3xl" />
        <Brand className="relative" nameClassName="text-lg" />
        <div className="relative flex max-w-md flex-col gap-3">
          <h1 className="text-3xl leading-tight font-semibold text-balance">{t('auth.brandTitle')}</h1>
          <p className="text-pretty text-header-foreground/75">{t('auth.brandDescription')}</p>
        </div>
        <p className="relative text-sm text-header-foreground/75">
          © {new Date().getFullYear()} {branding?.crmName || t('app.name')}
        </p>
      </aside>

      <main className="flex flex-col">
        <div className="flex h-16 items-center gap-2 px-4 sm:px-6">
          <Brand className="lg:hidden" />
          <LanguageSwitcher className="ml-auto" />
        </div>
        <div className="flex flex-1 justify-center px-4 pt-6 pb-16 sm:items-center sm:px-6 sm:pt-0">
          <div className="w-full max-w-sm">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  )
}

/** Title and description at the top of each auth page. */
export function AuthHeading({ title, description }: { title: string; description?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-1.5">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {description && <p className="text-sm text-pretty text-muted-foreground">{description}</p>}
    </div>
  )
}
