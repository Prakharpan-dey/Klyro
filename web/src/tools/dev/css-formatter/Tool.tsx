import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { IndentField, type Indent } from '../_shared/IndentField'
import { meta } from './meta'

export default function CssFormatterTool() {
  const [way, setWay] = useState<'tidy' | 'small'>('tidy')
  const [language, setLanguage] = useState<'css' | 'scss' | 'less'>('css')
  const [indent, setIndent] = useState<Indent>('2')
  const small = way === 'small'

  return (
    <TextToolLayout
      meta={meta}
      job="code"
      options={{ language: small ? 'css' : language, indent, width: 80, small }}
      pastedName={`style.${small ? 'css' : language}`}
      pasteLabel="Or paste the styles"
      placeholder=".card{padding:1rem;color:#333}.card:hover{color:#000}"
      intakeHint={
        small
          ? 'A .css file. Or paste the CSS instead.'
          : 'A .css, .scss or .less file, read by its ending. Or paste the styles instead.'
      }
      empty="Add a file or paste some CSS, and the result shows here."
      runLabel={small ? 'SAVE SMALL CSS' : 'SAVE TIDY CSS'}
      before={
        <>
          <Field label="Make it">
            <Segmented
              label="Make it"
              value={way}
              onChange={setWay}
              options={[
                { value: 'tidy', label: 'Tidy' },
                { value: 'small', label: 'Small' },
              ]}
            />
          </Field>
          {!small && (
            <Field label="Pasted styles are">
              <Segmented
                label="Pasted styles are"
                value={language}
                onChange={setLanguage}
                options={[
                  { value: 'css', label: 'CSS' },
                  { value: 'scss', label: 'SCSS' },
                  { value: 'less', label: 'Less' },
                ]}
              />
            </Field>
          )}
        </>
      }
      after={!small && <IndentField value={indent} onChange={setIndent} />}
    />
  )
}
