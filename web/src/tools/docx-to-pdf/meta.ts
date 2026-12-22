import { DOCX_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'docx-to-pdf',
  code: 'PDF-51',
  title: 'Word → PDF',
  summary: 'Turn a .docx into a clean, readable PDF.',
  category: 'pdf',
  group: 'Convert',
  accept: DOCX_ACCEPT,
  multiple: true,
}
