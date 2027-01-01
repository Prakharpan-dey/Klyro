import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import {
  CodeIcon,
  LinkIcon,
  ListBulletsIcon,
  QuotesIcon,
  TextBIcon,
  TextHIcon,
  TextItalicIcon,
} from '@phosphor-icons/react'
import { CopyButton } from '@/components/tool/CopyButton'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, SaveText } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { Button } from '@/components/ui/button'
import { baseName } from '@/ops/names'
import { count } from '@/ops/dev/made'
import { wordsOf } from '@/ops/text/words'
import { markdownToHtml, pageOf } from '@/ops/text/markdown/toHtml'
import { meta } from './meta'

const EXAMPLE = `# Hello

Write **Markdown** here, and the page *follows*.

- [x] a list with boxes
- [ ] a [link](https://example.com)

| Fruit | Price |
| ----- | ----: |
| Apple |  1.20 |

> A quote, and some \`code\`.
`

/** What each button puts around the selection, or in front of its lines. */
const BUTTONS = [
  { name: 'Bold', icon: TextBIcon, around: ['**', '**'], empty: 'bold' },
  { name: 'Italic', icon: TextItalicIcon, around: ['*', '*'], empty: 'italic' },
  { name: 'Code', icon: CodeIcon, around: ['`', '`'], empty: 'code' },
  { name: 'Link', icon: LinkIcon, around: ['[', '](https://)'], empty: 'words' },
  { name: 'Heading', icon: TextHIcon, front: '## ' },
  { name: 'List', icon: ListBulletsIcon, front: '- ' },
  { name: 'Quote', icon: QuotesIcon, front: '> ' },
] as const

/** Things a page can hold that have no place in a preview, scripts first of all. */
// animations are among them, as one can give a link back the address taken from it below
const LEFT_OUT =
  'script, meta, base, link, iframe, frame, frameset, object, embed, portal, set, animate, animateMotion, animateTransform'
const LINKS = 'a, area'

/**
 * The page, in a frame that may not run anything. It is changed in place and
 * not loaded again, or it would jump to the top at every key.
 */
