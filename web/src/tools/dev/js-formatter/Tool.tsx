import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { IndentField, type Indent } from '../_shared/IndentField'
import { WidthField, type Width } from '../_shared/WidthField'
import { meta } from './meta'

export default function JsFormatterTool() {
  const [language, setLanguage] = useState<'js' | 'ts'>('js')
  const [indent, setIndent] = useState<Indent>('2')
  const [width, setWidth] = useState<Width>('80')
  const [semicolons, setSemicolons] = useState(true)
  const [singleQuotes, setSingleQuotes] = useState(false)

  return (
    <TextToolLayout
      meta={meta}
      job="code"
      options={{ language, indent, width: Number(width), semicolons, singleQuotes }}
      pastedName={language === 'ts' ? 'code.ts' : 'code.js'}
      pasteLabel="Or paste the code"
      placeholder={
        language === 'ts'
          ? 'const add=(a:number,b:number):number=>{return a+b}'
          : 'const add=(a,b)=>{return a+b}'
      }
      intakeHint="A .js, .jsx, .ts or .tsx file, read by its ending. Or paste the code instead."
      empty="Add a file or paste some code, and it shows here tidied."
      runLabel="SAVE TIDY CODE"
      before={
        <Field label="Pasted code is">
          <Segmented
            label="Pasted code is"
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'js', label: 'JavaScript, JSX' },
              { value: 'ts', label: 'TypeScript, TSX' },
            ]}
          />
        </Field>
      }
      after={
        <>
          <IndentField value={indent} onChange={setIndent} />
          <WidthField value={width} onChange={setWidth} />
          <SwitchRow
            id="jf-semi"
            label="End statements with ;"
            checked={semicolons}
            onChange={setSemicolons}
          />
          <SwitchRow
            id="jf-quotes"
            label="Single quotes"
            checked={singleQuotes}
            onChange={setSingleQuotes}
          />
        </>
      }
    />
  )
}
