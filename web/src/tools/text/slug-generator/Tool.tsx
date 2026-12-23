import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { NumberField } from '@/components/tool/NumberField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { numberIn } from '@/lib/numberIn'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function SlugGeneratorTool() {
  const [separator, setSeparator] = useState<'-' | '_'>('-')
  const [other, setOther] = useState<'keep' | 'latin'>('keep')
  const [dropSmall, setDropSmall] = useState(false)
  const [most, setMost] = useState('')
  const limit = most.trim() ? numberIn(most, 5, 500) : undefined
  const wrong = Boolean(most.trim()) && !limit

  return (
    <TextJobLayout
      meta={meta}
      job="slug"
      options={wrong ? undefined : { separator, other, dropSmall, most: limit }}
      problem={wrong ? 'The longest length has to be from 5 to 500' : undefined}
      pastedName="titles.txt"
      pasteLabel="Titles, one to a line"
      placeholder={'10 Easy Dinners & What to Buy\nCrème Brûlée at Home'}
      intakeHint="A text file with one title to a line. Or type them instead."
      empty="Type a title, and its address shows here."
      runLabel="SAVE THE LIST"
      after={
        <>
          <Field label="Between words">
            <Segmented
              label="Between words"
              value={separator}
              onChange={setSeparator}
              options={[
                { value: '-', label: 'Dash -' },
                { value: '_', label: 'Underscore _' },
              ]}
            />
          </Field>
          <Field label="Other alphabets">
            <Segmented
              label="Other alphabets"
              value={other}
              onChange={setOther}
              options={[
                { value: 'keep', label: 'Keep' },
                { value: 'latin', label: 'A to Z only' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              {other === 'keep'
                ? 'हिंदी stays हिंदी, which browsers show as it is.'
                : 'Russian and Greek are written by sound; others are left out.'}
            </p>
          </Field>
          <NumberField
            id="sg-most"
            label="Longest length"
            value={most}
            onChange={setMost}
            low={5}
            high={500}
            placeholder="No limit"
          />
          <SwitchRow
            id="sg-small"
            label='Leave out "the", "and" and the like'
            checked={dropSmall}
            onChange={setDropSmall}
          />
        </>
      }
    />
  )
}
