import { Badge } from '@/components/ui/badge'
import { useLookup, type Named } from '@/lib/customers'
import { TONES, type Tone } from '@/lib/tone'
import { cn } from '@/lib/utils'

const ORDER: Tone[] = ['blue', 'amber', 'green', 'violet', 'teal', 'rose']

/** A customer's type. Its color follows its place in the admin's list, so it is the same on every page. */
export function TypeBadge({ type }: { type: Named }) {
  const index = useLookup('type').data?.findIndex((v) => v.id === type.id) ?? -1
  const tone = index < 0 ? null : TONES[ORDER[index % ORDER.length]]
  return (
    <Badge variant="secondary" className={cn(tone?.soft, tone?.icon)}>
      {type.name}
    </Badge>
  )
}
