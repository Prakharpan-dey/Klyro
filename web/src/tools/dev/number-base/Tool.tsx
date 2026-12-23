import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { SelectBox } from '@/components/tool/SelectBox'
import { TablePreview } from '@/components/tool/TablePreview'
import { ValueRows } from '@/components/tool/ValueRows'
import { Textarea } from '@/components/ui/textarea'
import { attempt } from '@/lib/attempt'
import { basePrefix, fixedSizes, grouped, readNumber, writeNumber } from '@/ops/dev/encode/number'
import { meta } from './meta'

const NAMES: Record<number, string> = { 2: 'Binary', 8: 'Octal', 10: 'Decimal', 16: 'Hex' }
const BASES = Array.from({ length: 35 }, (_, i) => {
  const base = i + 2
  return {
    value: String(base),
    label: NAMES[base] ? `${NAMES[base]} (base ${base})` : `Base ${base}`,
  }
})
const GROUPS: Record<number, number> = { 2: 4, 8: 3, 10: 3, 16: 4 }

export default function NumberBaseTool() {
  const [text, setText] = useState('255')
  const [from, setFrom] = useState('10')
  const [own, setOwn] = useState('36')

  const type = (value: string) => {
    setText(value)
    // 0xFF says itself what it is
    const base = basePrefix(value)
    if (base) setFrom(String(base))
  }

  const made = useMemo(
    () => (text.trim() ? attempt(() => readNumber(text, Number(from))) : undefined),
    [text, from],
  )
  const value = made?.value
  const row = (base: number) => {
    const written = writeNumber(value!, base)
    const shown = GROUPS[base] ? grouped(written, GROUPS[base]) : written
    return {
      label: NAMES[base] ?? `Base ${base}`,
      value: written,
      show: <span className="block max-h-40 overflow-y-auto">{shown}</span>,
    }
  }
  const sizes = value === undefined ? [] : fixedSizes(value)

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Number" htmlFor="nb-number">
            <Textarea
              id="nb-number"
              value={text}
              onChange={(e) => type(e.target.value)}
              spellCheck={false}
              className="max-h-40 min-h-10 font-mono text-sm break-all"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Written in" htmlFor="nb-from">
              <SelectBox id="nb-from" value={from} onChange={setFrom} options={BASES} />
            </Field>
            <Field label="Also show in" htmlFor="nb-own">
              <SelectBox id="nb-own" value={own} onChange={setOwn} options={BASES} />
            </Field>
          </div>
        </>
      }
    >
      {made?.problem ? (
        <Problem>{made.problem}</Problem>
      ) : value === undefined ? (
        <Hint>Type a number, and it shows here in every base.</Hint>
      ) : (
        <>
          <ValueRows
            label="The number in other bases"
            rows={[...new Set([10, 16, 2, 8, Number(own)])].map(row)}
          />
          {sizes.length > 0 && (
            <TablePreview
              label="As a computer holds it"
              names={['Size', 'Hex', 'With a sign', 'Without']}
              rows={sizes.map(({ bits, hex, signed, unsigned }) => [
                `${bits}-bit`,
                hex,
                signed,
                unsigned,
              ])}
              total={sizes.length}
              caption={
                <p className="mt-2 font-sans text-[12px] text-faint">
                  The same bits, read as a number that can be negative and as one that cannot.
                </p>
              }
            />
          )}
        </>
      )}
    </LiveLayout>
  )
}
