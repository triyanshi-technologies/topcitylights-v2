import { MenuIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet } from 'react-router'
import { Brand } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider, useSidebar } from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'
import { AppSidebar } from './app-sidebar'
import { LanguageSwitcher, onHeader, UserMenu } from './header-controls'

/**
 * Shell: a 45px dark top bar across the page, the side menu below it,
 * the page on an off-white canvas with white panels. Below md the side menu becomes a sheet opened from the top bar.
 */
export function AppLayout() {
  const { t } = useTranslation()
  return (
    <SidebarProvider className="flex-col">
      <a
        href="#main-content"
        className="sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:not-sr-only focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {t('common.skipToContent')}
      </a>
      <AppHeader />
      <div className="flex flex-1 pt-(--header-height) print:pt-0">
        <AppSidebar />
        <SidebarInset id="main-content" tabIndex={-1} className="min-w-0 bg-canvas outline-none print:bg-transparent">
          <div className="flex flex-1 flex-col p-4 sm:p-5">
            <Outlet />
          </div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}

function AppHeader() {
  const { t } = useTranslation()
  const { toggleSidebar, state, isMobile } = useSidebar()
  const collapsed = state === 'collapsed' && !isMobile

  return (
    <header className="print:hidden fixed inset-x-0 top-0 z-20 flex h-(--header-height) items-center gap-1 border-b border-sidebar-border bg-header px-2 text-header-foreground sm:px-3 md:pl-0">
      <Button variant="ghost" size="icon" className={cn(onHeader, 'md:hidden')} aria-label={t('common.toggleSidebar')} onClick={toggleSidebar}>
        <MenuIcon />
      </Button>
      {/* As wide as the side menu below it. */}
      <Link
        to="/"
        className={cn(
          'flex min-w-0 items-center rounded-lg px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:h-full md:shrink-0 md:rounded-none md:border-r md:border-sidebar-border md:px-2 md:transition-[width] md:duration-200 md:ease-linear',
          collapsed ? 'md:w-(--sidebar-width-icon)' : 'md:w-(--sidebar-width)',
        )}
      >
        <Brand className="md:w-full" nameClassName="text-[15px]" sidebar={collapsed ? 'collapsed' : 'expanded'} />
      </Link>
      <div className="ml-auto flex items-center gap-1">
        <LanguageSwitcher className={onHeader} />
        <UserMenu />
      </div>
    </header>
  )
}
