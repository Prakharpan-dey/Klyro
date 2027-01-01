import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ArrowCounterClockwiseIcon, PlusIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Button } from '@/components/ui/button'
import { useFileJob } from '@/hooks/useFileJob'
import { readBookmarks } from '@/ops/pdf/pages/splitOutline'
import { BookmarkRow, type RowAction } from './BookmarkRow'
import { meta } from './meta'
import { saveBookmarks } from './save'
import { addRow, checkRow, editRow, endOf, movesFor, moveRow, removeRow, toRows } from './tree'
import type { Move, Row } from './tree'
import { ReadProblem } from '@/components/tool/ReadProblem'
import { useFileRead } from '@/hooks/useFileRead'

/** Drawn at a time: a manual can hold thousands, each with two fields and six buttons. */
const BATCH = 200
const UNDO_STEPS = 100

const DONE: Record<Move, string> = {
  up: 'Moved up',
  down: 'Moved down',
  in: 'Nested one level deeper',
  out: 'Moved out one level',
}

async function readRows(file: File) {
  const { pages, tree } = await readBookmarks(file)
  return { pages, rows: toRows(tree) }
}

interface Edits {
  file: File
  rows: Row[]
  /** earlier lists; `tag` lets a run of keystrokes in one field undo as one step */
  past: { rows: Row[]; tag: string }[]
}

