import { MARKDOWN_ACCEPT, TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'markdown-toc',
  code: 'TXT-20',
  title: 'Table of Contents',
  summary: 'A list of links to the headings of a Markdown file.',
  category: 'text',
  group: 'Markdown',
  words: 'markdown toc generator readme table of contents github toc heading links index',
  accept: [...MARKDOWN_ACCEPT, ...TEXT_ACCEPT],
  multiple: true,
}
