/**
 * Puts the keyboard on the first of these that is there, once the page has
 * caught up: a button that takes itself away would send it back to the top.
 */
export function focusSoon(...selectors: string[]) {
  setTimeout(() => {
    for (const selector of selectors) {
      const found = document.querySelector<HTMLElement>(selector)
      if (found) return found.focus()
    }
  })
}
