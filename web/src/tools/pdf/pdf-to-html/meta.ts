import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-to-html',
  code: 'PDF-81',
  title: 'PDF → HTML',
  summary: 'A web page from a PDF: flowing text, or pages that look like the original.',
  category: 'pdf',
  group: 'Convert',
  words: 'web page website convert export htm',
  accept: PDF_ACCEPT,
  multiple: true,
}
