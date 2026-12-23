import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-merge',
  code: 'DAT-13',
  title: 'Merge CSV Files',
  summary: 'Stack files into one, or join two on a column.',
  category: 'data',
  group: 'CSV',
  words: 'combine join append lookup vlookup',
  accept: TABLE_ACCEPT,
  multiple: true,
}
