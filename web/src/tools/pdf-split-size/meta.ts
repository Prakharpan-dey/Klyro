import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-split-size',
  code: 'PDF-68',
  title: 'Split by Size',
  summary: 'Cut a PDF into parts that each stay under a size limit.',
  category: 'pdf',
  group: 'Pages',
  accept: PDF_ACCEPT,
  multiple: true,
}
