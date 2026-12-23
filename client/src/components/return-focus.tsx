import { useEffect, useState } from 'react'

/**
 * Inside a dialog: when it closes, focus goes back to what opened it. Radix only does so for a
 * DialogTrigger, and ours are opened by state, which would leave keyboard users at the top of the page.
 */
export function ReturnFocus() {
  // Read while rendering: an autoFocus field takes the focus before any effect runs.
  const [opener] = useState(() => {
    const el = document.activeElement
    // A menu item is gone by then: its menu's button stands in for it.
    const menu = el?.closest('[role=menu]')
    return menu ? document.getElementById(menu.getAttribute('aria-labelledby') ?? '') : el
  })
  useEffect(
    () => () => {
      setTimeout(() => {
        if (document.activeElement === document.body && opener instanceof HTMLElement && opener.isConnected) opener.focus()
      })
    },
    [opener],
  )
  return null
}
