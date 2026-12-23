import { MARKDOWN_ACCEPT, TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'markdown-formatter',
  code: 'TXT-21',
  title: 'Format Markdown',
  summary: 'Even lists, spacing, tables and line breaks.',
  category: 'text',
  group: 'Markdown',
  words: 'markdown beautifier prettier markdown tidy md format readme lint markdown pretty print',
  accept: [...MARKDOWN_ACCEPT, ...TEXT_ACCEPT],
  multiple: true,
}
