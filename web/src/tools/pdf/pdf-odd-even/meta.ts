import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-odd-even',
  code: 'PDF-64',
  title: 'Odd & Even Pages',
  summary: 'Save the odd pages and the even pages as separate files.',
  category: 'pdf',
  group: 'Pages',
  accept: PDF_ACCEPT,
  multiple: true,
}
