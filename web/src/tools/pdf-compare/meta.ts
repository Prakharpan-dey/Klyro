import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-compare',
  code: 'PDF-61',
  title: 'Compare',
  summary: 'See exactly what changed between two versions.',
  category: 'pdf',
  group: 'Inspect',
  accept: PDF_ACCEPT,
  multiple: true,
}
