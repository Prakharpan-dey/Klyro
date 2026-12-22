import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-add-margins',
  code: 'PDF-66',
  title: 'Add Margins',
  summary: 'Add blank space around every page, with room for binding.',
  category: 'pdf',
  group: 'Pages',
  accept: PDF_ACCEPT,
  multiple: true,
}
