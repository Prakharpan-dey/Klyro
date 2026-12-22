import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-form-data',
  code: 'PDF-74',
  title: 'Form Data',
  summary: 'Save the answers in filled forms as one table.',
  category: 'pdf',
  group: 'Inspect',
  accept: PDF_ACCEPT,
  multiple: true,
}
