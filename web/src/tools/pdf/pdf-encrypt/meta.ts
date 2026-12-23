import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-encrypt',
  code: 'PDF-39',
  title: 'Encrypt',
  summary: 'Lock a PDF with a password.',
  category: 'pdf',
  group: 'Secure',
  words: 'protect password lock secure',
  accept: PDF_ACCEPT,
  multiple: true,
}
