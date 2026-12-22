import { RTF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'rtf-to-pdf',
  code: 'PDF-57',
  title: 'RTF → PDF',
  summary: 'Convert rich text into a tidy PDF.',
  category: 'pdf',
  group: 'Convert',
  accept: RTF_ACCEPT,
  multiple: true,
}
