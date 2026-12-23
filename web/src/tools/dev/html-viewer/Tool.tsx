import { useDeferredValue, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, SaveText } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { meta } from './meta'

const EXAMPLE = `<style>
  body { font-family: sans-serif; padding: 24px }
  .button { background: #0a7; color: white; padding: 10px 16px; border-radius: 6px }
</style>
<h1>Hello</h1>
<p>Change this HTML and watch the page follow.</p>
<a class="button" href="#">A button</a>`

const WIDTHS = { phone: 375, tablet: 768, full: undefined }

/** What the page asks for that is not going to happen here. */
function missing(html: string): string[] {
  const notes: string[] = []
  if (/<script\b|<[a-z][^>]*\son[a-z]+\s*=/i.test(html)) notes.push('The scripts in it do not run.')
  if (
    /<(?:img|image|use|link|iframe|video|audio|source|embed|object|input|table|td|th|body)\b[^>]*\s(?:src|(?:xlink:)?href|srcset|poster|data|background)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(
      html,
    ) ||
    /url\(\s*["']?(?:https?:)?\/\/|@import/i.test(html)
  ) {
    notes.push('Pictures, fonts and styles from other sites are not loaded.')
  }
  return notes
}

export default function HtmlViewerTool() {
  const [html, setHtml] = useState(EXAMPLE)
  const [width, setWidth] = useState<keyof typeof WIDTHS>('full')
  const settled = useDeferredValue(html)

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <>
          <SourceBox
            label="HTML"
            value={html}
            onChange={setHtml}
            rows={11}
            accept=".html,.htm,.txt,text/html"
            placeholder="<h1>Hello</h1>"
          />
          <Field label="Width">
            <Segmented
              label="Width"
              value={width}
              onChange={setWidth}
              options={[
                { value: 'phone', label: 'Phone' },
                { value: 'tablet', label: 'Tablet' },
                { value: 'full', label: 'Full' },
              ]}
            />
          </Field>
        </>
      }
      resultLabel="B · The page"
      resultMeta={
        html.trim() ? <SaveText text={html} name="page.html" type="text/html" /> : undefined
      }
      footnote="Drawn in a sealed frame in this tab"
    >
      {settled.trim() ? (
        <>
          <Notes notes={missing(settled)} />
          <div className="mt-3.5 overflow-x-auto">
            {/* an empty sandbox: no scripts, no forms, no links that lead away */}
            <iframe
              title="The page"
              sandbox=""
              srcDoc={`<base target="_blank">${settled}`}
              style={{ width: WIDTHS[width] ?? '100%' }}
              className="mx-auto block h-[560px] border border-line bg-white"
            />
          </div>
        </>
      ) : (
        <Hint>Paste some HTML, and the page shows here.</Hint>
      )}
    </LiveLayout>
  )
}
