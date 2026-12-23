import { PDF_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pdf-to-images',
  code: 'PDF-05',
  title: 'PDF → Images',
  summary: 'Every page as a JPG or PNG.',
  category: 'pdf',
  group: 'Convert',
  words: 'jpg jpeg png picture',
  accept: PDF_ACCEPT,
  multiple: true,
}
