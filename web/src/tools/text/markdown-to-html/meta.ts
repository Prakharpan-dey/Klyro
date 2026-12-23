import { MARKDOWN_ACCEPT, TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'markdown-to-html',
  code: 'TXT-17',
  title: 'Markdown → HTML',
  summary: 'Clean HTML from Markdown, as a piece or a whole page.',
  category: 'text',
  group: 'Markdown',
  words: 'md to html convert markdown readme to html markdown converter',
  accept: [...MARKDOWN_ACCEPT, ...TEXT_ACCEPT],
  multiple: true,
}
