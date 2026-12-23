import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-chart',
  code: 'DAT-17',
  title: 'Chart from CSV',
  summary: 'Bar, line, area, scatter or pie, as PNG or SVG.',
  category: 'data',
  group: 'CSV',
  words: 'graph plot diagram scatter',
  accept: TABLE_ACCEPT,
  multiple: false,
}
