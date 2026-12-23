import { MARKDOWN_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'markdown-to-pdf',
  code: 'PDF-79',
  title: 'Markdown → PDF',
  summary: 'Turn a Markdown file, or text you type, into a tidy PDF.',
  category: 'pdf',
  group: 'Convert',
  alsoIn: ['text'],
  accept: MARKDOWN_ACCEPT,
  multiple: false,
}
