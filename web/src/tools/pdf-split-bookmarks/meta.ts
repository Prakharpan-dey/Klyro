import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-split-bookmarks',
  code: 'PDF-67',
  title: 'Split by Bookmarks',
  summary: 'One file per chapter, named after its bookmark.',
  category: 'pdf',
  group: 'Pages',
  accept: PDF_ACCEPT,
  multiple: false,
}
