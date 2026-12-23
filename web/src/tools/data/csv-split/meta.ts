import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-split',
  code: 'DAT-14',
  title: 'Split CSV',
  summary: 'Cut a file by rows, into parts, or by a column.',
  category: 'data',
  group: 'CSV',
  words: 'cut chunks divide',
  accept: TABLE_ACCEPT,
  multiple: true,
}
