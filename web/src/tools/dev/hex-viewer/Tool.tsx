import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Dropzone } from '@/components/console/Dropzone'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { ValueRows } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToolFiles } from '@/hooks/useToolFiles'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'
import { findBytes, readOffset, searchBytes, valuesAt } from '@/ops/dev/test/hex'
import { meta } from './meta'

const COLUMNS = 16
const PAGE = COLUMNS * 24

const hex = (n: number, width: number) => n.toString(16).toUpperCase().padStart(width, '0')

export default function HexViewerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const file = files.list[0]
  // another file starts again from the top
  return <Viewer key={files.files[0]?.id ?? 'none'} files={files} file={file} />
}

function Viewer({ files, file }: { files: ReturnType<typeof useToolFiles>; file?: File }) {
  const [start, setStart] = useState(0)
  const [picked, setPicked] = useState(0)
  const [length, setLength] = useState(1)
  const [page, setPage] = useState<{ start: number; bytes: Uint8Array }>()
  const [goto, setGoto] = useState('')
  const [query, setQuery] = useState('')
  const [as, setAs] = useState<'text' | 'hex'>('text')
  const [order, setOrder] = useState<'little' | 'big'>('little')
  const [said, setSaid] = useState<{ text: string; bad?: boolean }>()
  const searching = useRef<AbortController>(undefined)
  const searched = useRef('')
  const [busy, setBusy] = useState(false)
  const size = file?.size ?? 0

  useEffect(() => {
    if (!file) return
    let live = true
    // a few bytes more than are shown, for numbers that start on the last one
    file
      .slice(start, start + PAGE + 8)
      .arrayBuffer()
      .then(
        (buffer) => live && setPage({ start, bytes: new Uint8Array(buffer) }),
        () =>
          live &&
          setSaid({ text: 'The file could not be read. Was it moved or changed?', bad: true }),
      )
    return () => {
      live = false
    }
  }, [file, start])
  useEffect(() => () => searching.current?.abort(), [])

  const show = (at: number, long = 1) => {
    const place = Math.max(0, Math.min(at, size - 1))
    setPicked(place)
    setLength(long)
    if (place < start || place >= start + PAGE) {
      const row = Math.floor(place / COLUMNS) * COLUMNS - (long > 1 ? COLUMNS * 4 : 0)
      // the end of the file fills the page instead of leaving one row on it
      const last = Math.ceil(size / COLUMNS) * COLUMNS - PAGE
      setStart(Math.max(0, Math.min(row, last)))
    }
  }

  const jump = () => {
    try {
      const at = readOffset(goto)
      if (at >= size) throw new Error(`The file ends at ${size - 1}`)
      show(at)
      setSaid(undefined)
    } catch (err) {
      setSaid({ text: err instanceof Error ? err.message : String(err), bad: true })
    }
  }

  const search = async () => {
    if (!file) return
    searching.current?.abort()
    const control = new AbortController()
    searching.current = control
    try {
      const wanted = searchBytes(query, as)
      if (!wanted.length) throw new Error('Type something to look for first')
      setBusy(true)
      setSaid({ text: 'Searching…' })
      // the same search again goes on from the last find
      const key = `${as} ${query}`
      const from = searched.current === key ? picked + 1 : picked
      searched.current = key
      let at = await findBytes(file, wanted, from, control.signal)
      const round = at < 0 && from > 0
      if (round) at = await findBytes(file, wanted, 0, control.signal)
      if (at < 0) setSaid({ text: 'It is not in this file.', bad: true })
      else {
        show(at, wanted.length)
        setSaid({ text: `Found at ${at} (0x${hex(at, 1)})${round ? ', from the top again' : ''}.` })
      }
    } catch (err) {
      if (!control.signal.aborted) {
        setSaid({ text: err instanceof Error ? err.message : String(err), bad: true })
      }
    } finally {
      if (searching.current === control) setBusy(false)
    }
  }

  const keys = (event: KeyboardEvent) => {
    const step = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -COLUMNS,
      ArrowDown: COLUMNS,
      PageUp: -PAGE,
      PageDown: PAGE,
      Home: -picked,
      End: size,
    }[event.key]
    if (step === undefined) return
    event.preventDefault()
    show(picked + step)
  }

  const bytes = page?.bytes.subarray(0, PAGE) ?? new Uint8Array()
  const from = page?.start ?? 0
  const width = Math.max(8, (size - 1).toString(16).length)
  const at = picked - from
  const here = page && at >= 0 && at < page.bytes.length ? page.bytes.slice(at, at + 8) : undefined

  return (
    <LiveLayout
      meta={meta}
      stacked
      footnote="Read in this tab, only the part you look at"
      settings={
        <>
          {file && (
            <p className="flex flex-wrap items-baseline justify-between gap-3 font-sans text-[13px] text-foreground">
              <span className="min-w-0 break-words">
                {file.name}{' '}
                <span className="text-dim">
                  · {formatBytes(size)} · {size.toLocaleString('en')} bytes
                </span>
              </span>
              <Button variant="outline" size="sm" onClick={files.clear}>
                CLOSE
              </Button>
            </p>
          )}
          {!file && (
            <Dropzone
              onFiles={files.add}
              accept={meta.accept}
              multiple={false}
              hint="Any file, of any size."
            />
          )}
          {size > 0 && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Field label="Search for" htmlFor="hv-search">
                <form
                  className="flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void search()
                  }}
                >
                  <Input
                    id="hv-search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={as === 'text' ? 'PNG' : '89 50 4E 47'}
                    spellCheck={false}
                    className="h-9 font-mono text-sm"
                  />
                  <Button type="submit" variant="outline" className="h-9">
                    FIND NEXT
                  </Button>
                  {busy && (
                    <Button
                      variant="outline"
                      className="h-9"
                      onClick={() => {
                        searching.current?.abort()
                        setBusy(false)
                        setSaid({ text: 'Stopped.' })
                      }}
                    >
                      STOP
                    </Button>
                  )}
                </form>
                <Segmented
                  label="Search for"
                  value={as}
                  onChange={setAs}
                  options={[
                    { value: 'text', label: 'Text' },
                    { value: 'hex', label: 'Hex bytes' },
                  ]}
                />
              </Field>
              <Field label="Go to" htmlFor="hv-goto">
                <form
                  className="flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault()
                    jump()
                  }}
                >
                  <Input
                    id="hv-goto"
                    value={goto}
                    onChange={(e) => setGoto(e.target.value)}
                    placeholder="1024 or 0x400"
                    spellCheck={false}
                    className="h-9 font-mono text-sm"
                  />
                  <Button type="submit" variant="outline" className="h-9">
                    GO
                  </Button>
                </form>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      ['First', 0],
                      ['Back', start - PAGE],
                      ['Next', start + PAGE],
                      ['Last', Math.ceil(size / COLUMNS) * COLUMNS - PAGE],
                    ] as const
                  ).map(([label, to]) => (
                    <Button
                      key={label}
                      variant="outline"
                      size="sm"
                      disabled={
                        label === 'First' || label === 'Back' ? start === 0 : start + PAGE >= size
                      }
                      onClick={() => {
                        const place = Math.max(0, to)
                        setStart(place)
                        setPicked(place)
                        setLength(1)
                      }}
                    >
                      {label.toUpperCase()}
                    </Button>
                  ))}
                </div>
              </Field>
            </div>
          )}
          {said && (
            <p
              role="status"
              className={cn('font-sans text-[12.5px]', said.bad ? 'text-destructive' : 'text-soft')}
            >
              {said.text}
            </p>
          )}
        </>
      }
      resultLabel="B · Bytes"
      below={
        here && (
          <Panel
            label={`C · From byte ${picked.toLocaleString('en')} (0x${hex(picked, 1)})`}
            tone="deep"
          >
            <Field label="Smallest byte" className="mt-3.5 max-w-sm">
              <Segmented
                label="Smallest byte"
                value={order}
                onChange={setOrder}
                options={[
                  { value: 'little', label: 'First (little)' },
                  { value: 'big', label: 'Last (big)' },
                ]}
              />
            </Field>
            <ValueRows
              label="The bytes from here as numbers"
              rows={valuesAt(here, order === 'little').map(({ name, value }) => ({
                label: name,
                value,
              }))}
            />
          </Panel>
        )
      }
    >
      {!file ? (
        <Hint>Open a file, and its bytes show here.</Hint>
      ) : !size ? (
        <Problem>This file is empty: there is not one byte in it.</Problem>
      ) : (
        <div
          role="grid"
          aria-label="Bytes. Arrow keys move, Page Up and Page Down turn the page"
          aria-activedescendant={`hv-${picked}`}
          tabIndex={0}
          onKeyDown={keys}
          className="mt-3.5 overflow-x-auto border border-line-soft p-2 font-mono text-[12px] leading-[1.7] outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {Array.from({ length: Math.ceil(bytes.length / COLUMNS) }, (_, r) => {
            const row = bytes.subarray(r * COLUMNS, (r + 1) * COLUMNS)
            const first = from + r * COLUMNS
            const cell = (byte: number, i: number, letter: boolean) => {
              const place = first + i
              const on = place >= picked && place < picked + length
              return (
                <span
                  key={i}
                  id={letter ? undefined : `hv-${place}`}
                  role={letter ? undefined : 'gridcell'}
                  aria-selected={letter ? undefined : on}
                  aria-hidden={letter || undefined}
                  onClick={() => {
                    setPicked(place)
                    setLength(1)
                  }}
                  className={cn(
                    'cursor-pointer',
                    letter ? 'w-[1ch] text-center' : 'w-[2ch]',
                    !letter && i === 8 && 'ml-2',
                    on
                      ? 'bg-primary text-primary-foreground'
                      : byte === 0
                        ? 'text-faint'
                        : 'text-soft hover:text-foreground',
                  )}
                >
                  {letter
                    ? byte > 32 && byte < 127
                      ? String.fromCharCode(byte)
                      : '·'
                    : hex(byte, 2)}
                </span>
              )
            }
            return (
              <div key={first} role="row" className="flex w-max gap-4">
                <span role="rowheader" className="text-dim">
                  {hex(first, width)}
                </span>
                <span role="presentation" className="flex w-[calc(47ch+0.5rem)] gap-[1ch]">
                  {Array.from(row, (byte, i) => cell(byte, i, false))}
                </span>
                <span role="presentation" className="flex">
                  {Array.from(row, (byte, i) => cell(byte, i, true))}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </LiveLayout>
  )
}
