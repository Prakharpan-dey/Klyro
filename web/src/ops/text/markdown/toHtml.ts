import { spansText, type Block, type Span } from '../../office/markdown'
import { nestSpans, type Mark } from './spans'
import { headingIds, parseRich, splitFrontMatter } from './parse'

export interface MarkdownHtmlOptions {
  /** a whole page with a plain look, and not only the piece */
  page: boolean
  /** an id on each heading, so that links can lead to it */
  ids: boolean
  /** HTML in the Markdown goes through as it is; otherwise it shows as text */
  html: boolean
}

export const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const TAGS: Record<Exclude<Mark, 'link'>, string> = { italic: 'em', bold: 'strong', strike: 'del' }

export function spansHtml(spans: Span[], html = true): string {
  let out = ''
  nestSpans(spans, {
    open: (mark, { href, title }) => {
      const named = title ? ` title="${escapeText(title)}"` : ''
      out += mark === 'link' ? `<a href="${escapeText(href!)}"${named}>` : `<${TAGS[mark]}>`
    },
    close: (mark) => {
      out += mark === 'link' ? '</a>' : `</${TAGS[mark]}>`
    },
    text: (span) => {
      if (span.breaks) out += '<br />\n'
      else if (span.html) out += html ? span.text : escapeText(span.text)
      else if (span.code) out += `<code>${escapeText(span.text)}</code>`
      else if (span.src !== undefined) {
        const named = span.title && !span.href ? ` title="${escapeText(span.title)}"` : ''
        out += `<img src="${escapeText(span.src)}" alt="${escapeText(span.text)}"${named} />`
      } else out += escapeText(span.text)
    },
  })
  return out
}

export function blocksHtml(blocks: Block[], { ids, html }: Omit<MarkdownHtmlOptions, 'page'>) {
  const idOf = headingIds()
  const inline = (spans: Span[]) => spansHtml(spans, html)

  const write = (list: Block[], tight = false): string =>
    list
      .map((block, i) => {
        // in a tight list the words stand alone, without a paragraph around them
        if (tight && block.kind === 'paragraph') {
          return inline(block.spans) + (i < list.length - 1 ? '\n' : '')
        }
        return (tight && i && list[i - 1].kind !== 'paragraph' ? '' : '') + one(block)
      })
      .join('')

  const one = (block: Block): string => {
    switch (block.kind) {
      case 'heading': {
        const id = ids ? ` id="${escapeText(idOf(spansText(visible(block.spans))))}"` : ''
        return `<h${block.level}${id}>${inline(block.spans)}</h${block.level}>\n`
      }
      case 'paragraph':
        return `<p>${inline(block.spans)}</p>\n`
      case 'code': {
        const language = block.language?.split(/\s/)[0]
        const named = language ? ` class="language-${escapeText(language)}"` : ''
        return `<pre><code${named}>${escapeText(block.text)}${block.text ? '\n' : ''}</code></pre>\n`
      }
      case 'html':
        return html ? `${block.text}\n` : `<pre><code>${escapeText(block.text)}\n</code></pre>\n`
      case 'quote':
        return `<blockquote>\n${write(block.children)}</blockquote>\n`
      case 'rule':
        return '<hr />\n'
      case 'list': {
        const tag = block.ordered ? 'ol' : 'ul'
        const start = block.ordered && block.start !== 1 ? ` start="${block.start}"` : ''
        const items = block.items.map(({ checked, children }) => {
          const box =
            checked === undefined
              ? ''
              : `<input type="checkbox" disabled=""${checked ? ' checked=""' : ''} /> `
          const inside = write(children, block.tight)
          const [first] = children
          const flush = block.tight && (!first || first.kind === 'paragraph')
          // the box stands in the item's first paragraph and not above it
          const boxed =
            box && inside.startsWith('<p>') ? inside.replace('<p>', `<p>${box}`) : box + inside
          return `<li>${flush || !first ? '' : '\n'}${boxed}</li>\n`
        })
        return `<${tag}${start}>\n${items.join('')}</${tag}>\n`
      }
      case 'table': {
        const cell = (tag: 'th' | 'td', spans: Span[], i: number) => {
          const align = block.align[i]
          const set = align && align !== 'left' ? ` style="text-align: ${align}"` : ''
          return `<${tag}${set}>${inline(spans)}</${tag}>\n`
        }
        const row = (tag: 'th' | 'td', cells: Span[][]) =>
          `<tr>\n${block.head.map((_, i) => cell(tag, cells[i] ?? [], i)).join('')}</tr>\n`
        const body = block.rows.map((cells) => row('td', cells)).join('')
        return `<table>\n<thead>\n${row('th', block.head)}</thead>\n${body ? `<tbody>\n${body}</tbody>\n` : ''}</table>\n`
      }
    }
  }
  return write(blocks)
}

/** Without the tags and pictures in it. */
export const visible = (spans: Span[]) =>
  spans.filter(({ html, src }) => !html && src === undefined)

const STYLE = `body { max-width: 44rem; margin: 2rem auto; padding: 0 1rem; font: 1rem/1.6 system-ui, sans-serif; color: #222; background: #fff }
h1, h2, h3, h4, h5, h6 { line-height: 1.25 }
pre { padding: 1rem; overflow: auto; background: #f5f5f5 }
code { font-family: ui-monospace, Consolas, monospace; font-size: 0.9em }
blockquote { margin: 0; padding-left: 1rem; border-left: 4px solid #ddd; color: #555 }
table { border-collapse: collapse }
th, td { padding: 0.4rem 0.7rem; border: 1px solid #ccc }
img { max-width: 100% }`

export function pageOf(body: string, title: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(title)}</title>
<style>
${STYLE}
</style>
</head>
<body>
${body}</body>
</html>
`
}

const firstHeading = (blocks: Block[]): string | undefined => {
  const heading = blocks.find((block) => block.kind === 'heading')
  return heading?.kind === 'heading' ? spansText(visible(heading.spans)).trim() : undefined
}

export function markdownToHtml(
  source: string,
  options: MarkdownHtmlOptions,
  name = 'Page',
): { text: string; notes: string[] } {
  const { front, body } = splitFrontMatter(source)
  const blocks = parseRich(body)
  const made = blocksHtml(blocks, options)
  const notes: string[] = []
  if (front) notes.push('The settings at its top, between the two ---, are left out.')
  if (options.html && runs(made)) {
    notes.push('There is a script in it, which came from the Markdown and will run on a page.')
  }
  return { text: options.page ? pageOf(made, firstHeading(blocks) || name) : made, notes }
}

/** Whether HTML could run something. For telling, not for keeping anybody safe. */
export const runs = (html: string) =>
  /<script\b|<[a-z][^>]*\son[a-z]+\s*=|<iframe\b|=\s*["']?\s*javascript:/i.test(html)
