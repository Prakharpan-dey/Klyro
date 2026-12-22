import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-inspector',
  code: 'PDF-72',
  title: 'Inspector',
  summary: 'See the fonts, images and page sizes, and what takes up the space.',
  category: 'pdf',
  group: 'Inspect',
  accept: PDF_ACCEPT,
  multiple: false,
}
