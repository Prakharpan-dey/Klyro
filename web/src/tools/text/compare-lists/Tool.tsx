import { useDeferredValue, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { useTextWork } from '@/hooks/useTextWork'
import { cn } from '@/lib/utils'
import { meta } from './meta'

const PARTS = [
  { key: 'onlyFirst', label: 'Only in the first' },
  { key: 'onlySecond', label: 'Only in the second' },
  { key: 'both', label: 'In both' },
  { key: 'all', label: 'All, each once' },
] as const
type Part = (typeof PARTS)[number]['key']

const said = ({ items, repeats }: { items: number; repeats: number }) =>
  `${items.toLocaleString('en')} ${items === 1 ? 'item' : 'items'}${repeats ? `, ${repeats.toLocaleString('en')} of them repeats` : ''}`

export default function CompareListsTool() {
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [ignoreCase, setIgnoreCase] = useState(true)
  const [sort, setSort] = useState(false)
  const [part, setPart] = useState<Part>('onlyFirst')
  const a = useDeferredValue(first)
  const b = useDeferredValue(second)
  const input = useMemo(
    () =>
      a.trim() || b.trim() ? { first: a, second: b, options: { ignoreCase, sort } } : undefined,
    [a, b, ignoreCase, sort],
  )
  const { value, error, busy } = useTextWork('compare', input)
  const made = input && value
  const items = made?.[part] ?? []
  const label = PARTS.find(({ key }) => key === part)!.label

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <SourceBox
              label="First list"
              value={first}
              onChange={setFirst}
              rows={9}
              prose
              placeholder={'Asha\nBen\nChen'}
            />
            <SourceBox
              label="Second list"
              value={second}
              onChange={setSecond}
              rows={9}
              prose
              placeholder={'Ben\nDev'}
            />
          </div>
          <div className="flex flex-col gap-2.5">
            <SwitchRow
              id="cl-case"
              label="Capitals do not matter"
              checked={ignoreCase}
              onChange={setIgnoreCase}
            />
            <SwitchRow id="cl-sort" label="Sort the result" checked={sort} onChange={setSort} />
          </div>
        </>
      }
      footnote="Compared in this tab"
    >
      {!input ? (
        <Hint>Paste a list into each box, one item to a line.</Hint>
      ) : error ? (
        <Problem>{error}</Problem>
      ) : (
        made && (
          <div aria-busy={busy}>
            <p role="status" className="mt-3.5 font-sans text-[12.5px] text-soft">
              First list: {said(made.first)}. Second list: {said(made.second)}.
            </p>
            <Field label="Show" className="mt-4">
              <div
                role="group"
                aria-label="Show"
                className="grid grid-cols-2 gap-1.5 lg:grid-cols-4"
              >
                {PARTS.map(({ key, label: name }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={part === key}
                    onClick={() => setPart(key)}
                    className={cn(
                      'flex flex-col items-start gap-0.5 border px-3 py-2 text-left font-sans text-[12px] outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      part === key
                        ? 'border-primary bg-primary/15 text-foreground'
                        : 'border-line-soft text-soft hover:text-foreground',
                    )}
                  >
                    <span className="font-mono text-[15px] text-foreground">
                      {made[key].length.toLocaleString('en')}
                    </span>
                    {name}
                  </button>
                ))}
              </div>
            </Field>
            {items.length ? (
              <LiveText
                text={`${items.join('\n')}\n`}
                label={label}
                name={`${part === 'all' ? 'all' : label.toLowerCase().replaceAll(' ', '-')}.txt`}
              />
            ) : (
              <Hint>None.</Hint>
            )}
          </div>
        )
      )}
    </LiveLayout>
  )
}
