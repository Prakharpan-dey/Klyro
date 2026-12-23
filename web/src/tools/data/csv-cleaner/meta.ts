import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-cleaner',
  code: 'DAT-10',
  title: 'Clean CSV',
  summary: 'Trim spaces, drop empty rows and fill the gaps.',
  category: 'data',
  group: 'CSV',
  words: 'trim spaces empty blank missing tsv',
  accept: TABLE_ACCEPT,
  multiple: true,
}
