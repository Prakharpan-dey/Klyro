import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command'
import { scoreSearch } from '@/lib/toolSearch'
import { categoryLabel, sections, toolGroups, tools } from '@/tools/registry'
import type { ToolMeta } from '@/tools/types'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Every tool once (cross-listed ones under their own section), best match first. */
function rank(query: string): ToolMeta[] {
  return tools
    .map((t) => ({
      t,
      score: scoreSearch(
        {
          title: t.title,
          section: categoryLabel[t.category],
          tags: [t.code, t.slug.replace(/-/g, ' '), categoryLabel[t.category], t.group],
          summary: t.summary,
        },
        query,
      ),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.t.code.localeCompare(b.t.code))
    .map((r) => r.t)
}

const PAGES = [
  { to: '/console', title: 'All tools', summary: 'Every tool, by section' },
  {
    to: '/privacy',
    title: 'How privacy works',
    summary: 'Exactly what is sent, and what never is',
  },
]

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate()
  const restoreTo = useRef<HTMLElement | null>(null)
  const navigated = useRef(false)
  // cmdk's own filter and sort are off: they ranked by fuzzy letters and kept
  // the section order, so "dpi" opened a PDF tool. Ranking is done here, and
  // the top result is selected so Enter always opens the best match.
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const results = useMemo(() => (query.trim() ? rank(query) : []), [query])
  const pages = useMemo(
    () =>
      query.trim()
        ? [
            ...PAGES.filter((p) => scoreSearch({ title: p.title, summary: p.summary }, query)),
            ...sections
              .filter((s) =>
                scoreSearch({ title: s.term, tags: [s.label], summary: s.blurb }, query),
              )
              .map((s) => ({ to: `/tools/section/${s.id}`, title: s.term, summary: s.blurb })),
          ]
        : [],
    [query],
  )
  const search = (value: string) => {
    setQuery(value)
    const top = value.trim() ? (rank(value)[0]?.slug ?? '') : ''
    setSelected(top ? `tool:${top}` : '')
  }

  // whatever held focus when the palette opened; Ctrl-K often fires with nothing
  // focused, and Radix then hands focus back to <body>
  useEffect(() => {
    if (open) restoreTo.current = document.activeElement as HTMLElement | null
  }, [open])

  const onOpenChangeAndReset = (next: boolean) => {
    if (!next) search('')
    onOpenChange(next)
  }

  const go = (to: string) => {
    navigated.current = true
    onOpenChange(false)
    navigate(to)
  }

  /*
   * Radix's own hook, rather than a rAF after onOpenChange: moving focus while
   * the exit animation runs leaves Presence waiting for an animationend that
   * never arrives, and the dialog stays mounted at data-state="closed".
   */
  const restoreFocus = (event: Event) => {
    event.preventDefault()
    if (navigated.current) {
      navigated.current = false
      return
    }
    const target = restoreTo.current
    if (target && target !== document.body && document.contains(target)) target.focus()
    else document.getElementById('work')?.focus()
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChangeAndReset}
      title="Command palette"
      description="Jump to a tool"
      onCloseAutoFocus={restoreFocus}
      commandProps={{ shouldFilter: false, value: selected, onValueChange: setSelected }}
      /*
       * The shared dialog is sized for a short menu: sm:max-w-sm wraps these titles
       * onto two lines and truncates the summaries to nothing. A hundred tools with a
       * one-line description each need the width, and sitting high leaves room for a
       * list deep enough to scan.
       */
      className="top-[8vh] w-[min(56rem,calc(100%-2rem))] max-w-none translate-y-0 border border-line sm:max-w-none"
    >
      <CommandInput placeholder="Search tools…" value={query} onValueChange={search} />
      <CommandList className="max-h-[min(66vh,560px)]">
        <CommandEmpty>No matching tool.</CommandEmpty>
        {query.trim() !== '' && results.length > 0 && (
          <CommandGroup heading={`Tools · ${results.length}`}>
            {results.map((t) => (
              <CommandItem
                key={t.slug}
                value={`tool:${t.slug}`}
                onSelect={() => go(`/tools/${t.slug}`)}
              >
                <span className="shrink-0 font-sans text-[13px] text-foreground sm:w-[10.5rem]">
                  {t.title}
                </span>
                <span className="hidden min-w-0 flex-1 truncate text-faint sm:block">
                  {categoryLabel[t.category]} · {t.summary}
                </span>
                <CommandShortcut className="shrink-0 whitespace-nowrap">{t.code}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {pages.length > 0 && (
          <CommandGroup heading="Go to">
            {pages.map((p) => (
              <CommandItem key={p.to} value={`page:${p.to}`} onSelect={() => go(p.to)}>
                <span className="shrink-0 font-sans text-[13px] text-foreground sm:w-[10.5rem]">
                  {p.title}
                </span>
                <span className="hidden min-w-0 flex-1 truncate text-faint sm:block">
                  {p.summary}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {/* same sections as the rail, so the two ways in agree on one taxonomy */}
        {query.trim() === '' &&
          toolGroups.map(({ section, group, tools: list }) => (
            <CommandGroup
              key={`${section.id}/${group}`}
              heading={`${group === section.label ? group : `${section.label} · ${group}`} · ${list.length}`}
            >
              {list.map((t) => (
                <CommandItem
                  key={t.slug}
                  // the section id keeps a cross-listed tool's two rows apart
                  value={`${t.slug}@${section.id}`}
                  onSelect={() => go(`/tools/${t.slug}`)}
                >
                  <span className="shrink-0 font-sans text-[13px] text-foreground sm:w-[10.5rem]">
                    {t.title}
                  </span>
                  {/* min-w-0 is what lets a long summary ellipsise instead of shoving the code off */}
                  <span className="hidden min-w-0 flex-1 truncate text-faint sm:block">
                    {t.summary}
                  </span>
                  <CommandShortcut className="shrink-0 whitespace-nowrap">{t.code}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        {query.trim() === '' && (
          <CommandGroup heading="Go to">
            <CommandItem value="page:/console" onSelect={() => go('/console')}>
              <span className="shrink-0 font-sans text-[13px] text-foreground sm:w-[10.5rem]">
                All tools
              </span>
              <span className="hidden min-w-0 flex-1 truncate text-faint sm:block">
                Every one of the {tools.length}, by section
              </span>
            </CommandItem>
            {sections.map((s) => (
              <CommandItem
                key={s.id}
                value={`${s.term} section`}
                onSelect={() => go(`/tools/section/${s.id}`)}
              >
                <span className="shrink-0 font-sans text-[13px] text-foreground sm:w-[10.5rem]">
                  {s.term}
                </span>
                <span className="hidden min-w-0 flex-1 truncate text-faint sm:block">
                  {s.blurb}
                </span>
                <CommandShortcut className="shrink-0 whitespace-nowrap">
                  {s.tools.length}
                </CommandShortcut>
              </CommandItem>
            ))}
            <CommandItem value="page:/privacy" onSelect={() => go('/privacy')}>
              <span className="shrink-0 font-sans text-[13px] text-foreground sm:w-[10.5rem]">
                How privacy works
              </span>
              <span className="hidden min-w-0 flex-1 truncate text-faint sm:block">
                Exactly what is sent, and what never is
              </span>
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  )
}
