import type { TFunction } from 'i18next'
import type { Me } from './auth'

/** Only same-app paths: `?redirect=//evil.com` or `https://…` fall back to home. */
export function safeRedirect(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : '/'
}

export function displayName(user: Pick<Me, 'name' | 'email'>) {
  return user.name?.trim() || user.email
}

export function initials(user: Pick<Me, 'name' | 'email'>) {
  const name = displayName(user)
  const words = name.split(/[\s@._-]+/).filter(Boolean)
  // CJK names: the first character is the family name.
  if (/^[\u4e00-\u9fff]/.test(name)) return name.charAt(0)
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '?'
}

/** The server's built-in roles are stored in English; a role made by the user is shown as they wrote it. */
const BUILT_IN = ['Admin', 'Manager', 'Salesperson', 'Viewer'] as const
const builtIn = (name: string) => BUILT_IN.find((r) => r === name)
export function roleName(t: TFunction, name: string) {
  const role = builtIn(name)
  return role ? t(`team.builtIn.${role}.name`) : name
}
export function roleDescription(t: TFunction, role: { name: string; description: string | null; isSystem: boolean }) {
  const known = role.isSystem && builtIn(role.name)
  return known ? t(`team.builtIn.${known}.description`) : role.description
}
