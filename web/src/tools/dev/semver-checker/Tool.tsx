import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { TablePreview } from '@/components/tool/TablePreview'
import { ValueRows } from '@/components/tool/ValueRows'
import { Input } from '@/components/ui/input'
import { attempt } from '@/lib/attempt'
import {
  compareVersions,
  explainRange,
  inRange,
  nextVersion,
  readRange,
  readVersion,
  writeVersion,
} from '@/ops/dev/system/semver'
import { meta } from './meta'

const SHOWN = 500
const START = '1.3.9\n1.4.0\n1.4.7\n1.10.2\n2.0.0-beta.1\n2.0.0'

export default function SemverCheckerTool() {
  const [range, setRange] = useState('^1.4.0')
  const [list, setList] = useState(START)

  const read = useMemo(() => (range.trim() ? attempt(() => readRange(range)) : undefined), [range])
  const made = useMemo(() => {
    const lines = list
      .split(/[\n,\s]+/)
      .map((line) => line.trim())
      .filter(Boolean)
    const each = lines.map((line) => ({ line, ...attempt(() => readVersion(line)) }))
    const good = each.flatMap(({ value }) => value ?? [])
    return { good: good.sort(compareVersions), bad: each.flatMap(({ problem }) => problem ?? []) }
  }, [list])
  const { good, bad } = made
  const limits = read?.value
  const inside = limits ? good.filter((version) => inRange(version, limits)) : []
  const newest = good.at(-1)

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Range, if you have one" htmlFor="sv-range">
            <Input
              id="sv-range"
              value={range}
              onChange={(e) => setRange(e.target.value)}
              placeholder="^1.4.0, ~2.1, >=1.2 <3 or 1.x || 2.x"
              spellCheck={false}
              autoCapitalize="off"
              aria-invalid={Boolean(read?.problem)}
              className="h-10 font-mono text-sm"
            />
          </Field>
          <SourceBox
            label="Versions"
            value={list}
            onChange={setList}
            rows={8}
            placeholder={'1.4.0\n1.4.1'}
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            ^ takes in all that should not break: changes after the first number that is not zero. ~
            takes in fixes only. A pre-release fits only a range that names one of the same version.
          </p>
        </>
      }
    >
      {read?.problem && <Problem>{read.problem}</Problem>}
      {limits && (
        <p role="status" className="mt-3.5 font-sans text-[13.5px] text-soft">
          <span className="font-mono text-foreground">{range.trim()}</span> takes in{' '}
          {explainRange(limits)}.
        </p>
      )}
      {!good.length ? (
        <Hint>Type some versions, and they show here in order.</Hint>
      ) : (
        <>
          <TablePreview
            label="The versions, oldest first"
            names={limits ? ['Version', 'In the range'] : ['Version']}
            rows={good.map((version) => [
              writeVersion(version),
              ...(limits ? [inRange(version, limits) ? 'Yes' : 'no'] : []),
            ])}
            limit={SHOWN}
            total={good.length}
            caption={
              <LiveText
                text={(limits ? inside : good).map(writeVersion).join('\n') || 'none'}
                label={limits ? 'the ones in the range' : 'the versions in order'}
                facts={[
                  limits ? `${inside.length} in the range` : 'Oldest first',
                  limits && inside.length ? `the newest is ${writeVersion(inside.at(-1)!)}` : '',
                  good.length > SHOWN ? `the table shows ${SHOWN} of ${good.length}` : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
              />
            }
          />
          {newest && (
            <div className="mt-5">
              <div className="label">After {writeVersion(newest)}</div>
              <ValueRows
                label="The next version"
                rows={(
                  [
                    ['patch', 'Fixes only'],
                    ['minor', 'Something new, nothing broken'],
                    ['major', 'Something old may break'],
                  ] as const
                ).map(([step, note]) => ({
                  label: step[0].toUpperCase() + step.slice(1),
                  value: writeVersion(nextVersion(newest, step)),
                  note,
                }))}
              />
            </div>
          )}
        </>
      )}
      {bad.slice(0, 5).map((problem) => (
        <Problem key={problem}>{problem}</Problem>
      ))}
    </LiveLayout>
  )
}
