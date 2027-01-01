import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem } from '@/components/tool/LiveText'
import { SelectBox } from '@/components/tool/SelectBox'
import { TablePreview } from '@/components/tool/TablePreview'
import { Input } from '@/components/ui/input'
import { useNow } from '@/hooks/useNow'
import { attempt } from '@/lib/attempt'
import { explainCron, nextRuns, parseCron, READY_CRONS } from '@/ops/dev/system/cron'
import { offsetAt, offsetText, ownZone, timeAgo } from '@/ops/dev/system/time'
import { ZoneField } from '../_shared/ZoneField'
import { meta } from './meta'

const PARTS = ['Minute', 'Hour', 'Day', 'Month', 'Weekday']
const RUNS = 10

export default function CronHelperTool() {
  const [text, setText] = useState('30 9 * * 1-5')
  const [zone, setZone] = useState(ownZone)
  const now = useNow(1000)
  const minute = Math.floor(now / 60_000)

  const made = useMemo(() => (text.trim() ? attempt(() => parseCron(text)) : undefined), [text])
  const cron = made?.value
  const second = cron?.seconds ? now : minute
  const runs = useMemo(
    () => (cron ? nextRuns(cron, zone, now, RUNS) : []),
    // looked up again when the last answer can have become old
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cron, zone, second],
  )

  // from the text and not from what it means, so the boxes stay while a part is wrong
  const typed = text.trim().split(/\s+/)
  const parts =
    cron?.fields ?? (typed.length === 5 || typed.length === 6 ? typed.slice(-5) : undefined)
  const first = typed.length === 6 ? [typed[0]] : []
  const type = (at: number, value: string) => {
    if (!parts) return
    const next = parts.map((part, i) =>
      i === at ? value.trim().replace(/[\s,]+/g, ',') || '*' : part,
    )
    setText([...first, ...next].join(' '))
  }

  // in the hour that comes twice, two runs carry the same time
  const shown = runs.map((time) =>
    new Date(time).toLocaleString('en-GB', {
      timeZone: zone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: cron?.seconds ? '2-digit' : undefined,
    }),
  )

  const notes: string[] = []
  if (cron?.seconds) {
    notes.push(
      'With six parts the first is seconds. Some programs take that, cron on Linux does not.',
    )
  }
  if (cron?.eitherDay && cron.days.size < 31 && cron.weekdays.size < 7) {
    notes.push(
      'With both a day and a weekday, cron runs when either one fits, not only when both do.',
    )
  }

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Start from" htmlFor="ch-ready">
            <SelectBox
              id="ch-ready"
              value={READY_CRONS.some(({ value }) => value === text.trim()) ? text.trim() : ''}
              onChange={(value) => value && setText(value)}
              options={[{ value: '', label: 'Your own schedule' }, ...READY_CRONS]}
            />
          </Field>
          <Field label="Schedule" htmlFor="ch-text">
            <Input
              id="ch-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="30 9 * * 1-5"
              spellCheck={false}
              autoCapitalize="off"
              aria-invalid={Boolean(made?.problem)}
              className="h-11 font-mono text-base"
            />
          </Field>
          {parts && (
            <div className="grid grid-cols-5 gap-1.5">
              {PARTS.map((name, i) => (
                <Field key={name} label={name} htmlFor={`ch-${i}`}>
                  <PartBox id={`ch-${i}`} value={parts[i]} onChange={(v) => type(i, v)} />
                </Field>
              ))}
            </div>
          )}
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            * is any, 1,15 is both, 1-5 is a range, and */10 is every tenth. Months and weekdays can
            be names: jan, mon. Sunday is 0 or 7.
          </p>
          <ZoneField id="ch-zone" label="Time zone of the server" value={zone} onChange={setZone} />
        </>
      }
    >
      {made?.problem ? (
        <Problem>{made.problem}</Problem>
      ) : !cron ? (
        <Hint>Type a schedule, and what it means shows here.</Hint>
      ) : (
        <>
          <p role="status" className="mt-3.5 font-sans text-[17px] leading-snug text-foreground">
            {explainCron(cron)}.
          </p>
          <Notes notes={notes} />
          {runs.length ? (
            <TablePreview
              label="Next runs"
              names={['Next runs', 'In']}
              rows={runs.map((time, i) => [
                `${shown[i]}${shown.indexOf(shown[i]) !== shown.lastIndexOf(shown[i]) ? ` (UTC${offsetText(offsetAt(time, zone))})` : ''}`,
                timeAgo(time, now).replace(/^in /, ''),
              ])}
              total={runs.length}
              caption={
                <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
                  By the clock in {zone.replaceAll('_', ' ')}
                </p>
              }
            />
          ) : (
            <Notes notes={['It never runs: there is no such day in any year.']} />
          )}
        </>
      )}
    </LiveLayout>
  )
}

/** One part of the schedule, taken over when you leave it or press Enter. */
function PartBox({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (value: string) => void
}) {
  const [typed, setTyped] = useState<string>()
  const done = () => {
    if (typed !== undefined && typed !== value) onChange(typed)
    setTyped(undefined)
  }
  return (
    <Input
      id={id}
      value={typed ?? value}
      onChange={(e) => setTyped(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => e.key === 'Enter' && done()}
      spellCheck={false}
      autoCapitalize="off"
      className="h-9 px-1.5 text-center font-mono text-[13px]"
    />
  )
}
