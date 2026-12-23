import { HTML_ACCEPT, TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'html-to-markdown',
  code: 'TXT-18',
  title: 'HTML → Markdown',
  summary: 'A web page, or text copied from one, as Markdown.',
  category: 'text',
  group: 'Markdown',
  words:
    'html to md convert webpage to markdown google docs to markdown copy as markdown website to markdown rich text to markdown word to markdown',
  accept: [...HTML_ACCEPT, ...TEXT_ACCEPT],
  multiple: true,
}
