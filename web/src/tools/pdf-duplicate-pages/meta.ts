import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-duplicate-pages',
  code: 'PDF-65',
  title: 'Duplicate Pages',
  summary: 'Repeat every page, or only the ones you choose.',
  category: 'pdf',
  group: 'Pages',
  accept: PDF_ACCEPT,
  multiple: true,
}
