import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-viewer',
  code: 'DAT-09',
  title: 'View, Sort & Filter',
  summary: 'Read a CSV as a table, then save the rows you need.',
  category: 'data',
  group: 'CSV',
  accept: TABLE_ACCEPT,
  multiple: false,
}
