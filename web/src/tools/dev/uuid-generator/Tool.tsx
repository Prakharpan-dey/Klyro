import { useMemo, useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, Problem } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { ValueRows } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { numberIn } from '@/lib/numberIn'
import { makeIds, readId, type IdKind } from '@/ops/dev/make/ids'
import { meta } from './meta'

const MOST = 10_000
const ABOUT: Record<IdKind, string> = {
  v4: 'Random. The usual choice, and it gives nothing away.',
  v7: 'Starts with the time, so they sort in the order they were made. Good for database keys.',
  ulid: 'The same idea as version 7 in 26 letters and digits, without dashes.',
  nanoid: 'Short and safe in links. 21 characters are about as unlikely to clash as a UUID.',
}

export default function UuidGeneratorTool() {
  const [kind, setKind] = useState<IdKind>('v4')
  const [count, setCount] = useState('5')
  const [size, setSize] = useState('21')
  const [capitals, setCapitals] = useState(false)
  const [dashes, setDashes] = useState(true)
  const [round, setRound] = useState(0)
  const [given, setGiven] = useState('')

  const many = numberIn(count, 1, MOST)
  const length = numberIn(size, 4, 64)
  const uuid = kind === 'v4' || kind === 'v7'
  const ids = useMemo(
    () => (many && length ? makeIds(kind, many, { size: length }) : []),
    // `round` is the button being pressed: the same settings, but new ones
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, many, length, round],
  )
  const text = ids
    .map((id) => {
      if (!uuid) return id
      const plain = dashes ? id : id.replaceAll('-', '')
      return capitals ? plain.toUpperCase() : plain
    })
    .join('\n')
  const read = given.trim() ? readId(given) : undefined

  return (
    <LiveLayout
      meta={meta}
      footnote="Made in this tab, from the browser’s secure random source"
      settings={
        <>
          <Field label="Kind">
            <Segmented
              label="Kind"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'v4', label: 'UUID v4' },
                { value: 'v7', label: 'UUID v7' },
                { value: 'ulid', label: 'ULID' },
                { value: 'nanoid', label: 'Nano ID' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">{ABOUT[kind]}</p>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="ug-count"
              label="How many"
              value={count}
              onChange={setCount}
              low={1}
              high={MOST}
            />
            {kind === 'nanoid' && (
              <NumberField
                id="ug-size"
                label="Characters"
                value={size}
                onChange={setSize}
                low={4}
                high={64}
              />
            )}
          </div>
          {uuid && (
            <>
              <SwitchRow id="ug-dashes" label="Dashes" checked={dashes} onChange={setDashes} />
              <SwitchRow
                id="ug-capitals"
                label="Capital letters"
                checked={capitals}
                onChange={setCapitals}
              />
            </>
          )}
          {kind === 'nanoid' && length !== undefined && length < 12 && (
            <Notes
              notes={['This short, two of them can turn out the same sooner than you think.']}
            />
          )}
          <Button variant="outline" onClick={() => setRound(round + 1)} className="self-start">
            <ArrowsClockwiseIcon data-icon="inline-start" />
            MAKE NEW ONES
          </Button>
        </>
      }
      below={
        <Panel label="C · What is in one" tone="deep">
          <Field label="Paste a UUID or a ULID" htmlFor="ug-read" className="mt-3.5">
            <Input
              id="ug-read"
              value={given}
              onChange={(e) => setGiven(e.target.value)}
              placeholder="0191b8c8-6e9d-7c1a-9f3e-2b1c4d5e6f70"
              spellCheck={false}
              className="h-10 max-w-xl font-mono text-sm"
            />
          </Field>
          {given.trim() &&
            (read ? (
              <>
                <ValueRows
                  label="What is in it"
                  rows={[
                    { label: 'Kind', value: read.kind, plain: true },
                    ...(read.time
                      ? [
                          {
                            label: 'Made at',
                            value: read.time.toISOString(),
                            note: read.time.toLocaleString(undefined, {
                              dateStyle: 'full',
                              timeStyle: 'long',
                            }),
                          },
                        ]
                      : []),
                  ]}
                />
                <Hint>{read.notes.join(' ')}</Hint>
              </>
            ) : (
              <Problem>
                This is not a UUID or a ULID. A UUID has 32 digits from 0 to f, a ULID 26 letters
                and digits.
              </Problem>
            ))}
        </Panel>
      }
    >
      {ids.length ? (
        <LiveText
          text={text}
          label="the IDs"
          name={ids.length > 1 ? 'ids.txt' : undefined}
          facts={`${ids.length.toLocaleString('en')} made`}
        />
      ) : (
        <Hint>Say how many, and they show here.</Hint>
      )}
    </LiveLayout>
  )
}
