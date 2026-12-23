import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint } from '@/components/tool/LiveText'
import { Input } from '@/components/ui/input'
import { findStatus, STATUS_GROUPS } from '@/ops/dev/web/statusCodes'
import { meta } from './meta'

const TONES: Record<number, string> = {
  1: 'text-dim',
  2: 'text-local',
  3: 'text-primary',
  4: 'text-egress',
  5: 'text-destructive',
}

export default function HttpStatusTool() {
  const [query, setQuery] = useState('')
  const [only, setOnly] = useState<'all' | '1' | '2' | '3' | '4' | '5'>('all')
  const found = useMemo(
    () => findStatus(query).filter(({ code }) => only === 'all' || String(code)[0] === only),
    [query, only],
  )
  const groups = Object.entries(STATUS_GROUPS)
    .map(([first, name]) => ({
      first: Number(first),
      name,
      codes: found.filter(({ code }) => Math.floor(code / 100) === Number(first)),
    }))
    .filter(({ codes }) => codes.length)

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Field label="Search" htmlFor="hs-search">
            <Input
              id="hs-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="404, timeout or redirect"
              className="h-10 text-sm"
            />
          </Field>
          <Field label="Kind">
            <Segmented
              label="Kind"
              value={only}
              onChange={setOnly}
              options={[
                { value: 'all', label: 'All' },
                ...(['1', '2', '3', '4', '5'] as const).map((n) => ({
                  value: n,
                  label: `${n}xx`,
                })),
              ]}
              className="[&_button]:normal-case"
            />
          </Field>
        </div>
      }
      resultLabel="B · Codes"
      resultMeta={
        <span role="status" className="text-dim">
          {found.length}
        </span>
      }
      footnote="The list is part of this page"
    >
      {!groups.length && <Hint>No code fits. Try a number, or a word such as sign in.</Hint>}
      {groups.map(({ first, name, codes }) => (
        <section key={first} className="mt-5">
          <h2 className="label">
            {first}xx · {name}
          </h2>
          <dl className="mt-2 border border-line-soft">
            {codes.map(({ code, name: title, text, own }) => (
              <div
                key={code}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 border-b border-line-soft px-3 py-2.5 last:border-0"
              >
                <dt className={`font-mono text-[15px] font-medium ${TONES[first]}`}>{code}</dt>
                <dd className="min-w-0 font-sans">
                  <span className="text-[13px] text-foreground">{title}</span>
                  {own && <span className="ml-2 text-[11px] text-dim">{own} only</span>}
                  <span className="block text-[12.5px] text-soft">{text}</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </LiveLayout>
  )
}
