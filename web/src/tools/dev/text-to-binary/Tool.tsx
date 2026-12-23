import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import type { ByteOptions, ByteStyle } from '@/ops/dev/encode/bytes'
import { meta } from './meta'

const EXAMPLES: Record<ByteStyle, string> = {
  binary: '01001000 01101001',
  octal: '110 151',
  decimal: '72 105',
  hex: '48 69',
  base32: 'JBUQ====',
}
const BETWEEN: Record<'space' | 'none' | 'comma' | 'line', ByteOptions['between']> = {
  space: ' ',
  none: '',
  comma: ', ',
  line: '\n',
}

export default function TextToBinaryTool() {
  const [way, setWay] = useState<'code' | 'text'>('code')
  const [style, setStyle] = useState<ByteStyle>('binary')
  const [between, setBetween] = useState<keyof typeof BETWEEN>('space')
  const back = way === 'text'

  return (
    <TextToolLayout
      meta={meta}
      job="bytes"
      options={{ back, style, between: BETWEEN[between] }}
      pastedName="text.txt"
      pasteLabel={
        back ? `Or paste the ${style === 'base32' ? 'Base32' : style}` : 'Or type the text'
      }
      placeholder={back ? EXAMPLES[style] : 'Hi'}
      intakeHint={
        back ? 'A text file with the codes in it.' : 'Any file at all. Or type text instead.'
      }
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
                { value: 'code', label: 'Text → code' },
                { value: 'text', label: 'Code → text' },
              ]}
            />
          </Field>
          <Field label="Code">
            <Segmented
              label="Code"
              value={style}
              onChange={setStyle}
              options={[
                { value: 'binary', label: 'Binary' },
                { value: 'hex', label: 'Hex' },
                { value: 'decimal', label: 'Dec' },
                { value: 'octal', label: 'Octal' },
                { value: 'base32', label: 'B32' },
              ]}
            />
          </Field>
        </>
      }
      after={
        !back &&
        style !== 'base32' && (
          <Field label="Between them">
            <Segmented
              label="Between them"
              value={between}
              onChange={setBetween}
              options={[
                { value: 'space', label: 'Space' },
                { value: 'comma', label: 'Comma' },
                { value: 'line', label: 'Line' },
                { value: 'none', label: 'Nothing' },
              ]}
            />
          </Field>
        )
      }
    />
  )
}
