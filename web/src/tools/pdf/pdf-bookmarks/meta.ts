import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-bookmarks',
  code: 'PDF-70',
  title: 'Bookmarks',
  summary: 'Add, rename, nest, reorder and delete bookmarks.',
  category: 'pdf',
  group: 'Inspect',
  accept: PDF_ACCEPT,
  multiple: false,
}
