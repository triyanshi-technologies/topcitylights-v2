import type { MouseEvent } from 'react'
import { useNavigate } from 'react-router'

/**
 * Props that make a whole row open its record. The row keeps a real link in it for the keyboard and screen readers.
 * Links, buttons and checkboxes in the row keep their own click, and selecting text to copy doesn't open it.
 */
export function useRowLink() {
  const navigate = useNavigate()
  return (to: string) => ({
    onClick: (e: MouseEvent) => {
      if ((e.target as Element).closest('a, button, [data-row-control]') || window.getSelection()?.toString()) return
      if (e.ctrlKey || e.metaKey) window.open(to, '_blank', 'noopener')
      else void navigate(to)
    },
  })
}
