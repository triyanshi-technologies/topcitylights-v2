import type { TFunction } from 'i18next'
import { BotIcon, LaptopIcon, MonitorSmartphoneIcon, SmartphoneIcon, TabletIcon, type LucideIcon } from 'lucide-react'
import { countryName } from '@/lib/format'

/** Shapes from server/src/account (login history, devices). */
export interface GeoLocation {
  status: 'PENDING' | 'RESOLVED' | 'UNKNOWN'
  countryCode: string | null
  country: string | null
  region: string | null
  city: string | null
}

export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown'

interface Device {
  ip: string | null
  browser: string | null
  os: string | null
  deviceType: DeviceType
  location: GeoLocation
}

export interface LoginEvent extends Device {
  id: string
  at: string
  success: boolean
  method: 'password' | 'oidc:google' | 'invite' | 'totp' | 'recovery-code'
  mfaPending: boolean
  failureReason: 'wrong_password' | 'disabled' | 'mfa_failed' | 'mfa_locked' | null
}

export interface Session extends Device {
  id: string
  createdAt: string
  lastActiveAt: string
  current: boolean
}

export const DEVICE_ICONS: Record<DeviceType, LucideIcon> = {
  desktop: LaptopIcon,
  mobile: SmartphoneIcon,
  tablet: TabletIcon,
  bot: BotIcon,
  unknown: MonitorSmartphoneIcon,
}

export const SESSIONS_KEY = ['me', 'sessions'] as const
export const LOGINS_KEY = ['me', 'logins'] as const

/** "Chrome 131 on Windows 11", or a generic name when the user-agent wasn't recognised. */
export function deviceName(t: TFunction, d: Pick<Device, 'browser' | 'os'>) {
  if (d.browser && d.os) return t('account.browserOnOs', { browser: d.browser, os: d.os })
  return d.browser || d.os || t('account.unknownDevice')
}

/** "Mumbai, Maharashtra, India"; the country in the UI language. */
export function locationLabel(t: TFunction, l: GeoLocation) {
  if (l.status === 'PENDING') return t('account.locating')
  const parts = [l.city, l.region, countryName(l.countryCode) || l.country].filter(Boolean)
  return parts.length ? [...new Set(parts)].join(', ') : t('account.unknownLocation')
}
