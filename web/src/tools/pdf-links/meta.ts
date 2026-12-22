import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-links',
  code: 'PDF-73',
  title: 'Links',
  summary: 'List every link, save them as CSV, or remove them.',
  category: 'pdf',
  group: 'Inspect',
  accept: PDF_ACCEPT,
  multiple: true,
}
