import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-extract-images',
  code: 'PDF-62',
  title: 'Extract Images',
  summary: 'Pull the photos and graphics out of a PDF, at their own quality.',
  category: 'pdf',
  group: 'Convert',
  accept: PDF_ACCEPT,
  multiple: true,
}
