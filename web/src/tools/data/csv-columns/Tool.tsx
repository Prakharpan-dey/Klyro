import { useEffect, useMemo, useState } from 'react'
import { ArrowDownIcon, ArrowUpIcon, XIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { ColumnPicker } from '@/components/tool/ColumnPicker'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTableChange } from '@/hooks/useTableChange'
import { useNewTable } from '@/hooks/useNewTable'
import { useToolFiles } from '@/hooks/useToolFiles'
import { focusSoon } from '@/lib/focusSoon'
import type { Change } from '@/ops/data/table/change'
import type { ColumnSource, NewColumn } from '@/ops/data/table/columns'
import { meta } from './meta'

/** Its own name for each line, so that focus follows a column when it moves. */
type Planned = NewColumn & { id: string }

const asIs = (column: string): Planned => ({
  id: `as-${column}`,
  name: column,
  from: { kind: 'cell', column },
})

/** Where a column came from, for the line under its name. */
function origin(from: ColumnSource, name: string): string | undefined {
  if (from.kind === 'part') return `piece ${from.part + 1} of ${from.column}`
  if (from.kind === 'join') return `${from.columns.join(' + ')}`
  return from.column === name ? undefined : `was ${from.column}`
}

export default function CsvColumnsTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  /** undefined until something is changed: every column, as it is */
  const [edited, setEdited] = useState<Planned[]>()
  const [splitting, setSplitting] = useState('')
  const [cut, setCut] = useState(' ')
  const [parts, setParts] = useState('2')
  const [joining, setJoining] = useState<string[]>([])
  const [moved, setMoved] = useState<{ id: string; by: 'up' | 'down' }>()
  const [glue, setGlue] = useState(' ')

  // an empty view asks for the columns as they are
  const change: Change = useMemo(
    () =>
      edited
        ? { kind: 'columns', plan: edited.map(({ name, from }) => ({ name, from })) }
        : { kind: 'view', options: { search: '', filters: [] } },
    [edited],
  )
  const { preview, made, run, canRun } = useTableChange({ input, job, choice, hasHeader, change })
  const columns = useMemo(() => made?.columns ?? [], [made])

  useNewTable(files, input, hasHeader, choice, () => {
    setEdited(undefined)
    setSplitting('')
    setJoining([])
  })

  const plan = edited ?? columns.map(asIs)
  const used = new Set(plan.flatMap(({ from }) => (from.kind === 'cell' ? [from.column] : [])))
  const left = columns.filter((name) => !used.has(name))

  const move = (at: number, to: number) => {
    const next = [...plan]
    const [item] = next.splice(at, 1)
    next.splice(to, 0, item)
    setEdited(next)
    setMoved({ id: item.id, by: to > at ? 'down' : 'up' })
  }

  // the line was moved in the page, which takes the focus off its button
  useEffect(() => {
    if (!moved) return
    const button = (by: string) =>
      document.querySelector<HTMLButtonElement>(`[data-move="${CSS.escape(`${by}-${moved.id}`)}"]`)
    const same = button(moved.by)
    const other = button(moved.by === 'down' ? 'up' : 'down')
    if (same && !same.disabled) same.focus()
    else other?.focus()
  }, [moved])

  const free = (name: string, taken: NewColumn[]) => {
    let own = name
    for (let n = 2; taken.some((each) => each.name === own); n++) own = `${name}_${n}`
    return own
  }

  const split = () => {
    const column = splitting || columns[0]
    const count = Number(parts)
    const at = plan.findIndex(({ from }) => from.kind === 'cell' && from.column === column)
    const rest = plan.filter((_, i) => i !== at)
    const made = Array.from({ length: count }, (_, part) => ({
      id: crypto.randomUUID(),
      name: free(`${column}_${part + 1}`, rest),
      from: { kind: 'part' as const, column, by: cut, part, parts: count },
    }))
    setEdited(rest.toSpliced(at < 0 ? rest.length : at, 0, ...made))
  }

  const join = () => {
    const isJoined = ({ from }: NewColumn) => from.kind === 'cell' && joining.includes(from.column)
    const at = plan.findIndex(isJoined)
    const rest = plan.filter((each) => !isJoined(each))
    setEdited(
      rest.toSpliced(at < 0 ? rest.length : at, 0, {
        id: crypto.randomUUID(),
        name: free(joining.join('_'), rest),
        from: { kind: 'join', columns: joining, by: glue },
      }),
    )
    setJoining([])
  }

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      needsFiles={false}
      canRun={canRun}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows instead."
      runLabel="SAVE COLUMNS"
      onRun={run}
      footnote="Your original file is not changed"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some rows, and the table shows here."
          notes={made?.notes}
        >
          {made && (
            <TablePreview
              names={made.names}
              rows={made.rows}
              total={made.total}
              label="The new table"
            />
          )}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste rows"
            placeholder={'id,full name,city\n7,Asha Rao,Pune'}
          />
          <Field
            label="Columns to save"
            aside={
              columns.length
                ? `${plan.length} of ${columns.length + plan.length - used.size}`
                : undefined
            }
          >
            {plan.length ? (
              <ol className="flex max-h-96 flex-col gap-1.5 overflow-y-auto p-px">
                {plan.map(({ id, name, from }, i) => {
                  const from_ = origin(from, name)
                  return (
                    <li key={id} className="flex items-start gap-1">
                      <div className="min-w-0 flex-1">
                        <Input
                          aria-label={`Name of column ${i + 1}`}
                          value={name}
                          onChange={(e) =>
                            setEdited(
                              plan.map((each, at) =>
                                at === i ? { ...each, name: e.target.value } : each,
                              ),
                            )
                          }
                          className="h-9 text-sm"
                        />
                        {from_ && (
                          <span className="block truncate pt-0.5 font-sans text-[12px] text-faint">
                            {from_}
                          </span>
                        )}
                      </div>
                      <Button
                        variant="outline"
                        aria-label={`Move up: ${name}`}
                        data-move={`up-${id}`}
                        disabled={i === 0}
                        onClick={() => move(i, i - 1)}
                        className="h-9 px-2"
                      >
                        <ArrowUpIcon />
                      </Button>
                      <Button
                        variant="outline"
                        aria-label={`Move down: ${name}`}
                        data-move={`down-${id}`}
                        disabled={i === plan.length - 1}
                        onClick={() => move(i, i + 1)}
                        className="h-9 px-2"
                      >
                        <ArrowDownIcon />
                      </Button>
                      <Button
                        variant="outline"
                        aria-label={`Leave out: ${name}`}
                        data-remove={i}
                        onClick={() => {
                          setEdited(plan.filter((_, at) => at !== i))
                          focusSoon(
                            `[data-remove="${i}"]`,
                            `[data-remove="${i - 1}"]`,
                            '[data-back]',
                          )
                        }}
                        className="h-9 px-2"
                      >
                        <XIcon />
                      </Button>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <p className="font-sans text-[12px] text-faint">
                {columns.length
                  ? 'None. Put one back below.'
                  : 'The columns show here once there is a table.'}
              </p>
            )}
          </Field>
          {columns.length > 0 && (
            <>
              {left.length > 0 && (
                <Field label="Left out: click to put back">
                  <div className="flex flex-wrap gap-1.5">
                    {left.map((name) => (
                      <button
                        key={name}
                        type="button"
                        aria-label={`Put back: ${name}`}
                        data-back
                        onClick={() =>
                          setEdited([...plan, { ...asIs(name), name: free(name, plan) }])
                        }
                        className="tap max-w-56 truncate border border-line-soft px-2.5 py-1.5 font-sans text-[12px] text-dim outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </Field>
              )}
              <Field label="Split a column">
                <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-1.5">
                  <SelectBox
                    label="Column to split"
                    value={splitting || columns[0]}
                    onChange={setSplitting}
                    options={columns.map((name) => ({ value: name, label: name }))}
                  />
                  <Input
                    aria-label="Split it at"
                    value={cut}
                    onChange={(e) => setCut(e.target.value)}
                    className="h-9 text-sm"
                  />
                  <SelectBox
                    label="Into how many"
                    value={parts}
                    onChange={setParts}
                    options={['2', '3', '4', '5', '6', '7', '8', '9', '10'].map((n) => ({
                      value: n,
                      label: `into ${n}`,
                    }))}
                  />
                </div>
                <Button
                  variant="outline"
                  disabled={!cut}
                  onClick={split}
                  className="h-9 self-start"
                >
                  SPLIT
                </Button>
                <p className="font-sans text-[12px] leading-relaxed text-faint">
                  The middle box is what to split at; it starts as a space. The last piece takes
                  whatever is left, so nothing is lost.
                </p>
              </Field>
              <ColumnPicker
                label="Join columns"
                columns={columns}
                picked={joining}
                onChange={setJoining}
                none="pick two or more"
              />
              {joining.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <Input
                    aria-label="Put this between them"
                    value={glue}
                    onChange={(e) => setGlue(e.target.value)}
                    className="h-9 max-w-32 text-sm"
                  />
                  <Button variant="outline" onClick={join} className="h-9">
                    JOIN THESE
                  </Button>
                </div>
              )}
              {edited && (
                <Button
                  variant="outline"
                  onClick={() => setEdited(undefined)}
                  className="h-9 self-start"
                >
                  START OVER
                </Button>
              )}
            </>
          )}
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="ce-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
          {!hasHeader && (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              The names are only for finding your way here. A file without names is saved without.
            </p>
          )}
        </>
      }
    />
  )
}
