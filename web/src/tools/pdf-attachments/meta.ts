import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-attachments',
  code: 'PDF-71',
  title: 'Attachments',
  summary: 'List, save, add and remove files inside a PDF.',
  category: 'pdf',
  group: 'Inspect',
  accept: PDF_ACCEPT,
  multiple: false,
}
