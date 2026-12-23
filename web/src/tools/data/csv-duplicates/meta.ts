import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-duplicates',
  code: 'DAT-11',
  title: 'Remove Duplicates',
  summary: 'Find repeated rows, by every column or a few.',
  category: 'data',
  group: 'CSV',
  words: 'dedupe unique repeated csv',
  accept: TABLE_ACCEPT,
  multiple: true,
}
