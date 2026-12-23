import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'markdown-table',
  code: 'TXT-19',
  title: 'Markdown Table',
  summary: 'Make a table from a spreadsheet or CSV, or line up an untidy one.',
  category: 'text',
  group: 'Markdown',
  words:
    'markdown table generator csv to markdown excel to markdown google sheets to markdown table formatter align columns github table',
  accept: TEXT_ACCEPT,
  multiple: true,
}
