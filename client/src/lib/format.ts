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

/** A `YYYY-MM-DD` day, week (from that day) or month, for a chart. `short` fits under an axis. */
export function formatBucket(start: string, unit: 'day' | 'week' | 'month', short = false) {
  const from = new Date(`${start}T00:00:00`)
  if (unit === 'month') return from.toLocaleDateString(locale(), { year: short ? '2-digit' : 'numeric', month: 'short' })
  const dayMonth = (d: Date) => d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' })
  // 12月23日 is too wide to sit next to its neighbours; 12/23 fits.
  if (short) return locale() === 'zh-CN' ? `${from.getMonth() + 1}/${from.getDate()}` : dayMonth(from)
  if (unit === 'day') return formatDate(from)
  return `${dayMonth(from)} - ${dayMonth(new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6))}`
}

/** Two `YYYY-MM-DD` days as one period. */
export const formatRange = (from: string, to: string) => `${formatDate(`${from}T00:00`)} - ${formatDate(`${to}T00:00`)}`

/** Compact readable range that omits repeated years/months (e.g. "Nov 24 - Dec 23, 2026"). */
export function formatShortRange(from: string, to: string, includeYear = true) {
  const a = new Date(`${from}T00:00:00`)
  const b = new Date(`${to}T00:00:00`)
  const lang = locale()
  const sameYear = a.getFullYear() === b.getFullYear()
  const sameMonth = sameYear && a.getMonth() === b.getMonth()

  if (lang === 'zh-CN') {
    if (!includeYear && sameYear) {
      return `${a.getMonth() + 1}/${a.getDate()} - ${b.getMonth() + 1}/${b.getDate()}`
    }
    if (sameMonth) {
      return `${a.getFullYear()}年${a.getMonth() + 1}月${a.getDate()}日 - ${b.getDate()}日`
    }
    if (sameYear) {
      return `${a.getFullYear()}年${a.getMonth() + 1}月${a.getDate()}日 - ${b.getMonth() + 1}月${b.getDate()}日`
    }
    return `${formatDate(a)} - ${formatDate(b)}`
  }

  if (!includeYear && sameYear) {
    const start = a.toLocaleDateString(lang, { month: 'short', day: 'numeric' })
    const end = sameMonth ? String(b.getDate()) : b.toLocaleDateString(lang, { month: 'short', day: 'numeric' })
    return `${start} - ${end}`
  }
  if (sameMonth) {
    const start = a.toLocaleDateString(lang, { month: 'short', day: 'numeric' })
    return `${start} - ${b.getDate()}, ${b.getFullYear()}`
  }
  if (sameYear) {
    const start = a.toLocaleDateString(lang, { month: 'short', day: 'numeric' })
    const end = b.toLocaleDateString(lang, { month: 'short', day: 'numeric', year: 'numeric' })
    return `${start} - ${end}`
  }
  return `${formatDate(a)} - ${formatDate(b)}`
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
