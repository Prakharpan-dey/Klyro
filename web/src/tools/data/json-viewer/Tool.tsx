import { useEffect, useState } from 'react'
import { DataPreview } from '@/components/tool/DataPreview'
import { CopyButton } from '@/components/tool/CopyButton'
import { JsonMistake } from '@/components/tool/JsonMistake'
import { PasteField } from '@/components/tool/PasteField'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useJsonTree } from '@/hooks/useJsonTree'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { focusSoon } from '@/lib/focusSoon'
import type { JobResult } from '@/ops/data/jobs'
import { meta } from './meta'
import { Inside } from './Tree'

/** How long typing has to pause before anything is looked up. */
const PAUSE_MS = 250

type Ask = NonNullable<ReturnType<typeof useJsonTree>>

export default function JsonViewerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.json')
  const file = input.sources[0]
  const ask = useJsonTree(file)

  const [state, setState] = useState<{
    file?: File
    /** how many values the outermost one holds, once the file is read */
    size?: number
    single?: boolean
    problem?: string
    note?: string
    selected?: number[]
  }>({})
  // everything known belongs to one file, and goes with it
  const now = state.file === file ? state : {}

  useEffect(() => {
    if (!ask || !file) return
    let live = true
    const timer = setTimeout(() => {
      ask('treeRoot', {}).then(
        ({ size, holds, note }) =>
          live && setState({ file, size, note, single: !holds, selected: holds ? undefined : [] }),
        (err: Error) => live && setState({ file, problem: err.message }),
      )
    }, PAUSE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [ask, file])

  const { selected, problem, size } = now
  const read = size !== undefined
  useStaleReset(job, [file, selected ?? null])

  const run = () =>
    job.run(async (progress) => {
      progress(0, 1, 'Writing')
      return ask!('treeSave', { at: selected ?? [] })
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      needsFiles={false}
      canRun={read && !problem}
      intakeHint="A .json or .jsonl file. Or paste the JSON instead."
      runLabel={selected?.length ? 'SAVE WHAT IS SELECTED' : 'SAVE ALL OF IT'}
      onRun={run}
      footnote="Read in this tab, and kept open only while you look at it"
      workbench={
        <DataPreview
          input={input}
          problem={input.error ?? problem}
          help={problem && input.head && <JsonMistake text={input.head.text} message={problem} />}
          busy={Boolean(file) && !read && !problem}
          empty="Add a file or paste some JSON, and you can look around in it here."
          notes={now.note ? [now.note] : []}
        >
          {ask && read && (
            <div className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="min-w-0">
                <Search
                  key={file.name + file.lastModified}
                  ask={ask}
                  onSelect={(at) => setState({ ...now, file, selected: at })}
                />
                <div
                  role="region"
                  aria-label="The tree"
                  className="mt-3 max-h-[560px] overflow-auto border border-line-soft p-2"
                >
                  {size ? (
                    <Inside
                      ask={ask}
                      at={[]}
                      size={size}
                      selected={selected}
                      onSelect={(at) => setState({ ...now, file, selected: at })}
                      onError={(message) => setState({ ...now, file, problem: message })}
                    />
                  ) : (
                    <p className="p-2 font-sans text-[12.5px] text-faint">
                      {now.single ? 'This is a single value.' : 'There is nothing inside.'}
                    </p>
                  )}
                </div>
              </div>
              <div className="min-w-0">
                {selected ? (
                  <Detail
                    ask={ask}
                    at={selected}
                    onClear={
                      now.single
                        ? undefined
                        : () => {
                            setState({ ...now, file, selected: undefined })
                            focusSoon('[aria-label="The tree"] [aria-pressed]')
                          }
                    }
                  />
                ) : (
                  <p className="font-sans text-[12.5px] text-faint">
                    Select anything in the tree to see it in full, and to copy it or the path to it.
                  </p>
                )}
              </div>
            </div>
          )}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste JSON"
            placeholder={'{"user": {"name": "Asha", "tags": ["a", "b"]}}'}
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            The arrows unfold one level at a time. The number in brackets is how many values are
            inside.
          </p>
        </>
      }
    />
  )
}

/** One value in full, with the path to it. */
function Detail({ ask, at, onClear }: { ask: Ask; at: number[]; onClear?: () => void }) {
  const [shown, setShown] = useState<JobResult<'treeValue'>>()
  const place = at.join('.')

  useEffect(() => {
    let live = true
    ask('treeValue', { at }).then(
      (value) => live && setShown(value),
      () => {},
    )
    return () => {
      live = false
    }
    // `at` is a new list each time but the same place
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, place])

  if (!shown) return null
  return (
    <div>
      {shown.path && (
        <div className="flex items-center gap-2 border border-line-soft px-3 py-1.5">
          <code className="min-w-0 flex-1 font-mono text-[12px] break-all text-foreground">
            {shown.path}
          </code>
          <CopyButton value={shown.path} label="the path" className="readout text-[10px]">
            COPY PATH
          </CopyButton>
        </div>
      )}
      <TextPreview text={shown.text} partial={shown.partial} label="the value" />
      {onClear && (
        <Button variant="outline" onClick={onClear} className="mt-3 h-9">
          SELECT NOTHING
        </Button>
      )}
    </div>
  )
}

function Search({ ask, onSelect }: { ask: Ask; onSelect: (at: number[]) => void }) {
  const [text, setText] = useState('')
  const [found, setFound] = useState<{ text: string } & JobResult<'treeSearch'>>()
  const wanted = text.trim()

  useEffect(() => {
    if (!wanted) return
    let live = true
    const timer = setTimeout(() => {
      ask('treeSearch', { text: wanted }).then(
        (result) => live && setFound({ ...result, text: wanted }),
        () => {},
      )
    }, PAUSE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [ask, wanted])

  const current = wanted && found?.text === wanted ? found : undefined
  return (
    <div>
      <Input
        type="search"
        aria-label="Search keys and values"
        placeholder="Search keys and values"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-9 text-sm"
      />
      {current && (
        <div className="mt-2 border border-line-soft">
          <p role="status" className="px-3 py-1.5 font-sans text-[12px] text-local">
            {current.total
              ? `${current.total.toLocaleString('en')} found${current.total > current.hits.length ? `, the first ${current.hits.length} shown` : ''}`
              : 'Nothing found'}
          </p>
          {current.hits.length > 0 && (
            <ul className="max-h-56 overflow-y-auto border-t border-line-soft">
              {current.hits.map((hit) => (
                <li key={hit.at.join('.')}>
                  <button
                    type="button"
                    onClick={() => onSelect(hit.at)}
                    className="w-full truncate px-3 py-1.5 text-left font-mono text-[12px] outline-none hover:bg-raised focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <span className="text-primary">{hit.path}</span>
                    {hit.text && <span className="text-dim"> {hit.text}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
