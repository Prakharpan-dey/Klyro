import { useState } from 'react'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function HtmlToTextTool() {
  const [links, setLinks] = useState(false)
  const [lists, setLists] = useState(true)
  const [pictures, setPictures] = useState(false)

  return (
    <TextJobLayout
      meta={meta}
      job="htmlText"
      options={{ links, lists, pictures }}
      prose
      pasteHtml
      pastedName="page.html"
      pasteLabel="Or paste HTML, or a part of a web page"
      placeholder="<p>Hello <b>there</b></p>"
      intakeHint="A saved web page or an HTML email. Or paste it instead."
      empty="Add a file or paste some HTML, and its words show here."
      runLabel="SAVE AS TEXT"
      after={
        <div className="flex flex-col gap-2.5">
          <SwitchRow
            id="ht-links"
            label="Addresses of links, in brackets"
            checked={links}
            onChange={setLinks}
          />
          <SwitchRow
            id="ht-lists"
            label="Bullets and numbers of lists"
            checked={lists}
            onChange={setLists}
          />
          <SwitchRow
            id="ht-pictures"
            label="Descriptions of pictures"
            checked={pictures}
            onChange={setPictures}
          />
        </div>
      }
    />
  )
}
