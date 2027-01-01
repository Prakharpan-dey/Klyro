import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { useHeadingFocus } from '@/hooks/useHeadingFocus'
import { CommandPalette } from './CommandPalette'
import { MenuPanel } from './MenuPanel'
import { StatusBar } from './StatusBar'
import { ToolNav } from './ToolNav'
import { TopBar } from './TopBar'

/** As wide as the rail needs; the same width as `lg:` in the styles. */
const RAIL = '(min-width: 64rem)'
const onRail = (tell: () => void) => {
  const query = window.matchMedia(RAIL)
  query.addEventListener('change', tell)
  return () => query.removeEventListener('change', tell)
}

export function AppShell() {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  // held in the browser's history, so that Back closes the panel and stays on the page
  const menuAsked = Boolean((state as { menu?: boolean } | null)?.menu)
  // Forward can lead to it in a window that has the rail by now
  const wide = useSyncExternalStore(onRail, () => window.matchMedia(RAIL).matches)
  const menuOpen = menuAsked && !wide

  const openTools = () => {
    if (wide) setPaletteOpen(true)
    else navigate({ pathname, search, hash }, { state: { menu: true } })
  }

  // back to the entry under the panel's, so that no empty step is left behind
  const leaveMenu = useEffectEvent(() => {
    if (menuAsked) navigate(-1)
  })
  // a window made wide enough for the rail has no use for the panel
  useEffect(() => onRail(() => window.matchMedia(RAIL).matches && leaveMenu()), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        leaveMenu()
        setPaletteOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  useHeadingFocus(pathname)

  // /tools/pdf-merge/ and /tools/pdf-merge are one page, and the menu and search engines know the second
  const plain = pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1')
  // nor do capitals make another tool
  const wanted = /^\/tools(\/|$)/i.test(plain) ? plain.toLowerCase() : plain
  if (wanted !== pathname) return <Navigate replace to={{ pathname: wanted, search, hash }} />

  return (
    <div className="flex min-h-dvh flex-col">
      {/*
       * Without this, reaching the tool you already chose means going through
       * the menu first, on every page.
       */}
      <a href="#work" className="skip-link">
        Skip to content
      </a>
      <TopBar onOpenTools={openTools} onOpenPalette={() => setPaletteOpen(true)} />
      <div className="flex min-h-0 flex-1">
        <ToolNav />
        {/* min-w-0 keeps the tool grids from pushing the console wider than the viewport */}
        <main id="work" tabIndex={-1} className="min-w-0 flex-1 scroll-mt-11 p-3 sm:p-6">
          {/* the rail already eats the left edge, so the work only needs centring past it */}
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>
      <StatusBar />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <MenuPanel open={menuOpen} onClose={() => navigate(-1)} />
    </div>
  )
}
