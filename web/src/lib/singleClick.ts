import type { MouseEvent } from 'react'

/**
 * For places where a click moves what is under the pointer: the second click of
 * a double one would land on something else, and was not meant for it. Keys
 * press buttons too, and count as no click at all.
 */
export function onlyFirstClick(event: MouseEvent) {
  if (event.detail < 2) return
  event.preventDefault()
  event.stopPropagation()
}
