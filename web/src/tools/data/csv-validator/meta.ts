import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-validator',
  code: 'DAT-15',
  title: 'Validate CSV',
  summary: 'Find broken rows and quotes, with line numbers.',
  category: 'data',
  group: 'CSV',
  words: 'check lint errors broken',
  accept: TABLE_ACCEPT,
  multiple: true,
}
