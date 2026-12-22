import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-to-pptx',
  code: 'PDF-59',
  title: 'PDF → PowerPoint',
  summary: 'One slide per page, text in the notes.',
  category: 'pdf',
  group: 'Convert',
  accept: PDF_ACCEPT,
  multiple: true,
}
