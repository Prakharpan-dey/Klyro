import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem, SaveText } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { useDevPreview } from '@/hooks/useDevPreview'
import { cn } from '@/lib/utils'
import type { DiffPart, DiffRow } from '@/ops/dev/test/diff'
import { meta } from './meta'

/** Lines that stayed the same, shown around each change. */
const AROUND = 3
const SHOWN = 2000

/** A patch changes one file into its next version, so both sides carry one name. */
function patchNames([before, after]: [string, string]): [string, string] {
  const name = before || after || 'text.txt'
  return [`a/${name}`, `b/${name}`]
}

type Shown = DiffRow | { kind: 'gap'; lines: number }

function fold(rows: DiffRow[]): Shown[] {
  const near = new Set<number>()
  rows.forEach(({ kind }, i) => {
    if (kind === 'same') return
    for (let j = i - AROUND; j <= i + AROUND; j++) near.add(j)
  })
  const out: Shown[] = []
  rows.forEach((row, i) => {
    if (near.has(i)) return out.push(row)
    const last = out.at(-1)
    if (last?.kind === 'gap') last.lines++
    else out.push({ kind: 'gap', lines: 1 })
  })
  return out
}

function Line({
  side,
  parts,
  line,
  kind,
}: {
  side: 'left' | 'right'
  parts?: DiffPart[]
  line?: number
  kind: DiffRow['kind']
}) {
  const changed = kind !== 'same' && parts
  const sign = !changed ? ' ' : side === 'left' ? '−' : '+'
  return (
    <div
      className={cn(
        'flex min-w-0 gap-2 px-2 py-px',
        !parts && 'bg-line-soft/40',
        changed && (side === 'left' ? 'bg-destructive/12' : 'bg-local/12'),
      )}
    >
      <span className="w-9 shrink-0 text-right text-faint select-none">{line}</span>
      <span aria-hidden className="w-2 shrink-0 text-dim select-none">
        {sign}
      </span>
      <span className="min-w-0 flex-1 break-words whitespace-pre-wrap text-soft">
        {changed && <span className="sr-only">{side === 'left' ? 'Removed: ' : 'Added: '}</span>}
        {parts?.map((part, i) =>
          part.changed ? (
            <mark
              key={i}
              className={cn(
                'text-foreground',
                side === 'left' ? 'bg-destructive/40' : 'bg-local/40',
              )}
            >
              {part.text}
            </mark>
          ) : (
            part.text
          ),
        )}
      </span>
    </div>
  )
}

export default function DiffCheckerTool() {
  const [before, setBefore] = useState('')
  const [after, setAfter] = useState('')
  const [names, setNames] = useState<[string, string]>(['', ''])
  const [view, setView] = useState<'side' | 'one'>('side')
  const [ignoreSpaces, setIgnoreSpaces] = useState(false)
  const [ignoreCase, setIgnoreCase] = useState(false)
  const [all, setAll] = useState(false)

  const input = useMemo(
    () =>
      before || after
        ? { before, after, names: patchNames(names), options: { ignoreSpaces, ignoreCase } }
        : undefined,
    [before, after, names, ignoreSpaces, ignoreCase],
  )
  const { value, error, busy } = useDevPreview('diff', input)
  const made = input && value
  const rows = useMemo(() => (made ? (all ? made.rows : fold(made.rows)) : []), [made, all])
  const same = made && !made.added && !made.removed && !made.changed

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <SourceBox
              label="Before"
              value={before}
              onChange={(value) => {
                setBefore(value)
                if (!value) setNames(['', names[1]])
              }}
              onName={(name) => setNames([name, names[1]])}
              rows={9}
              placeholder="Paste the first text, or open a file"
            />
            <SourceBox
              label="After"
              value={after}
              onChange={(value) => {
                setAfter(value)
                if (!value) setNames([names[0], ''])
              }}
              onName={(name) => setNames([names[0], name])}
              rows={9}
              placeholder="Paste the second text, or open a file"
            />
          </div>
          <div className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
            <Field label="Show">
              <Segmented
                label="Show"
                value={view}
                onChange={setView}
                options={[
                  { value: 'side', label: 'Side by side' },
                  { value: 'one', label: 'One column' },
                ]}
              />
            </Field>
            <div className="flex flex-col gap-2.5">
              <SwitchRow
                id="dc-spaces"
                label="Spaces do not matter"
                checked={ignoreSpaces}
                onChange={setIgnoreSpaces}
              />
              <SwitchRow
                id="dc-case"
                label="Capitals do not matter"
                checked={ignoreCase}
                onChange={setIgnoreCase}
              />
              <SwitchRow
                id="dc-all"
                label="Show the lines that are the same too"
                checked={all}
                onChange={setAll}
              />
            </div>
          </div>
        </>
      }
      resultMeta={
        made && !same ? (
          <span role="status">
            <span className="text-local">{made.added.toLocaleString('en')} added</span> ·{' '}
            <span className="text-destructive">{made.removed.toLocaleString('en')} removed</span> ·{' '}
            {made.changed.toLocaleString('en')} changed
          </span>
        ) : undefined
      }
      footnote="Compared in this tab"
    >
      {!input ? (
        <Hint>Fill in both boxes, and what changed shows here.</Hint>
      ) : error ? (
        <Problem>{error}</Problem>
      ) : (
        made && (
          <div className={cn(busy && 'opacity-60')} aria-busy={busy} inert={busy}>
            {!same && made.note && <Notes notes={[made.note]} />}
            {same ? (
              <p role="status" className="mt-3.5 font-sans text-[13px] text-local">
                {before === after
                  ? 'The two texts are exactly the same.'
                  : (made.note ?? 'The two are the same, apart from what you chose to ignore.')}
              </p>
            ) : (
              <>
                <div
                  role="region"
                  aria-label="Differences"
                  tabIndex={0}
                  className="mt-3.5 max-h-[640px] overflow-auto border border-line-soft font-mono text-[11.5px] leading-relaxed outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {rows.slice(0, SHOWN).map((row, i) =>
                    row.kind === 'gap' ? (
                      <div key={i} className="bg-line-soft/30 px-3 py-1 text-center text-faint">
                        {row.lines.toLocaleString('en')} {row.lines === 1 ? 'line' : 'lines'} the
                        same
                      </div>
                    ) : view === 'side' ? (
                      <div key={i} className="grid grid-cols-2 divide-x divide-line-soft">
                        <Line side="left" kind={row.kind} {...row.left} />
                        <Line side="right" kind={row.kind} {...row.right} />
                      </div>
                    ) : (
                      <div key={i}>
                        {row.left && <Line side="left" kind={row.kind} {...row.left} />}
                        {row.right && row.kind !== 'same' && (
                          <Line side="right" kind={row.kind} {...row.right} />
                        )}
                      </div>
                    ),
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3 readout text-[10px] text-faint normal-case">
                  <span>
                    {rows.length > SHOWN
                      ? `The first ${SHOWN.toLocaleString('en')} lines are shown; the patch has them all`
                      : 'All the changes'}
                  </span>
                  {made.patch && (
                    <SaveText text={made.patch} name="changes.patch" type="text/x-diff">
                      SAVE AS A PATCH
                    </SaveText>
                  )}
                </div>
                {(ignoreSpaces || ignoreCase) && (
                  <Notes notes={['A patch leaves out what you chose to ignore.']} />
                )}
              </>
            )}
          </div>
        )
      )}
    </LiveLayout>
  )
}
