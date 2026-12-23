import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { meta } from './meta'

export default function YamlFormatterTool() {
  const [indent, setIndent] = useState<'2' | '4'>('2')

  return (
    <TextToolLayout
      meta={meta}
      job="yaml"
      options={{ indent: Number(indent) }}
      pastedName="pasted.yaml"
      pasteLabel="Or paste the YAML"
      placeholder={'services:\n    web:   # the site\n        ports: [ "80:80" ]'}
      intakeHint="A .yaml or .yml file. Or paste the YAML instead."
      empty="Add a file or paste some YAML, and it is checked and shown here."
      runLabel="SAVE TIDY YAML"
      after={
        <>
          <Field label="Indent">
            <Segmented
              label="Indent"
              value={indent}
              onChange={setIndent}
              options={[
                { value: '2', label: '2 spaces' },
                { value: '4', label: '4 spaces' },
              ]}
            />
          </Field>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            YAML does not allow tabs, so there is no such choice.
          </p>
        </>
      }
    />
  )
}
