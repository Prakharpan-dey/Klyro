import { CSV_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-to-pdf',
  code: 'PDF-58',
  title: 'CSV → PDF',
  summary: 'Print a CSV export as a ruled table.',
  category: 'pdf',
  alsoIn: ['data'],
  group: 'Convert',
  accept: CSV_ACCEPT,
  multiple: true,
}
