import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { NumberField } from '@/components/tool/NumberField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { numberIn } from '@/lib/numberIn'
import type { WrapOptions } from '@/ops/text/change/wrap'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

const SAID: Record<WrapOptions['mode'], string> = {
  lines: 'Long lines are broken. Lines that were short already stay as they are.',
  paragraphs: 'Lines are joined into paragraphs first, and then broken evenly.',
  join: 'Every paragraph becomes one line. An empty line parts paragraphs.',
}

export default function TextWrapTool() {
  const [mode, setMode] = useState<WrapOptions['mode']>('lines')
  const [width, setWidth] = useState('80')
  const [breakWords, setBreakWords] = useState(false)
  const size = numberIn(width, 10, 1000)
  const join = mode === 'join'

  return (
    <TextJobLayout
      meta={meta}
      job="wrap"
      options={join || size ? { mode, width: size ?? 80, breakWords } : undefined}
      problem={join || size ? undefined : 'The width has to be from 10 to 1,000'}
      pastedName="text.txt"
      pasteLabel="Or paste the text"
      placeholder="A long line of text"
      intakeHint="Any text file. Or paste the text instead."
      empty="Add a file or paste some text, and the result shows here."
      runLabel="SAVE RESULT"
      before={
        <>
          <Field label="What to do">
            <Segmented
              label="What to do"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'lines', label: 'Break' },
                { value: 'paragraphs', label: 'Rebuild' },
                { value: 'join', label: 'Join' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">{SAID[mode]}</p>
          </Field>
          {!join && (
            <>
              <NumberField
                id="tw-width"
                label="Characters in a line"
                value={width}
                onChange={setWidth}
                low={10}
                high={1000}
              />
              <SwitchRow
                id="tw-words"
                label="Cut words that are longer than a line"
                checked={breakWords}
                onChange={setBreakWords}
              />
            </>
          )}
        </>
      }
    />
  )
}
