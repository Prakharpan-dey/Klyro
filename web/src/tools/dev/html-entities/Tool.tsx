import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import type { EntityOptions } from '@/ops/dev/encode/entities'
import { meta } from './meta'

export default function HtmlEntitiesTool() {
  const [way, setWay] = useState<'escape' | 'text'>('escape')
  const [what, setWhat] = useState<EntityOptions['what']>('needed')
  const [style, setStyle] = useState<EntityOptions['style']>('name')
  const back = way === 'text'

  return (
    <TextToolLayout
      meta={meta}
      job="entities"
      options={{ back, what, style }}
      pastedName="text.txt"
      pasteLabel={back ? 'Or paste the HTML' : 'Or paste the text'}
      placeholder={back ? 'Caf&eacute; &amp; bar &#8364;5' : '<a href="#">Café & bar</a>'}
      intakeHint="A text file. Or paste the text instead."
      empty="Add a file or paste some text, and the result shows here."
      runLabel="SAVE RESULT"
      before={
        <Field label="Turn">
          <Segmented
            label="Turn"
            value={way}
            onChange={setWay}
            options={[
              { value: 'escape', label: 'Text → HTML' },
              { value: 'text', label: 'HTML → text' },
            ]}
          />
        </Field>
      }
      after={
        !back && (
          <>
            <Field label="Escape">
              <Segmented
                label="Escape"
                value={what}
                onChange={setWhat}
                options={[
                  { value: 'needed', label: 'What HTML needs' },
                  { value: 'all', label: 'Accents too' },
                ]}
              />
            </Field>
            {what === 'all' && (
              <Field label="Write them as">
                <Segmented
                  label="Write them as"
                  value={style}
                  onChange={setStyle}
                  options={[
                    { value: 'name', label: '&eacute;' },
                    { value: 'decimal', label: '&#233;' },
                    { value: 'hex', label: '&#xE9;' },
                  ]}
                  className="[&_button]:normal-case"
                />
              </Field>
            )}
          </>
        )
      }
    />
  )
}
