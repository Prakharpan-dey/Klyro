import { useEffect } from 'react'

/** The page the keyboard was last on. The first one is left alone: the browser has just opened it. */
let last = window.location.pathname

/**
 * Puts the keyboard on the headline of a page that was just gone to, so that a
 * screen reader says where it is and Tab goes on from there. The link that led
 * here is gone, and the keyboard would otherwise be at the top of the document.
 */
export function useHeadingFocus(pathname: string) {
  useEffect(() => {
    if (pathname === last) return
    last = pathname
    const main = document.getElementById('work')
    if (!main) return
    const found = () => {
      const heading = main.querySelector('h1')
      if (!heading) return false
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
      return true
    }
    if (found()) return
    // a tool's code may still be on its way
    const watch = new MutationObserver(() => {
      if (found()) watch.disconnect()
    })
    watch.observe(main, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [pathname])
}
