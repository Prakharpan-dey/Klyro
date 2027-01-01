import { useState } from 'react'
import { searchTool } from '@/lib/toolSearch'
import { Link, NavLink, useParams } from 'react-router'
import { PAGE_SEO, sectionSeo } from '@/lib/seo'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { Dropzone } from '@/components/console/Dropzone'
import { describeMeta } from '@/components/console/describeMeta'
import { FileRow } from '@/components/console/FileRow'
import { Panel, ReadoutRow } from '@/components/console/Panel'
import { useTelemetry } from '@/hooks/useTelemetry'
import { useWorkspace } from '@/workspace/useWorkspace'
import { matchesAccept } from '@/lib/fileMeta'
import { cn } from '@/lib/utils'
import { categoryLabel, findSection, sections, tools, type Section } from '@/tools/registry'
import type { ToolMeta } from '@/tools/types'
import { NotFound } from './NotFound'

/**
 * Every tool on one page.
 *
 * Files dropped on the landing page arrive here staged, and the list narrows to
 * the tools that can take them, so "I have three PDFs" becomes a short list
 * instead of a hundred names. Opening a tool carries the staged files in with it.
 *
 * The same page, scoped to one section, is that section's own page
 * (/tools/section/audio): one list to keep right instead of two.
 */

function matches(tool: ToolMeta, query: string): boolean {
  return searchTool(tool, categoryLabel[tool.category], query) > 0
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function ToolTile({ tool }: { tool: ToolMeta }) {
  return (
    <Link
      to={`/tools/${tool.slug}`}
      className="group flex flex-col gap-1.5 border border-line-soft bg-well px-3.5 py-3 transition-colors hover:border-primary hover:bg-primary/8 focus-visible:border-primary focus-visible:outline-none"
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-sans text-[13.5px] leading-tight font-medium text-foreground">
          {tool.title}
        </span>
        <span className="readout shrink-0 text-faint group-hover:text-primary">{tool.code}</span>
      </span>
      <span className="font-sans text-[12px] leading-snug text-soft">{tool.summary}</span>
    </Link>
  )
}

function SectionChips({ current }: { current?: Section }) {
  const chip = (active: boolean) =>
    cn(
      'tap inline-flex items-center readout border px-2.5 py-1.5 transition-colors',
      active
        ? 'border-primary bg-primary/12 text-foreground'
        : 'border-line-soft text-dim hover:border-line-strong hover:text-foreground',
    )
  return (
    <nav aria-label="Tool sections" className="mt-5 flex flex-wrap gap-1.5">
      <Link to="/console" className={chip(!current)} aria-current={current ? undefined : 'page'}>
        All · {tools.length}
      </Link>
      {sections.map((s) => (
        <NavLink key={s.id} to={`/tools/section/${s.id}`} className={chip(s.id === current?.id)}>
          {s.label} · {s.tools.length}
        </NavLink>
      ))}
    </nav>
  )
}

function DirectoryPanel({ section }: { section?: Section }) {
  const { files } = useWorkspace()
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)

  const q = query.trim().toLowerCase()
  const fitting = (tool: ToolMeta) => files.some((f) => matchesAccept(f.file, tool.accept))
  const narrowed = files.length > 0 && !showAll
  const keep = (tool: ToolMeta) => (!q || matches(tool, q)) && (!narrowed || fitting(tool))

  const scope = section ? [section] : sections
  const pool = section ? section.tools : tools
  const shownSections = scope
    .map((s) => ({
      ...s,
      groups: s.groups
        .map((g) => ({ ...g, tools: g.tools.filter(keep) }))
        .filter((g) => g.tools.length > 0),
    }))
    .filter((s) => s.groups.length > 0)
  // a section's own page has no headline between its name and its groups
  const GroupHeading = section ? 'h2' : 'h3'
  // a tool listed in two sections is still one tool
  const shown = new Set(shownSections.flatMap((s) => s.groups.flatMap((g) => g.tools))).size

  return (
    <Panel
      label="A · Tools"
      tone="deep"
      className="px-6 py-[26px]"
      meta={
        <span className="text-primary">
          {shown === pool.length ? pool.length : `${shown} of ${pool.length}`}
        </span>
      }
    >
      <h1 className="mt-4 font-sans text-[30px] leading-[1.06] font-medium tracking-[-0.035em] text-foreground sm:text-[38px]">
        {section ? section.term : 'All tools'}
      </h1>
      <p className="mt-3.5 max-w-[52ch] font-sans text-[14.5px] leading-relaxed text-pretty text-soft">
        {section
          ? `${section.blurb} ${plural(section.tools.length, 'tool')}, each running in this tab. Nothing you give them is sent anywhere.`
          : `${tools.length} tools for PDFs, images, video, audio, data, code and files. Each one runs in this tab, and nothing you give it is sent anywhere.`}
      </p>

      <SectionChips current={section} />

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={
          section
            ? `Search ${section.label.toLowerCase()} tools…`
            : 'Search: compress, merge, heic, sign…'
        }
        aria-label="Search tools"
        className="mt-5 h-11 w-full border border-primary bg-sunken px-3.5 font-mono text-[13px] text-foreground shadow-[0_0_0_3px_rgba(77,184,255,.1)] outline-none placeholder:text-faint focus:shadow-[0_0_0_3px_rgba(77,184,255,.25)]"
      />

      {files.length > 0 && (
        <p role="status" className="mt-3 font-sans text-[12.5px] leading-relaxed text-faint">
          {narrowed
            ? `Showing the tools that take your ${plural(files.length, 'staged file')} · `
            : `Showing every tool · `}
          <button
            type="button"
            onClick={() => setShowAll((all) => !all)}
            className="reach text-primary underline-offset-2 hover:underline"
          >
            {narrowed ? 'show all' : 'only ones that fit'}
          </button>
        </p>
      )}

      {shownSections.length ? (
        <div className="mt-6 flex flex-col gap-9">
          {shownSections.map((s) => (
            <section key={s.id} aria-label={s.label} className="flex flex-col gap-5">
              {!section && (
                <h2 className="flex items-baseline gap-2 border-b border-line-soft pb-2 font-sans text-[17px] font-medium tracking-[-0.01em] text-foreground">
                  <Link to={`/tools/section/${s.id}`} className="reach hover:text-primary">
                    {s.label}
                  </Link>
                  <span className="readout text-faint">
                    {s.groups.reduce((n, g) => n + g.tools.length, 0)}
                  </span>
                </h2>
              )}
              {s.groups.map((g) => (
                <div key={g.group}>
                  {/* a section with one heading named after itself needs no second label */}
                  {(s.groups.length > 1 || g.group !== s.label) && (
                    <GroupHeading className="label">
                      {g.group} <span className="readout text-faint">{g.tools.length}</span>
                    </GroupHeading>
                  )}
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3">
                    {g.tools.map((tool) => (
                      <ToolTile key={tool.slug} tool={tool} />
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-6 font-sans text-[13px] text-faint">
          Nothing matches “{query.trim()}”{narrowed ? ' among the tools that take your files' : ''}.
        </p>
      )}
    </Panel>
  )
}

function IntakePanel() {
  const { files, add, remove, clear } = useWorkspace()
  return (
    <Panel
      label="B · Intake"
      className="flex flex-col"
      meta={
        files.length ? (
          <button type="button" onClick={clear} className="reach text-local hover:text-foreground">
            {files.length} staged · clear
          </button>
        ) : (
          <span className="text-dim">Empty</span>
        )
      }
    >
      {files.length > 0 && (
        <div className="mt-3.5 flex max-h-[380px] flex-col gap-[7px] overflow-y-auto">
          {files.map((f) => (
            <FileRow
              key={f.id}
              file={f.file}
              detail={describeMeta(f.meta, f.file.size)}
              onRemove={() => remove(f.id)}
            />
          ))}
        </div>
      )}
      <Dropzone
        onFiles={add}
        className="mt-[11px]"
        hint="Drop files to see which tools take them. They stay in this tab's memory."
      />
    </Panel>
  )
}

function TelemetryPanel() {
  const { pool, online, offOrigin } = useTelemetry()
  return (
    <Panel label="C · Telemetry">
      <div className="mt-4 readout leading-loose text-faint">
        <ReadoutRow
          label="Workers"
          value={
            pool.mode === 'workers'
              ? `${pool.size} · ${pool.busy} busy`
              : `Main thread · ${pool.busy} busy`
          }
        />
        <ReadoutRow
          label="Network"
          value={online ? 'Online' : 'Offline'}
          className={online ? '' : 'text-egress'}
        />
        <ReadoutRow label="File uploads" value="None" className="text-local" />
        <ReadoutRow
          label="Off-origin req"
          value={offOrigin}
          className={offOrigin ? 'text-egress' : 'text-local'}
        />
      </div>
    </Panel>
  )
}

function Directory({ section }: { section?: Section }) {
  useDocumentMeta(section ? sectionSeo(section) : PAGE_SEO['/console'])

  return (
    <div className="grid grid-cols-1 items-start gap-3.5 xl:grid-cols-[minmax(0,1fr)_300px]">
      {/* keyed so moving between sections starts with a clean search box */}
      <DirectoryPanel key={section?.id ?? 'all'} section={section} />
      {/* its own column, so the long tool list cannot stretch the rows beside it */}
      <div className="flex flex-col gap-3.5 xl:sticky xl:top-3.5">
        <IntakePanel />
        <TelemetryPanel />
      </div>
    </div>
  )
}

export function Home() {
  return <Directory />
}

export function SectionPage() {
  const section = findSection(useParams().section)
  // the hook inside Directory must not run for a section that does not exist
  if (!section) return <NotFound />
  return <Directory key={section.id} section={section} />
}
