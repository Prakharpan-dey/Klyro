import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-redact',
  code: 'PDF-49',
  title: 'Redact',
  summary: 'Cover text and take it out of the file.',
  category: 'pdf',
  group: 'Secure',
  accept: PDF_ACCEPT,
  multiple: false,
}
