import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-analyzer',
  code: 'DAT-16',
  title: 'Analyse CSV',
  summary: 'Totals, averages, gaps and extremes by column.',
  category: 'data',
  group: 'CSV',
  words: 'median mean analyze statistics stats summary profile average',
  accept: TABLE_ACCEPT,
  multiple: true,
}
