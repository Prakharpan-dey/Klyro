import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-columns',
  code: 'DAT-12',
  title: 'Edit Columns',
  summary: 'Pick, rename, reorder, split and join columns.',
  category: 'data',
  group: 'CSV',
  accept: TABLE_ACCEPT,
  multiple: false,
}
