/** The six muted tones of index.css. `soft` is a tinted surface, `icon` colored text or an icon on a light surface, `light` on the dark bars. */
export const TONES = {
  blue: { soft: 'border-tone-blue-line bg-tone-blue', icon: 'text-tone-blue-fg', light: 'text-tone-blue-light' },
  teal: { soft: 'border-tone-teal-line bg-tone-teal', icon: 'text-tone-teal-fg', light: 'text-tone-teal-light' },
  green: { soft: 'border-tone-green-line bg-tone-green', icon: 'text-tone-green-fg', light: 'text-tone-green-light' },
  amber: { soft: 'border-tone-amber-line bg-tone-amber', icon: 'text-tone-amber-fg', light: 'text-tone-amber-light' },
  violet: { soft: 'border-tone-violet-line bg-tone-violet', icon: 'text-tone-violet-fg', light: 'text-tone-violet-light' },
  rose: { soft: 'border-tone-rose-line bg-tone-rose', icon: 'text-tone-rose-fg', light: 'text-tone-rose-light' },
} as const
export type Tone = keyof typeof TONES

/** Ordered chart colors drawn directly from the theme tokens in index.css. */
export const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
] as const

export const CHART_COMPARE_COLOR = 'var(--chart-compare)'
