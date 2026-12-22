import { EPUB_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'epub-to-pdf',
  code: 'PDF-54',
  title: 'EPUB → PDF',
  summary: 'Lay an ebook out as a readable PDF.',
  category: 'pdf',
  group: 'Convert',
  accept: EPUB_ACCEPT,
  multiple: true,
}
