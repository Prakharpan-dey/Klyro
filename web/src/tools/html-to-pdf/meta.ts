import { HTML_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'html-to-pdf',
  code: 'PDF-56',
  title: 'HTML → PDF',
  summary: 'Turn a saved web page into a document.',
  category: 'pdf',
  group: 'Convert',
  accept: HTML_ACCEPT,
  multiple: true,
}
