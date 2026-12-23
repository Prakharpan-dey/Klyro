import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { SelectBox } from '@/components/tool/SelectBox'
import { ValueRows } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useNow } from '@/hooks/useNow'
import { attempt } from '@/lib/attempt'
import {
  dayFacts,
  isoIn,
  ownZone,
  readTime,
  timeAgo,
  UNIT_NAMES,
  wallOf,
  type TimeUnit,
} from '@/ops/dev/system/time'
import { ZoneField } from '../_shared/ZoneField'
import { meta } from './meta'

export default function TimestampConverterTool() {
  const [text, setText] = useState(() => String(Math.floor(Date.now() / 1000)))
  const [zone, setZone] = useState(ownZone)
  const [unit, setUnit] = useState<TimeUnit | 'auto'>('auto')
  const now = useNow()

  const made = useMemo(
    () =>
      text.trim()
        ? attempt(() => readTime(text, zone, unit === 'auto' ? undefined : unit))
        : undefined,
    [text, zone, unit],
  )
  const instant = made?.value
  const time = instant?.time ?? 0
  const facts = instant && dayFacts(time, zone)
  const number = /^\s*-?[\d.,_ ]+$/.test(text)

  return (
    <LiveLayout
      meta={meta}
      resultMeta={
        <span className="text-dim">
          Now <span className="text-foreground">{Math.floor(now / 1000)}</span>
        </span>
      }
      settings={
        <>
          <Field label="Timestamp or date" htmlFor="tc-text">
            <Input
              id="tc-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="1767225600 or 2026-01-01 09:30"
              spellCheck={false}
              className="h-10 font-mono text-sm"
            />
          </Field>
          <Button
            variant="outline"
            onClick={() => {
              setText(String(Math.floor(Date.now() / 1000)))
              setUnit('auto')
            }}
            className="self-start"
          >
            NOW
          </Button>
          <ZoneField id="tc-zone" label="Time zone" value={zone} onChange={setZone} />
          {number && (
            <Field label="The number counts" htmlFor="tc-unit">
              <SelectBox
                id="tc-unit"
                value={unit}
                onChange={setUnit}
                options={[
                  { value: 'auto', label: 'Work it out from its length' },
                  ...(['s', 'ms', 'us', 'ns'] as const).map((value) => ({
                    value,
                    label: UNIT_NAMES[value][0].toUpperCase() + UNIT_NAMES[value].slice(1),
                  })),
                ]}
              />
            </Field>
          )}
        </>
      }
    >
      {made?.problem ? (
        <Problem>{made.problem}</Problem>
      ) : !instant || !facts ? (
        <Hint>Type a timestamp or a date, and its other forms show here.</Hint>
      ) : (
        <>
          <p role="status" className="mt-3.5 font-sans text-[12.5px] text-dim">
            {instant.read}.
          </p>
          <ValueRows
            label="The same moment"
            rows={[
              {
                label: 'There',
                value: `${new Date(time).toLocaleString('en-GB', {
                  timeZone: zone,
                  dateStyle: 'full',
                  timeStyle: 'long',
                })}${wallOf(time, zone).year < 1 ? ' (BC)' : ''}`,
                note: `${timeAgo(time, now)}, in ${zone}`,
              },
              { label: 'ISO 8601', value: isoIn(time, zone) },
              { label: 'In UTC', value: new Date(time).toISOString() },
              { label: 'Seconds', value: String(Math.floor(time / 1000)) },
              { label: 'Milliseconds', value: String(time) },
              { label: 'HTTP and email', value: new Date(time).toUTCString() },
              {
                label: 'In the year',
                value: `Day ${facts.dayOfYear}, week ${facts.week}${facts.weekYear !== Number(isoIn(time, zone).slice(0, 4)) ? ` of ${facts.weekYear}` : ''}`,
                plain: true,
              },
            ]}
          />
        </>
      )}
    </LiveLayout>
  )
}
