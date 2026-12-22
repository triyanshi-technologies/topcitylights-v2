import { ChevronDownIcon, LanguagesIcon, LogOutIcon, ShieldCheckIcon, UserRoundIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LANGUAGES } from '@/i18n'
import { useCurrentUser, useSignOut } from '@/lib/auth'
import { displayName, initials } from '@/lib/user'
import { cn } from '@/lib/utils'

/** Buttons that sit on the navy top bar. */
export const onHeader = 'text-header-foreground/80 hover:bg-header-active hover:text-header-foreground aria-expanded:bg-header-active aria-expanded:text-header-foreground'

export function LanguageSwitcher({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const current = LANGUAGES.find((l) => l.code === i18n.resolvedLanguage) ?? LANGUAGES[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className={className} aria-label={`${t('common.language')}: ${current.label}`}>
          <LanguagesIcon data-icon="inline-start" />
          <span className="hidden sm:inline">{current.label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('common.language')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={current.code} onValueChange={(code) => void i18n.changeLanguage(code)}>
          {LANGUAGES.map((l) => (
            <DropdownMenuRadioItem key={l.code} value={l.code} lang={l.htmlLang}>
              {l.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function UserMenu() {
  const { t } = useTranslation()
  const user = useCurrentUser()
  const signOut = useSignOut()
  const name = displayName(user)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className={cn(onHeader, 'gap-2 px-1.5 sm:pr-2')} aria-label={t('userMenu.label')}>
          <Avatar className="size-7">
            {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
            <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">{initials(user)}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-36 truncate sm:inline">{name}</span>
          <ChevronDownIcon className="hidden opacity-70 sm:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-1 py-2 font-normal">
          <span className="truncate font-semibold text-foreground">{name}</span>
          {user.name && <span className="truncate text-xs text-muted-foreground">{user.email}</span>}
          <span className="flex flex-wrap gap-1 pt-1">
            <Badge variant="secondary">{user.role.name}</Badge>
            {user.department && <Badge variant="outline">{user.department.name}</Badge>}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link to="/profile">
              <UserRoundIcon />
              {t('userMenu.profile')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/profile?tab=security">
              <ShieldCheckIcon />
              {t('userMenu.security')}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={signOut.isPending} onSelect={() => signOut.mutate()}>
            <LogOutIcon />
            {t('userMenu.signOut')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
