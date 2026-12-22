import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { cn } from '@/lib/utils'
import { categoryLabel, findTool, sections, tools } from '@/tools/registry'
import type { ToolMeta } from '@/tools/types'

/**
 * The tool list, always in reach.
 *
 * A hundred-odd tools is several screens of list, so each section folds. The
 * one holding the tool you are on opens by itself; the rest stay as you left
 * them. Typing in the filter ignores the folds and shows every match flat.
 */

const OPEN_KEY = 'klyro.rail.open'

function readOpen(): string[] {
  try {
    const raw = localStorage.getItem(OPEN_KEY)
    const list: unknown = raw ? JSON.parse(raw) : null
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string') : []
  } catch {
    // private mode or a hand-edited value: start folded rather than fail
    return []
  }
}

function writeOpen(list: string[]) {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify(list))
  } catch {
    // storage full or blocked; the folds just will not survive a reload
  }
}

function matches(tool: ToolMeta, query: string): boolean {
  return `${tool.title} ${tool.summary} ${tool.code} ${categoryLabel[tool.category]}`
    .toLowerCase()
    .includes(query)
}

function itemClass({ isActive }: { isActive: boolean }): string {
  return cn(
    'block border-l-2 px-3 py-[7px] transition-colors',
    isActive
      ? 'border-primary bg-primary/12'
      : 'border-transparent hover:bg-accent hover:border-line',
  )
}

function ToolLink({ tool, active }: { tool: ToolMeta; active: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null)

  // arriving by palette or by deep link should reveal where you landed
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <NavLink ref={ref} to={`/tools/${tool.slug}`} className={itemClass} title={tool.summary}>
      <span
        className={cn(
          'block font-sans text-[12.5px] leading-tight',
          active ? 'text-foreground' : 'text-soft',
        )}
      >
        {tool.title}
      </span>
      <span className="readout text-[9px] text-faint">{tool.code}</span>
    </NavLink>
  )
}

export function ToolNavBody() {
  const [query, setQuery] = useState('')
  const { pathname } = useLocation()
  const slug = pathname.startsWith('/tools/') ? pathname.slice('/tools/'.length) : ''

  const q = query.trim().toLowerCase()
  const found = q ? tools.filter((tool) => matches(tool, q)) : []

  const current = findTool(slug)?.category
  const [open, setOpen] = useState<string[]>(() => {
    const list = readOpen()
    return current && !list.includes(current) ? [...list, current] : list
  })
  // arriving on a tool opens its section, without closing anything else; done
  // while rendering, so the rail never paints a frame with it shut
  const [seen, setSeen] = useState(current)
  if (current !== seen) {
    setSeen(current)
    if (current && !open.includes(current)) setOpen([...open, current])
  }
  useEffect(() => writeOpen(open), [open])

  const toggle = (id: string) =>
    setOpen((list) => (list.includes(id) ? list.filter((v) => v !== id) : [...list, id]))

  return (
    <>
      <div className="flex items-baseline justify-between gap-2 border-b border-line px-3 py-[11px]">
        <span className="label">Tools</span>
        <span className="readout text-[10px] text-primary">
          {q ? `${found.length} of ${tools.length}` : tools.length}
        </span>
      </div>

      <div className="border-b border-line-soft p-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter…"
          aria-label="Filter tools"
          className="h-8 w-full border border-line-strong bg-well px-2 font-mono text-[11px] text-foreground outline-none placeholder:text-faint focus:border-primary"
        />
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain pb-4">
        {q ? (
          found.length ? (
            found.map((tool) => (
              <ToolLink key={tool.slug} tool={tool} active={tool.slug === slug} />
            ))
          ) : (
            <p className="px-3 py-4 font-sans text-[12px] text-faint">Nothing matches “{query}”.</p>
          )
        ) : (
          sections.map((section) => {
            const isOpen = open.includes(section.id)
            const showGroups = section.groups.length > 1
            return (
              <div key={section.id} className="border-b border-line-soft">
                <button
                  type="button"
                  onClick={() => toggle(section.id)}
                  aria-expanded={isOpen}
                  aria-controls={`rail-${section.id}`}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-accent"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'readout w-2.5 text-[9px] text-faint transition-transform',
                      isOpen && 'rotate-90',
                    )}
                  >
                    ▸
                  </span>
                  <span
                    className={cn(
                      'flex-1 font-sans text-[12.5px] font-medium',
                      section.id === current ? 'text-foreground' : 'text-soft',
                    )}
                  >
                    {section.label}
                  </span>
                  <span className="readout text-[10px] text-faint">{section.tools.length}</span>
                </button>
                {isOpen && (
                  <div id={`rail-${section.id}`} className="pb-2">
                    {section.groups.map((g) => (
                      <div key={g.group}>
                        {showGroups && (
                          <div className="flex items-center gap-2 px-3 pt-2.5 pb-1">
                            <span className="label text-faint">{g.group}</span>
                            <span className="h-px flex-1 bg-line-soft" aria-hidden />
                          </div>
                        )}
                        {g.tools.map((tool) => (
                          <ToolLink
                            key={tool.slug}
                            tool={tool}
                            // a cross-listed tool is "here" only in its own section
                            active={tool.slug === slug && tool.category === section.id}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </>
  )
}

export function ToolNav() {
  return (
    <aside
      aria-label="Tools"
      className="hidden w-[212px] shrink-0 border-r border-line bg-panel lg:block xl:w-[244px]"
    >
      {/*
       * Sticky between the two pinned bars. The height cap has to allow for both
       * (44px + 36px): this list is long enough to reach its cap, so the cap is
       * what sets the row height, and anything larger scrolls the whole page.
       */}
      <div className="sticky top-11 flex max-h-[calc(100dvh-80px)] min-h-0 flex-col">
        <ToolNavBody />
      </div>
    </aside>
  )
}
