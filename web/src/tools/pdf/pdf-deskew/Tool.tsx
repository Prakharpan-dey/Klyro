import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { PagePreview } from '@/components/tool/PagePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { formatPageList } from '@/lib/pageRange'
import { useFileJob } from '@/hooks/useFileJob'
import { keepGood } from '@/ops/batch'
import { MAX_TURN, needsTurn, straightenPdf } from '@/ops/pdf/optimise/deskew'
import type { OutputFile } from '@/ops/types'
import { meta } from './meta'
import { useSkew } from './useSkew'

const degrees = (turn: number) =>
  turn === 0 ? '0°' : `${Math.abs(turn).toFixed(2)}° ${turn > 0 ? 'right' : 'left'}`

/** Level lines to judge the page against. */
const GRID = (
  <div
    className="size-full opacity-25"
    style={{
      backgroundImage: 'linear-gradient(to bottom, #2563eb 1px, transparent 1px)',
      backgroundSize: '100% 5%',
    }}
  />
)

export default function DeskewTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [chosen, setChosen] = useState<string>()
  const [turned, setTurned] = useState(0)
  const [stopped, setStopped] = useState<File>()
  // angles set by hand, per file and page
  const [byHand, setByHand] = useState<ReadonlyMap<File, Record<number, number>>>(new Map())
  // what is being typed, since "-" on its way to "-2" is not a number yet
  const [draft, setDraft] = useState<string>()
  const [dpi, setDpi] = useState<'150' | '200' | '300'>('200')

  useStaleReset(job, [byHand, dpi])
  const current = files.files.find((f) => f.id === chosen) ?? files.files[0]
  const file = current?.file
  // stopping one long file says nothing about the next
  const paused = Boolean(file) && stopped === file
  const { found, measure } = useSkew(file, paused || job.status === 'running')

  const known = file ? found.get(file) : undefined
  const total = current?.meta?.pages ?? known?.total ?? 0
  const page = Math.min(turned, Math.max(0, total - 1))
  const measured = Object.keys(known?.pages ?? {}).length
  const measuring = Boolean(file) && !known?.error && (!total || measured < total)
  const manual = (file && byHand.get(file)) ?? {}
  const pageSkew = known?.pages[page]
  const turn = manual[page] ?? pageSkew?.turn ?? 0

  const setTurn = (value: number | undefined) => {
    if (!file) return
    setByHand((all) => {
      const next = { ...all.get(file) }
      if (value === undefined) delete next[page]
      else next[page] = Math.min(MAX_TURN, Math.max(-MAX_TURN, value))
      return new Map(all).set(file, next)
    })
  }

  const indices = Object.keys({ ...known?.pages, ...manual }).map(Number)
  const tilted = indices.filter((i) => needsTurn(manual[i] ?? known?.pages[i]?.turn ?? 0))
  const unsure = indices.filter((i) => known?.pages[i]?.sure === false && manual[i] === undefined)
  const losesText = tilted.filter((i) => known?.pages[i]?.hasText)

  const run = () =>
    job.run(async (progress, signal) => {
      const results: PromiseSettledResult<OutputFile>[] = []
      const count = files.list.length
      for (const [i, item] of files.list.entries()) {
        signal.throwIfAborted()
        const at = (share: number, label: string) =>
          progress(i + Math.min(0.99, share), count, count > 1 ? `${item.name} · ${label}` : label)
        try {
          const pages = await measure(item, signal, (done, of, label) =>
            at((done / of) * 0.4, label),
          )
          const own = byHand.get(item) ?? {}
          const turns = pages.map((p, index) => own[index] ?? p.turn)
          const value = await straightenPdf(
            item,
            { turns, dpi: Number(dpi) },
            (done, of, label) => at(0.4 + (done / of) * 0.6, label),
            signal,
          )
          const flat = pages.flatMap((p, index) =>
            p.hasText && needsTurn(turns[index]) ? [index] : [],
          )
          const blank = pages.flatMap((p, index) =>
            !p.sure && own[index] === undefined ? [index] : [],
          )
          const warning = [
            value.warning,
            flat.length &&
              `Text on page${flat.length === 1 ? '' : 's'} ${formatPageList(flat)} can no longer be selected.`,
            blank.length &&
              `No clear lines of text on page${blank.length === 1 ? '' : 's'} ${formatPageList(blank)}, so ${blank.length === 1 ? 'it was' : 'they were'} left as ${blank.length === 1 ? 'it is' : 'they are'}.`,
          ].filter(Boolean)
          results.push({
            status: 'fulfilled',
            value: { ...value, warning: warning.length ? warning.join(' ') : undefined },
          })
        } catch (reason) {
          signal.throwIfAborted()
          results.push({ status: 'rejected', reason })
        }
      }
      progress(count, count, 'Done')
      return keepGood(files.list, results)
    })

  const state = known?.error
    ? known.error
    : measuring
      ? `${paused ? 'Stopped after' : 'Measured'} ${measured} of ${total || '…'} pages`
      : `${tilted.length} of ${total} pages will be straightened`

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      workbench={
        file ? (
          <PagePreview
            file={file}
            page={page}
            onPageChange={setTurned}
            pageStyle={needsTurn(turn) ? { transform: `rotate(${turn}deg)` } : undefined}
            overlay={GRID}
            meta={
              pageSkew || manual[page] !== undefined
                ? needsTurn(turn)
                  ? `Turned ${degrees(turn)}`
                  : pageSkew?.sure === false
                    ? 'No clear lines found · left as it is'
                    : 'Already straight'
                : paused
                  ? 'Not measured'
                  : 'Measuring…'
            }
            hint="The blue lines are level"
          />
        ) : undefined
      }
      runLabel="STRAIGHTEN"
      onRun={run}
      footnote="Straightened pages become pictures; straight pages are copied through untouched"
      settings={
        <>
          {files.files.length > 1 && (
            <Field label="File on show" htmlFor="deskew-file">
              <select
                id="deskew-file"
                value={current?.id}
                onChange={(e) => {
                  setChosen(e.target.value)
                  setTurned(0)
                }}
                className="h-10 w-full border border-input bg-transparent px-2 text-sm"
              >
                {files.files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.file.name}
                  </option>
                ))}
              </select>
              <p className="font-sans text-[12.5px] leading-relaxed text-faint">
                The other files are measured when you run it
              </p>
            </Field>
          )}

          {file && (
            <Field label={`Page ${page + 1} turn`} htmlFor="deskew-turn" aside={degrees(turn)}>
              <Slider
                min={-MAX_TURN}
                max={MAX_TURN}
                step={0.05}
                value={[turn]}
                onValueChange={([v]) => setTurn(Math.round(v * 100) / 100)}
                aria-label={`Turn page ${page + 1}, in degrees`}
              />
              <div className="flex items-center gap-2">
                <Input
                  id="deskew-turn"
                  type="number"
                  min={-MAX_TURN}
                  max={MAX_TURN}
                  step={0.1}
                  value={draft ?? turn}
                  onBlur={() => setDraft(undefined)}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    const value = e.target.valueAsNumber
                    if (Number.isFinite(value)) setTurn(value)
                  }}
                  className="h-9 w-24 text-sm"
                />
                <Button
                  variant="outline"
                  onClick={() => setTurn(undefined)}
                  disabled={manual[page] === undefined}
                  className="h-9 px-3 text-[12px] tracking-[0.02em]"
                >
                  USE MEASURED
                </Button>
              </div>
              <p className="font-sans text-[12.5px] leading-relaxed text-faint">
                Minus turns it left. Under 0.15° a page is left alone.
              </p>
            </Field>
          )}

          <Field label="Picture quality" aside={`${dpi} dpi`}>
            <Segmented
              label="DPI of straightened pages"
              value={dpi}
              onChange={setDpi}
              options={[
                { value: '150', label: '150' },
                { value: '200', label: '200' },
                { value: '300', label: '300' },
              ]}
            />
          </Field>

          {file && (
            <div className="flex flex-col gap-1.5" role="status">
              <div className="flex items-center justify-between gap-3">
                <p className={`readout ${known?.error ? 'text-destructive' : 'text-local'}`}>
                  {state}
                </p>
                {measuring && job.status !== 'running' && (
                  <Button
                    variant="outline"
                    onClick={() => setStopped(paused ? undefined : file)}
                    className="h-auto px-3 py-1.5 text-[12px] tracking-[0.02em]"
                  >
                    {paused ? 'MEASURE' : 'STOP'}
                  </Button>
                )}
              </div>
              {tilted.length > 0 && (
                <p className="font-sans text-[12.5px] leading-relaxed text-dim">
                  Tilted: {formatPageList(tilted)}
                </p>
              )}
              {unsure.length > 0 && (
                <p className="font-sans text-[12.5px] leading-relaxed text-dim">
                  No clear lines of text, left at 0°: {formatPageList(unsure)}
                </p>
              )}
              {losesText.length > 0 && (
                <p className="font-sans text-[12.5px] leading-relaxed text-egress">
                  Text can be selected now on {formatPageList(losesText)}; after straightening it
                  cannot
                </p>
              )}
            </div>
          )}
        </>
      }
    />
  )
}
