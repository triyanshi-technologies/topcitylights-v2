import i18n from '@/i18n'

const locale = () => (i18n.resolvedLanguage === 'zh' ? 'zh-CN' : 'en')

/** Built per call: cheap enough, and always in the current language. */
export function formatDate(value: string | Date | null | undefined) {
  return value ? new Date(value).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }) : ''
}

export function formatDateTime(value: string | Date | null | undefined) {
  return value
    ? new Date(value).toLocaleString(locale(), { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : ''
}

/** "12/23, 09:41" for lists; the year shows only when it isn't this one. */
export function formatShortDateTime(value: string) {
  const d = new Date(value)
  if (d.getFullYear() !== new Date().getFullYear()) return formatDate(d)
  return d.toLocaleString(locale(), { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}

/** "3 hours ago" for recent dates, the date after a week. */
export function formatRelative(value: string | Date) {
  const seconds = (new Date(value).getTime() - Date.now()) / 1000
  const abs = Math.abs(seconds)
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' })
  if (abs < 60) return rtf.format(Math.round(seconds), 'second')
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour')
  if (abs < 7 * 86400) return rtf.format(Math.round(seconds / 86400), 'day')
  return formatDate(value)
}

/** Country names in the UI language (the server's list holds English names only). */
export function countryName(code: string | null | undefined) {
  if (!code) return ''
  try {
    return new Intl.DisplayNames([locale()], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/** A date's local day as `YYYY-MM-DD`. */
export const dayOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** A date as local `YYYY-MM-DDTHH:mm`; two of them compare as text. */
export const minuteOf = (d: Date) => `${dayOf(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/** `YYYY-MM-DD` → ISO instant at the start (or end) of that local day. */
export function dayToIso(day: string, end = false) {
  const d = new Date(`${day}T${end ? '23:59:59.999' : '00:00:00'}`)
  return d.toISOString()
}

/** Query string from an object, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | null | undefined>) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
