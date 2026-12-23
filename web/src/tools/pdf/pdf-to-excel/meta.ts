import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-to-excel',
  code: 'PDF-44',
  title: 'PDF → Excel',
  summary: 'Turn a printed table into a sheet.',
  category: 'pdf',
  alsoIn: ['data'],
  group: 'Convert',
  words: 'csv xlsx spreadsheet',
  accept: PDF_ACCEPT,
  multiple: true,
}
