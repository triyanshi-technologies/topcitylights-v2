import { LayoutDashboardIcon, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavLink, useMatch } from 'react-router'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { useBranding } from '@/hooks/use-branding'
import type { ParseKeys } from 'i18next'

interface NavItem {
  to: string
  label: ParseKeys
  icon: LucideIcon
}

// Modules are added here as they are built.
const NAV: NavItem[] = [{ to: '/', label: 'nav.dashboard', icon: LayoutDashboardIcon }]

export function AppSidebar() {
  const { t } = useTranslation()
  const { data: branding } = useBranding()
  const { setOpenMobile } = useSidebar()
  const name = branding?.crmName ?? t('app.name')

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <NavLink to="/" onClick={() => setOpenMobile(false)}>
                <div className="flex aspect-square size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  {branding?.logoUrl ? (
                    <img src={branding.logoUrl} alt="" className="size-full object-contain" />
                  ) : (
                    <span className="text-sm font-semibold">{name.charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <span className="truncate font-semibold">{name}</span>
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t('nav.label')}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((item) => (
                <NavItemLink key={item.to} item={item} onNavigate={() => setOpenMobile(false)} />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}

function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const { t } = useTranslation()
  const isActive = useMatch({ path: item.to, end: item.to === '/' }) !== null
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive} tooltip={t(item.label)}>
        <NavLink to={item.to} onClick={onNavigate}>
          <item.icon />
          <span>{t(item.label)}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
