import { useDeferredValue, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Problem } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SelectBox } from '@/components/tool/SelectBox'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { attempt } from '@/lib/attempt'
import { numberIn } from '@/lib/numberIn'
import { count } from '@/ops/dev/made'
import { unescapeBreaks } from '@/ops/text/change/replace'
import { repeatText } from '@/ops/text/make/repeat'
import { meta } from './meta'

const BETWEEN = { line: '\n', gap: '\n\n', space: ' ', comma: ', ', none: '', own: '' }

export default function TextRepeaterTool() {
  const [text, setText] = useState('Hello')
  const [times, setTimes] = useState('10')
  const [between, setBetween] = useState<keyof typeof BETWEEN>('line')
  const [own, setOwn] = useState(' * ')
  const [numbered, setNumbered] = useState(false)
  const size = numberIn(times, 1, 100_000)
  const settled = useDeferredValue(text)
  const mark = between === 'own' ? unescapeBreaks(own) : BETWEEN[between]
  const made = useMemo(
    () =>
      settled && size
        ? attempt(() => repeatText(settled, { times: size, between: mark, numbered }))
        : undefined,
    [settled, size, mark, numbered],
  )

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <SourceBox
            label="Text"
            value={text}
            onChange={setText}
            rows={4}
            most={1}
            prose
            placeholder="What to repeat"
          />
          <NumberField
            id="tx-times"
            label="Times"
            value={times}
            onChange={setTimes}
            low={1}
            high={100_000}
          />
          <Field label="Between" htmlFor="tx-between">
            <SelectBox
              id="tx-between"
              value={between}
              onChange={setBetween}
              options={[
                { value: 'line', label: 'A new line' },
                { value: 'gap', label: 'An empty line' },
                { value: 'space', label: 'A space' },
                { value: 'comma', label: 'A comma' },
                { value: 'none', label: 'Nothing' },
                { value: 'own', label: 'Something else' },
              ]}
            />
          </Field>
          {between === 'own' && (
            <TextField
              id="tx-own"
              label="Something else"
              value={own}
              onChange={setOwn}
              aside="\n is a new line, \t a tab"
            />
          )}
          <SwitchRow
            id="tx-numbered"
            label="Number each one"
            checked={numbered}
            onChange={setNumbered}
          />
        </>
      }
      footnote="Made in this tab"
    >
      {!made ? (
        <Hint>
          {settled ? 'Say how many times, from 1 to 100,000.' : 'Type something to repeat.'}
        </Hint>
      ) : made.problem !== undefined ? (
        <Problem>{made.problem}</Problem>
      ) : (
        <LiveText
          text={made.value}
          label="the repeated text"
          name="repeated.txt"
          facts={count(made.value.length, 'character')}
          prose
        />
      )}
    </LiveLayout>
  )
}