export default function BookmarksTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const read = useFileRead(files.list, readRows).get(file)
  const [edits, setEdits] = useState<Edits | null>(null)
  const [limit, setLimit] = useState(BATCH)
  const [said, setSaid] = useState('')
  const list = useRef<HTMLOListElement>(null)
  /** where the keyboard should be once the changed list is drawn */
  const focus = useRef<{ id: number; control: string } | null>(null)

  const opened = read?.value
  const pageCount = opened?.pages ?? 0
  const mine = edits && edits.file === file ? edits : null
  const rows = mine?.rows ?? opened?.rows
  const running = job.status === 'running'

  // moving a row in the page drops focus from the button that was pressed
  useLayoutEffect(() => {
    const wanted = focus.current
    if (!wanted) return
    focus.current = null
    const row = list.current?.querySelector(`[data-row="${wanted.id}"]`)
    const pick = (control: string) =>
      row?.querySelector<HTMLElement>(`[data-control="${control}"]:not(:disabled)`)
    ;(pick(wanted.control) ?? pick('title'))?.focus()
  })

  const { reset } = job
  const change = (tag: string, edit: (rows: Row[]) => Row[]) => {
    if (!file || !opened) return
    setEdits((prev) => {
      const now = prev?.file === file ? prev : { file, rows: opened.rows, past: [] }
      const next = edit(now.rows)
      if (next === now.rows) return prev
      const past =
        now.past.at(-1)?.tag === tag
          ? now.past
          : [...now.past, { rows: now.rows, tag }].slice(-UNDO_STEPS)
      return { file, rows: next, past }
    })
    reset()
  }

  const onEdit = (id: number, value: { title?: string; page?: string }) =>
    change(`${Object.keys(value)[0]} ${id}`, (r) => editRow(r, id, value))

  const add = (after?: number) => {
    if (!rows) return
    const near = rows.findIndex((r) => r.id === after)
    const page = (near < 0 ? rows.at(-1) : rows[near])?.page.trim() || '1'
    const added = addRow(rows, { title: '', page }, after)
    const at = added.rows.findIndex((r) => r.id === added.id)
    setLimit((l) => Math.max(l, at + 1))
    focus.current = { id: added.id, control: 'title' }
    setSaid('Bookmark added. Type its title.')
    change(`add ${added.id}`, () => added.rows)
  }

  const onAction = (id: number, action: RowAction) => {
    if (!rows) return
    if (action === 'add') return add(id)
    if (action === 'delete') {
      const at = rows.findIndex((r) => r.id === id)
      const next = removeRow(rows, id)
      const near = next[at] ?? next.at(-1)
      if (near) focus.current = { id: near.id, control: 'delete' }
      setSaid('Deleted')
      return change(`delete ${id}`, () => next)
    }
    const next = moveRow(rows, id, action)
    const at = next.findIndex((r) => r.id === id)
    setLimit((l) => Math.max(l, at + 1))
    focus.current = { id, control: action }
    setSaid(DONE[action])
    change(`${action} ${id} ${next.map((r) => r.id).join()}`, () => next)
  }
  // the rows are memoised, so they are handed functions that never change
  const latest = useRef({ onAction, onEdit })
  useLayoutEffect(() => {
    latest.current = { onAction, onEdit }
  })
  const act = useCallback(
    (id: number, action: RowAction) => latest.current.onAction(id, action),
    [],
  )
  const type = useCallback(
    (id: number, value: { title?: string; page?: string }) => latest.current.onEdit(id, value),
    [],
  )

  const undo = () => {
    if (!mine?.past.length) return
    const past = mine.past.slice(0, -1)
    setEdits(past.length ? { file, rows: mine.past.at(-1)!.rows, past } : null)
    setSaid('Undone')
    reset()
  }

  const wrong =
    rows?.filter((row) => {
      const { title, page } = checkRow(row, pageCount)
      return title || page
    }) ?? []
  const showWrong = () => {
    const at = rows!.indexOf(wrong[0])
    const control = checkRow(wrong[0], pageCount).title ? 'title' : 'page'
    focus.current = { id: wrong[0].id, control }
    setLimit((l) => Math.max(l, at + 1))
    // a render even when the limit is already high enough, so the focus moves
    setSaid(`Showing the first of ${wrong.length} to fix`)
  }

  const run = () =>
    job.run(async (progress) => {
      progress(0, 1, file.name)
      const out = await saveBookmarks(file, rows!)
      progress(1, 1, 'Done')
      return [out]
    })

  const workbench = rows ? (
    <Panel
      label="C · Bookmarks"
      meta={
        <span className="text-dim">
          {rows.length} · {pageCount} page{pageCount === 1 ? '' : 's'}
        </span>
      }
    >
      <div className="mt-3.5 flex flex-wrap gap-2">
        <Button variant="outline" disabled={running} onClick={() => add()}>
          <PlusIcon data-icon="inline-start" />
          Add at the end
        </Button>
        <Button variant="outline" disabled={running || !mine?.past.length} onClick={undo}>
          <ArrowCounterClockwiseIcon data-icon="inline-start" />
          Undo
        </Button>
      </div>
      {rows.length ? (
        <ol
          ref={list}
          aria-label="Bookmarks"
          className="mt-3 flex flex-col gap-px border border-line-soft bg-line-soft"
        >
          {rows.slice(0, limit).map((row, i) => {
            const moves = movesFor(rows, i)
            return (
              <BookmarkRow
                key={row.id}
                row={row}
                pageCount={pageCount}
                moves={(Object.keys(moves) as Move[]).filter((m) => moves[m]).join(',')}
                nested={endOf(rows, i) - i - 1}
                disabled={running}
                onEdit={type}
                onAction={act}
              />
            )
          })}
        </ol>
      ) : (
        <p className="mt-3 font-sans text-[12.5px] text-faint">
          {opened?.rows.length ? 'All bookmarks deleted.' : 'This PDF has no bookmarks yet.'}
        </p>
      )}
      {rows.length > limit && (
        <Button variant="outline" className="mt-3" onClick={() => setLimit((l) => l + BATCH)}>
          Show {Math.min(BATCH, rows.length - limit)} more of {rows.length}
        </Button>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel="SAVE PDF"
      onRun={run}
      canRun={Boolean(mine) && !wrong.length}
      settings={
        <Field label="How it works">
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Type to change a title or a page number. The arrows move a bookmark up, down, out of or
            into the one above; whatever is nested in it moves along.
          </p>
          {file && !read && (
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">Reading bookmarks…</p>
          )}
          {read?.error && <ReadProblem error={read.error} />}
          {wrong.length > 0 && (
            <p role="alert" className="font-sans text-[12.5px] text-destructive">
              {wrong.length} bookmark{wrong.length === 1 ? ' needs' : 's need'} a title or a valid
              page before saving.{' '}
              <button
                type="button"
                onClick={showWrong}
                className="text-foreground underline underline-offset-4"
              >
                Show {wrong.length === 1 ? 'it' : 'the first'}
              </button>
            </p>
          )}
          {rows && (
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">
              {mine ? 'Edited' : 'Nothing changed yet'}
            </p>
          )}
        </Field>
      }
    />
  )
}
