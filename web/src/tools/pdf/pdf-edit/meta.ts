import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-edit',
  code: 'PDF-63',
  title: 'Edit PDF',
  summary: 'Add text, pictures, shapes and whiteout anywhere on a page.',
  category: 'pdf',
  group: 'Stamps',
  accept: PDF_ACCEPT,
  multiple: false,
}
