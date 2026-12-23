import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-to-excel',
  code: 'DAT-03',
  title: 'CSV → Excel',
  summary: 'Make a real workbook, with codes and zeros intact.',
  category: 'data',
  group: 'Convert',
  words: 'xlsx tsv convert spreadsheet',
  accept: TABLE_ACCEPT,
  multiple: true,
}
