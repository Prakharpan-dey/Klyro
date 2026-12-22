import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-deskew',
  code: 'PDF-78',
  title: 'Deskew',
  summary: 'Straighten tilted scans, page by page.',
  category: 'pdf',
  group: 'Optimise',
  accept: PDF_ACCEPT,
  multiple: true,
}
