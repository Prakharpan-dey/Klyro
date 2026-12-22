import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-single-page',
  code: 'PDF-69',
  title: 'Single Long Page',
  summary: 'Join all pages into one long page you can scroll.',
  category: 'pdf',
  group: 'Pages',
  accept: PDF_ACCEPT,
  multiple: true,
}
