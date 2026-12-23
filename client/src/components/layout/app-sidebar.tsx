import type { ParseKeys } from 'i18next'
import { ChartColumnIcon, LayoutDashboardIcon, ContactRoundIcon, FileClockIcon, MailIcon, PackageIcon, SettingsIcon, UsersRoundIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavLink, useMatch } from 'react-router'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { useCan, type Permission } from '@/lib/auth'
import { TONES, type Tone } from '@/lib/tone'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: ParseKeys
  icon: LucideIcon
  tone: Tone
  /** Hidden from users without it, or without any of a list (the API refuses them anyway). */
  permission?: Permission | Permission[]
}

const NAV: NavItem[] = [
  { to: '/', label: 'nav.dashboard', icon: LayoutDashboardIcon, tone: 'blue' },
  { to: '/customers', label: 'nav.customers', icon: ContactRoundIcon, tone: 'teal', permission: 'customer.read' },
  { to: '/mail', label: 'nav.mail', icon: MailIcon, tone: 'rose', permission: ['mail.send', 'mail.read_others'] },
  { to: '/products', label: 'nav.products', icon: PackageIcon, tone: 'amber' },
  { to: '/reports', label: 'nav.reports', icon: ChartColumnIcon, tone: 'teal', permission: 'customer.read' },
  { to: '/team', label: 'nav.team', icon: UsersRoundIcon, tone: 'violet', permission: ['user.manage', 'role.manage'] },
  { to: '/audit', label: 'nav.audit', icon: FileClockIcon, tone: 'green', permission: 'audit.view' },
  { to: '/settings', label: 'nav.settings', icon: SettingsIcon, tone: 'blue', permission: 'settings.manage' },
]

export function AppSidebar() {
  const { t } = useTranslation()
  const can = useCan()
  const { state, toggleSidebar, isMobile, setOpenMobile } = useSidebar()
  const collapsed = state === 'collapsed'

  return (
    <Sidebar collapsible="icon" className="top-(--header-height) h-[calc(100svh-var(--header-height))]! border-r-sidebar-border">
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t('nav.label')}>
            <SidebarMenu className="gap-0.5">
              {NAV.filter((item) => !item.permission || [item.permission].flat().some(can)).map((item) => (
                <NavItemLink key={item.to} item={item} onNavigate={() => setOpenMobile(false)} />
              ))}
            </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* Collapse bar pinned to the bottom (desktop; on mobile the menu is a sheet). */}
      {!isMobile && (
        <SidebarFooter className="border-t border-sidebar-border p-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={toggleSidebar}
                tooltip={collapsed ? t('nav.expand') : t('nav.collapse')}
                className="text-sidebar-foreground/85"
              >
                {collapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
                <span>{t('nav.collapse')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      )}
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
          <item.icon className={cn(TONES[item.tone].light)} />
          <span>{t(item.label)}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
