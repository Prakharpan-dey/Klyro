import { useState } from 'react'
import { Choices } from '@/components/tool/Choices'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { CASE_STYLES, type CaseStyle } from '@/ops/text/change/case'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function CaseConverterTool() {
  const [style, setStyle] = useState<CaseStyle>('sentence')
  const [keepNames, setKeepNames] = useState(true)
  const words = style === 'title' || style === 'sentence'

  return (
    <TextJobLayout
      meta={meta}
      job="case"
      options={{ style, keepNames }}
      prose
      pastedName="text.txt"
      pasteLabel="Or type or paste text"
      placeholder="tHE QUICK BROWN FOX"
      intakeHint="Any text file. Or paste the text instead."
      empty="Add a file or paste some text, and the result shows here."
      runLabel="SAVE RESULT"
      before={
        <>
          <Choices
            label="Change to"
            one
            options={CASE_STYLES}
            picked={[style]}
            onChange={([next]) => setStyle(next)}
          />
          {words && (
            <SwitchRow
              id="cc-names"
              label="Leave NASA and iPhone as they are"
              checked={keepNames}
              onChange={setKeepNames}
            />
          )}
        </>
      }
    />
  )
}
