import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-logo',
  code: 'PDF-77',
  title: 'Logo',
  summary: 'Place a logo or a picture watermark on the pages of one or many PDFs.',
  category: 'pdf',
  group: 'Stamps',
  accept: PDF_ACCEPT,
  multiple: true,
}
