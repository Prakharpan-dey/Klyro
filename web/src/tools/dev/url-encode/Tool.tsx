import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import type { UrlOptions } from '@/ops/dev/encode/url'
import { meta } from './meta'

export default function UrlEncodeTool() {
  const [way, setWay] = useState<'encode' | 'decode'>('encode')
  const [part, setPart] = useState<UrlOptions['part']>('value')
  const [plus, setPlus] = useState(false)
  const back = way === 'decode'

  return (
    <TextToolLayout
      meta={meta}
      job="url"
      options={{ back, part: back ? 'value' : part, plus }}
      pastedName="text.txt"
      pasteLabel={back ? 'Or paste the encoded text' : 'Or type the text'}
      placeholder={
        back
          ? 'caf%C3%A9%20%26%20bar'
          : part === 'value'
            ? 'café & bar'
            : 'https://example.com/café?q=two words'
      }
      intakeHint="A text file. Or paste the text instead."
      empty="Add a file or type some text, and the result shows here."
      runLabel="SAVE RESULT"
      before={
        <>
          <Field label="Turn">
            <Segmented
              label="Turn"
              value={way}
              onChange={setWay}
              options={[
                { value: 'encode', label: 'Encode' },
                { value: 'decode', label: 'Decode' },
              ]}
            />
          </Field>
          {!back && (
            <Field label="It is">
              <Segmented
                label="It is"
                value={part}
                onChange={setPart}
                options={[
                  { value: 'value', label: 'One value' },
                  { value: 'address', label: 'A whole address' },
                ]}
              />
            </Field>
          )}
        </>
      }
      after={
        <>
          <SwitchRow
            id="ue-plus"
            label={back ? 'Read + as a space' : 'Write a space as + and not %20'}
            checked={plus}
            onChange={setPlus}
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            {back
              ? 'Forms write a space as +. In the path of an address a + is only a +.'
              : part === 'value'
                ? 'Encodes every special sign, for something that goes inside an address. Each line is done separately.'
                : 'Keeps : / ? & = and #, which hold the address together. What is encoded already stays.'}
          </p>
        </>
      }
    />
  )
}
