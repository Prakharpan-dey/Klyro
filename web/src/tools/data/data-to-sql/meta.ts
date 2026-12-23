import { ROWS_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'data-to-sql',
  code: 'DAT-07',
  title: 'CSV/JSON → SQL',
  summary: 'Write the table and its rows for your database.',
  category: 'data',
  group: 'Convert',
  words: 'insert database postgres mysql sqlite tsv',
  alsoIn: ['dev'],
  accept: ROWS_ACCEPT,
  multiple: true,
}
