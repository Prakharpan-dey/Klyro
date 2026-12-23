import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { meta } from './meta'

export default function Base64Tool() {
  const [way, setWay] = useState<'encode' | 'decode'>('encode')
  const [urlSafe, setUrlSafe] = useState(false)
  const [wrap, setWrap] = useState(false)
  const back = way === 'decode'

  return (
    <TextToolLayout
      meta={meta}
      job="base64"
      options={{ back, urlSafe, wrap: wrap ? 76 : 0 }}
      pastedName="text.txt"
      pasteLabel={back ? 'Or paste the Base64' : 'Or type the text'}
      placeholder={back ? 'SGVsbG8sIHdvcmxkIQ==' : 'Hello, world!'}
      intakeHint={
        back ? 'A text file with Base64 in it.' : 'Any file at all. Or type text instead.'
      }
      empty={
        back
          ? 'Paste some Base64, and what is in it shows here.'
          : 'Add a file or type some text, and its Base64 shows here.'
      }
      runLabel={back ? 'SAVE WHAT IS IN IT' : 'SAVE BASE64'}
      before={
        <Field label="Turn">
          <Segmented
            label="Turn"
            value={way}
            onChange={setWay}
            options={[
              { value: 'encode', label: 'Into Base64' },
              { value: 'decode', label: 'Out of Base64' },
            ]}
          />
        </Field>
      }
      after={
        !back && (
          <>
            <SwitchRow
              id="b64-url"
              label="Safe in addresses: - and _ for + and /"
              checked={urlSafe}
              onChange={setUrlSafe}
            />
            <SwitchRow
              id="b64-wrap"
              label="Break lines after 76 letters, for email"
              checked={wrap}
              onChange={setWrap}
            />
          </>
        )
      }
    />
  )
}
