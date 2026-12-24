import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { NumberField } from '@/components/tool/NumberField'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { numberIn } from '@/lib/numberIn'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

const BETWEEN = { dot: '. ', bracket: ') ', colon: ': ', dash: ' - ', tab: '\t', space: ' ' }

export default function LineNumbersTool() {
  const [way, setWay] = useState<'add' | 'remove'>('add')
  const [numbers, setNumbers] = useState(true)
  const [start, setStart] = useState('1')
  const [step, setStep] = useState('1')
  const [between, setBetween] = useState<keyof typeof BETWEEN>('dot')
  const [pad, setPad] = useState(false)
  const [before, setBefore] = useState('')
  const [after, setAfter] = useState('')
  const [skipBlank, setSkipBlank] = useState(true)
  const back = way === 'remove'
  const first = numberIn(start, -1_000_000, 1_000_000)
  const by = numberIn(step, -1000, 1000)
  const right = back || !numbers || (first !== undefined && by !== undefined)

  return (
    <TextJobLayout
      meta={meta}
      job="number"
      options={
        right
          ? {
              back,
              numbers,
              start: first ?? 1,
              step: by ?? 1,
              pad,
              between: BETWEEN[between],
              before,
              after,
              skipBlank,
            }
          : undefined
      }
      problem={right ? undefined : 'Check where the numbers start and their step'}
      pastedName="lines.txt"
      pasteLabel="Or paste the lines"
      placeholder={back ? '1. Bread\n2. Milk' : 'Bread\nMilk'}
      intakeHint="Any text file. Or paste the lines instead."
      empty="Add a file or paste some lines, and the result shows here."
      runLabel="SAVE RESULT"
      before={
        <>
          <Field label="What to do">
            <Segmented
              label="What to do"
              value={way}
              onChange={setWay}
              options={[
                { value: 'add', label: 'Add' },
                { value: 'remove', label: 'Take away' },
              ]}
            />
          </Field>
          <SwitchRow
            id="ln-numbers"
            label={back ? 'Numbers: 1. 2) (3) a) iv. or a plain 1 2 3' : 'Numbers'}
            checked={numbers}
            onChange={setNumbers}
          />
          {!back && numbers && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <NumberField
                  id="ln-start"
                  label="Start at"
                  value={start}
                  onChange={setStart}
                  low={-1_000_000}
                  high={1_000_000}
                />
                <NumberField
                  id="ln-step"
                  label="Step"
                  value={step}
                  onChange={setStep}
                  low={-1000}
                  high={1000}
                />
              </div>
              <Field label="After the number" htmlFor="ln-between">
                <SelectBox
                  id="ln-between"
                  value={between}
                  onChange={setBetween}
                  options={[
                    { value: 'dot', label: 'Dot: 1. ' },
                    { value: 'bracket', label: 'Bracket: 1) ' },
                    { value: 'colon', label: 'Colon: 1: ' },
                    { value: 'dash', label: 'Dash: 1 - ' },
                    { value: 'tab', label: 'Tab' },
                    { value: 'space', label: 'Space' },
                  ]}
                />
              </Field>
              <SwitchRow
                id="ln-pad"
                label="Same length for all: 01, 02 … 10"
                checked={pad}
                onChange={setPad}
              />
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="ln-before"
              label="Text before"
              value={before}
              onChange={setBefore}
              placeholder="- "
            />
            <TextField
              id="ln-after"
              label="Text after"
              value={after}
              onChange={setAfter}
              placeholder=","
            />
          </div>
          {!back && (
            <SwitchRow
              id="ln-blank"
              label="Leave empty lines alone"
              checked={skipBlank}
              onChange={setSkipBlank}
            />
          )}
        </>
      }
    />
  )
}
