import { useState } from 'react'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { IndentField, type Indent } from '../_shared/IndentField'
import { WidthField, type Width } from '../_shared/WidthField'
import { meta } from './meta'

export default function HtmlFormatterTool() {
  const [indent, setIndent] = useState<Indent>('2')
  const [width, setWidth] = useState<Width>('80')

  return (
    <TextToolLayout
      meta={meta}
      job="code"
      options={{ language: 'html', indent, width: Number(width) }}
      pastedName="page.html"
      pasteLabel="Or paste the HTML"
      placeholder="<ul><li>One</li><li>Two</li></ul>"
      intakeHint="An .html file. Or paste the HTML instead."
      empty="Add a file or paste some HTML, and it shows here tidied."
      runLabel="SAVE TIDY HTML"
      after={
        <>
          <IndentField value={indent} onChange={setIndent} />
          <WidthField value={width} onChange={setWidth} />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            A closing sign on a line of its own is on purpose: a line break between the tags would
            show on the page as a space.
          </p>
        </>
      }
    />
  )
}
