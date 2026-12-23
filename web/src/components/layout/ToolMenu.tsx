import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { ArrowLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { Link, useLocation, useNavigate } from 'react-router'
import { PinButton } from '@/components/tool/PinButton'
import { usePins } from '@/hooks/usePins'
import { focusSoon } from '@/lib/focusSoon'
import { onlyFirstClick } from '@/lib/singleClick'
import { enter, findSections, menuGroups, placeOf, rankTools } from '@/lib/toolMenu'
import { cn } from '@/lib/utils'
import { categoryLabel, findSection, sections, tools } from '@/tools/registry'
import type { ToolMeta } from '@/tools/types'

/**
 * Every tool, one section at a time.
 *
 * With hundreds of tools a single list is screens long and grows with each new
 * one. Here a section shows its groups folded, with one of them open, so the
 * menu stays about as tall however many tools there are. The search goes
 * through all of them, and pins keep the few someone uses often in reach.
 *
 * The rail on wide screens and the panel on phones are both this.
 */

/** The search shows no more than this; past it, another word helps more. */
const MOST_FOUND = 40

const row = 'flex w-full min-w-0 items-center gap-2 text-left transition-colors hover:bg-accent'
const ring = 'outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset'

export function ToolMenu({
  touch = false,
}: {
  /** in the panel on a phone: taller rows, and choosing takes the panel's place in the history */
  touch?: boolean
}) {
  const { pathname, key, hash } = useLocation()
  const navigate = useNavigate()
  const { pinned } = usePins()
  const [query, setQuery] = useState('')
  const [place, setPlace] = useState(() => placeOf(pathname))
  // arriving somewhere brings the menu along, also at the page you are on already;
  // done while rendering, so it never paints a frame in the old place
  const [seen, setSeen] = useState(key)
  if (key !== seen) {
    setSeen(key)
    // the skip link only moves down the page
    if (!hash) setPlace(placeOf(pathname))
  }

  const root = useRef<HTMLDivElement>(null)
  const tall = touch ? 'min-h-11' : 'min-h-[30px]'
  const text = touch ? 'text-[14.5px]' : 'text-[12.5px]'

  const section = findSection(place.section)
  const groups = section ? menuGroups(section) : []
  const found = query.trim() ? rankTools(query) : []
  const foundSections = findSections(query)

  const list = useRef<HTMLDivElement>(null)
  // the best matches are at the top, wherever the list stood before
  useEffect(() => {
    if (query) list.current?.scrollTo({ top: 0 })
  }, [query])
  // folding the group above moves the one just opened, so its start is brought back
  const [opened, setOpened] = useState<{ name: string }>()
  useLayoutEffect(() => {
    if (!opened) return
    list.current
      ?.querySelector(`[data-group="${opened.name}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [opened])

  const here = placeOf(pathname).section
  const goTo = (to: string) => {
    setQuery('')
    // in the panel, the page underneath is one step back
    if (touch && to === pathname) navigate(-1)
    else navigate(to, { replace: touch })
  }
  const goInto = (id: string) => {
    setPlace(enter(id))
    setQuery('')
    focusSoon('[data-back]')
  }
  const chosen = (event: MouseEvent) => {
    setQuery('')
    if (touch && event.currentTarget.getAttribute('aria-current') === 'page') {
      event.preventDefault()
      navigate(-1)
    }
  }

  /** Up and down through whatever is listed, from the search box and back to it. */
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && query) {
      // the first Esc empties the box, and the next may close the panel
      event.preventDefault()
      setQuery('')
      root.current?.querySelector('input')?.focus()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const stops = [...(root.current?.querySelectorAll<HTMLElement>('input, [data-stop]') ?? [])]
    const at = stops.indexOf(document.activeElement as HTMLElement)
    const next = stops[at + (event.key === 'ArrowDown' ? 1 : -1)]
    if (at < 0 || !next) return
    event.preventDefault()
    next.focus()
  }

  const item = (
    tool: ToolMeta,
    options: { where?: boolean; own?: boolean; found?: boolean; kept?: number } = {},
  ) => (
    <ToolRow
      key={tool.slug}
      tool={tool}
      active={pathname === `/tools/${tool.slug}` && options.own !== false}
      where={options.where}
      // a search shows its best matches, not where you are
      reveal={!options.found}
      kept={options.kept}
      className={cn(tall, text)}
      touch={touch}
      onChoose={chosen}
    />
  )

  return (
    <div
      ref={root}
      data-menu
      onKeyDown={keys}
      onClickCapture={onlyFirstClick}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="border-b border-line p-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            // the same as choosing the first row
            if (foundSections.length) goInto(foundSections[0].id)
            else if (found.length) goTo(`/tools/${found[0].slug}`)
          }}
          placeholder={`Find among ${tools.length} tools`}
          aria-label="Find a tool"
          autoComplete="off"
          spellCheck={false}
          className={cn(
            'w-full border border-line-strong bg-well px-2 font-sans text-foreground outline-none placeholder:text-faint focus:border-primary',
            // under 16px a phone zooms in when the box is tapped
            touch ? 'h-11 text-base' : 'h-8 text-[12.5px]',
          )}
        />
      </div>

      <div
        ref={list}
        className="thin-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pb-4"
      >
        {query.trim() ? (
          <>
            <p
              role="status"
              className="px-3 pt-2.5 pb-1 font-sans text-[11.5px] break-words text-faint"
            >
              {found.length
                ? `${found.length} found${found.length > MOST_FOUND ? `, the best ${MOST_FOUND} shown` : ''}`
                : foundSections.length
                  ? 'A section'
                  : `Nothing matches “${query.trim()}”`}
            </p>
            {foundSections.map(({ id, term }) => (
              <button
                key={id}
                type="button"
                data-stop
                onClick={() => goInto(id)}
                className={cn(row, ring, tall, text, 'px-3 font-sans text-soft')}
              >
                <span className="flex-1 truncate">{term}</span>
                <span className="text-[11px] text-faint">Section</span>
              </button>
            ))}
            {found.slice(0, MOST_FOUND).map((tool) => item(tool, { where: true, found: true }))}
          </>
        ) : section ? (
          <>
            <button
              type="button"
              data-stop
              data-back
              onClick={() => {
                setPlace({})
                focusSoon(`[data-section="${section.id}"]`)
              }}
              className={cn(row, ring, tall, text, 'px-3 font-sans text-dim hover:text-foreground')}
            >
              <ArrowLeftIcon aria-hidden className="shrink-0" />
              All sections
            </button>
            <Link
              to={`/tools/section/${section.id}`}
              replace={touch}
              data-stop
              onClick={chosen}
              title={`Open the page of all ${section.term}`}
              aria-current={pathname === `/tools/section/${section.id}` ? 'page' : undefined}
              className={cn(
                ring,
                'flex items-baseline gap-2 border-y border-line-soft px-3 py-2.5 font-sans font-medium text-foreground hover:bg-accent hover:text-foreground',
                touch ? 'text-base' : 'text-[13.5px]',
              )}
            >
              <span className="flex-1">{section.label}</span>
              <span className="font-normal text-faint tabular-nums">{section.tools.length}</span>
            </Link>
            {groups.length === 1
              ? groups[0].tools.map((tool) => item(tool))
              : groups.map(({ name, tools: members }, i) => {
                  const open = place.group === name
                  const id = `menu-${touch ? 'panel' : 'rail'}-${section.id}-${i}`
                  // a borrowed tool is "here" only in its own section
                  const own = members[0].category === section.id
                  return (
                    <div key={name}>
                      <button
                        type="button"
                        data-stop
                        data-group={name}
                        aria-expanded={open}
                        aria-controls={open ? id : undefined}
                        onClick={() => {
                          setPlace({ section: section.id, group: open ? undefined : name })
                          setOpened(open ? undefined : { name })
                        }}
                        className={cn(row, ring, tall, text, 'px-3 font-sans text-soft')}
                      >
                        <CaretRightIcon
                          aria-hidden
                          className={cn(
                            'shrink-0 text-[10px] text-faint transition-transform motion-reduce:transition-none',
                            open && 'rotate-90',
                          )}
                        />
                        <span className={cn('flex-1 truncate', open && 'text-foreground')}>
                          {name}
                        </span>
                        <span className="text-faint tabular-nums">{members.length}</span>
                      </button>
                      {open && (
                        <div id={id} role="group" aria-label={name} className="pb-1.5">
                          {members.map((tool) => item(tool, { own }))}
                        </div>
                      )}
                    </div>
                  )
                })}
          </>
        ) : (
          <>
            {pinned.length > 0 && (
              <section aria-label="Pinned" className="border-b border-line-soft pb-1.5">
                <h2 className="px-3 pt-3 pb-1 font-sans text-[11.5px] text-faint">Pinned</h2>
                {pinned.map((tool, i) => item(tool, { where: true, kept: i }))}
              </section>
            )}
            <section aria-label="Sections">
              <h2 className="px-3 pt-3 pb-1 font-sans text-[11.5px] text-faint">Sections</h2>
              {sections.map(({ id, label, tools: all }) => (
                <button
                  key={id}
                  type="button"
                  data-stop
                  data-section={id}
                  onClick={() => goInto(id)}
                  className={cn(row, ring, tall, text, 'px-3 font-sans text-soft')}
                >
                  <span
                    className={cn('flex-1 truncate', id === here && 'font-medium text-foreground')}
                  >
                    {label}
                    {id === here && <span className="sr-only"> (you are here)</span>}
                  </span>
                  <span className="text-faint tabular-nums">{all.length}</span>
                  <CaretRightIcon aria-hidden className="shrink-0 text-[10px] text-faint" />
                </button>
              ))}
            </section>
            {!pinned.length && (
              <p className="px-3 pt-3 font-sans text-[11.5px] leading-relaxed text-faint">
                Pin the tools you use often, and they show here.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ToolRow({
  tool,
  active,
  where,
  reveal,
  kept,
  className,
  touch,
  onChoose,
}: {
  tool: ToolMeta
  active: boolean
  /** say which section it is in */
  where?: boolean
  /** bring it into view when it is the current one */
  reveal: boolean
  /** its place in the list of pins, where taking one away takes the row away */
  kept?: number
  className: string
  touch: boolean
  onChoose: (event: MouseEvent) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  // arriving by a link or the palette should show where you landed
  useEffect(() => {
    if (active && reveal) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active, reveal])

  return (
    <div
      ref={ref}
      className={cn(
        'group flex items-stretch border-l-2 transition-colors',
        active ? 'border-primary bg-primary/12' : 'border-transparent hover:bg-accent',
      )}
    >
      <Link
        to={`/tools/${tool.slug}`}
        replace={touch}
        aria-current={active ? 'page' : undefined}
        data-stop
        onClick={onChoose}
        title={`${tool.summary} ${tool.code}`}
        className={cn(
          ring,
          className,
          'flex min-w-0 flex-1 items-center gap-2 py-1 pl-[26px] font-sans leading-tight',
          active ? 'text-foreground hover:text-foreground' : 'text-soft hover:text-foreground',
        )}
      >
        <span className="min-w-0 flex-1">{tool.title}</span>
        {where && (
          <span className="shrink-0 text-[11px] text-faint">{categoryLabel[tool.category]}</span>
        )}
      </Link>
      <PinButton
        tool={tool}
        // the tool's own page has this button too, so a keyboard need not pass one on every row
        tabIndex={kept === undefined ? -1 : 0}
        data-pin={kept}
        onClick={() => {
          if (kept === undefined) return
          focusSoon(`[data-pin="${kept}"]`, `[data-pin="${kept - 1}"]`, '[data-section]')
        }}
        className={cn(
          'text-[13px]',
          touch
            ? 'w-11 text-base'
            : 'w-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-pressed:opacity-100 pointer-coarse:opacity-100',
        )}
      />
    </div>
  )
}
