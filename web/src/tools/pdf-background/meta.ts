import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-background',
  code: 'PDF-76',
  title: 'Background',
  summary: 'Put a colour or a picture behind every page, or only the ones you choose.',
  category: 'pdf',
  group: 'Stamps',
  accept: PDF_ACCEPT,
  multiple: true,
}
