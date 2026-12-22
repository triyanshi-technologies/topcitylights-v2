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