function Page({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  /**
   * Where the page goes. It is held on to and never looked up: a picture named
   * "body" would otherwise be what the frame gives for its body.
   */
  const [round, setRound] = useState(0)
  const [holder, setHolder] = useState<HTMLElement>()
  // the frame keeps its first document for as long as it is there
  const [empty] = useState(() => pageOf('', 'Preview'))
  useEffect(() => {
    if (!holder) return
    // read in a template first, where nothing in it can load or run
    const read = document.createElement('template')
    read.innerHTML = html
    const { content } = read
    for (const each of content.querySelectorAll(LEFT_OUT)) each.remove()
    for (const link of content.querySelectorAll(LINKS)) {
      // following a link would replace the preview with whatever it leads to
      const to = link.getAttribute('href') ?? link.getAttribute('xlink:href')
      link.removeAttribute('href')
      link.removeAttribute('xlink:href')
      if (to === null) continue
      link.classList.add('to')
      // its own title could claim to lead somewhere else
      link.setAttribute('title', to)
      if (to.startsWith('#')) link.setAttribute('data-to', to.slice(1))
    }
    holder.replaceChildren(content)
  }, [html, holder])

  const load = () => {
    const page = frame.current?.contentDocument
    if (!page?.body) {
      // it went somewhere after all, so it starts again
      setRound(round + 1)
      return
    }
    const made = page.createElement('main')
    const style = page.createElement('style')
    style.textContent = '.to { color: #0550ae; text-decoration: underline; cursor: pointer }'
    page.head.append(style)
    page.body.append(made)
    // links inside the text still lead to their heading
    made.addEventListener('click', (event) => {
      const id = (event.target as Element).closest('[data-to]')?.getAttribute('data-to')
      if (!id) return
      const wanted = [id, decode(id)]
      const all = Array.from(made.querySelectorAll('[id]'))
      all.find((each) => wanted.includes(each.id))?.scrollIntoView()
    })
    setHolder(made)
  }

  return (
    <iframe
      key={round}
      ref={frame}
      title="The page"
      // no scripts, forms or windows of its own; same origin only so that it can be written to
      sandbox="allow-same-origin"
      srcDoc={empty}
      onLoad={load}
      className="mt-3.5 block h-[640px] w-full border border-line bg-white"
    />
  )
}

function decode(id: string): string {
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}

export default function MarkdownEditorTool() {
  const [text, setText] = useState(EXAMPLE)
  const [name, setName] = useState('page')
  const area = useRef<HTMLTextAreaElement>(null)
  const settled = useDeferredValue(text)
  const made = useMemo(
    () => markdownToHtml(settled, { page: false, ids: true, html: true }),
    [settled],
  )
  const words = useMemo(() => {
    let n = 0
    for (const _ of wordsOf(settled)) n++
    return n
  }, [settled])
  const away = /<img\b[^>]*\ssrc\s*=\s*["']?(?:https?:)?\/\//i.test(made.text)

  const press = (button: (typeof BUTTONS)[number]) => {
    const box = area.current
    if (!box) return
    box.focus()
    const { value } = box
    let { selectionStart: from, selectionEnd: to } = box
    // marks next to a space are not read as marks, and a line end is not a part of its line
    while (to > from && /\s/.test(value[to - 1])) to--
    while (from < to && /\s/.test(value[from])) from++
    let put: string
    let start = from
    let select: [number, number]
    if ('around' in button) {
      const [before, after] = button.around
      const inside = value.slice(from, to) || button.empty
      put = before + inside + after
      select = [from + before.length, from + before.length + inside.length]
    } else {
      // whole lines, from the start of the first one
      start = value.lastIndexOf('\n', from - 1) + 1
      put = value
        .slice(start, to)
        .split('\n')
        .map((line) => button.front + line)
        .join('\n')
      select = [start + put.length, start + put.length]
    }
    box.setSelectionRange(start, to)
    // this way the change can be undone with the keyboard; the other way it cannot
    if (!document.execCommand('insertText', false, put)) {
      setText(value.slice(0, start) + put + value.slice(to))
      setTimeout(() => box.setSelectionRange(...select))
      return
    }
    box.setSelectionRange(...select)
  }

  return (
    <LiveLayout
      meta={meta}
      settingsLabel="A · Markdown"
      resultLabel="B · The page"
      settings={
        <div className="flex flex-col gap-2.5">
          <div role="group" aria-label="Insert" className="flex flex-wrap gap-1">
            {BUTTONS.map((button) => (
              <Button
                key={button.name}
                variant="outline"
                size="icon-sm"
                title={button.name}
                aria-label={button.name}
                onClick={() => press(button)}
              >
                <button.icon />
              </Button>
            ))}
          </div>
          <SourceBox
            label="Markdown"
            value={text}
            onChange={setText}
            onName={(file) => setName(baseName(file))}
            rows={26}
            most={1}
            prose
            area={area}
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            placeholder="# A heading"
          />
          <p className="font-sans text-[12.5px] leading-relaxed text-faint">
            {count(words, 'word')}
          </p>
        </div>
      }
      resultMeta={
        text.trim() ? (
          <span className="flex flex-wrap items-center gap-2">
            <CopyButton value={made.text} label="the HTML">
              HTML
            </CopyButton>
            <SaveText text={text} name={`${name}.md`} type="text/markdown">
              .MD
            </SaveText>
            <SaveText text={pageOf(made.text, name)} name={`${name}.html`} type="text/html">
              .HTML
            </SaveText>
          </span>
        ) : undefined
      }
      footnote="Nothing is kept: save your text before you leave"
    >
      {settled.trim() ? (
        <>
          <Notes
            notes={[
              ...made.notes,
              ...(away
                ? ['Pictures from other sites are not loaded here. They are in the saved page.']
                : []),
            ]}
          />
          <Page html={made.text} />
        </>
      ) : (
        <Hint>Write some Markdown, and the page shows here.</Hint>
      )}
    </LiveLayout>
  )
}
