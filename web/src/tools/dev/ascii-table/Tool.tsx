import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint } from '@/components/tool/LiveText'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { findAscii } from '@/ops/dev/system/ascii'
import { meta } from './meta'

const NAMES = ['Dec', 'Hex', 'Oct', 'Binary', 'Character', 'What it is', 'HTML', 'In code', 'Keys']

export default function AsciiTableTool() {
  const [query, setQuery] = useState('')
  const found = useMemo(() => findAscii(query), [query])

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <Field label="Search" htmlFor="at-search">
          <Input
            id="at-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="A, 65, 0x41, \n, escape or Ctrl+C"
            spellCheck={false}
            autoCapitalize="off"
            className="h-10 max-w-md text-sm"
          />
        </Field>
      }
      resultLabel="B · Characters"
      resultMeta={
        <span role="status" className="text-dim">
          {found.length}
        </span>
      }
      footnote="The table is part of this page"
    >
      {!found.length ? (
        <Hint>
          Not in ASCII, which ends at 127. Unicode Inspector shows letters such as é and every
          emoji.
        </Hint>
      ) : (
        <div
          role="region"
          aria-label="ASCII table"
          tabIndex={0}
          className="mt-3.5 overflow-x-auto border border-line-soft outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <table className="w-full border-collapse text-left font-mono text-[12.5px]">
            <thead className="bg-panel text-foreground">
              <tr>
                {NAMES.map((name) => (
                  <th
                    key={name}
                    scope="col"
                    className="border-b border-line px-2.5 py-2 font-sans text-[12px] font-medium"
                  >
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-soft">
              {found.map((row) => (
                <tr key={row.code} className="border-b border-line-soft last:border-0">
                  <td className="px-2.5 py-1.5">{row.code}</td>
                  <td className="px-2.5 py-1.5">{row.hex}</td>
                  <td className="px-2.5 py-1.5">{row.octal}</td>
                  <td className="px-2.5 py-1.5">{row.binary}</td>
                  <th
                    scope="row"
                    className={cn(
                      'px-2.5 py-1.5 font-medium',
                      row.keys || row.code === 32 ? 'text-egress' : 'text-foreground',
                    )}
                  >
                    {row.char}
                  </th>
                  <td className="min-w-40 px-2.5 py-1.5 font-sans">{row.name}</td>
                  <td className="px-2.5 py-1.5">{row.html}</td>
                  <td className="px-2.5 py-1.5">{row.escape}</td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">{row.keys}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </LiveLayout>
  )
}
