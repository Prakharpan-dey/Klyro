import { ODT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'odt-to-pdf',
  code: 'PDF-52',
  title: 'ODT → PDF',
  summary: 'Turn a LibreOffice document into a PDF.',
  category: 'pdf',
  group: 'Convert',
  accept: ODT_ACCEPT,
  multiple: true,
}
