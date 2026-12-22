import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-permissions',
  code: 'PDF-75',
  title: 'Permissions',
  summary: 'See and change what a PDF allows: print, copy, edit.',
  category: 'pdf',
  group: 'Secure',
  accept: PDF_ACCEPT,
  multiple: false,
}
