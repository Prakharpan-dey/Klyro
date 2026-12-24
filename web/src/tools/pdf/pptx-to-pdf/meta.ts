import { PPTX_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'pptx-to-pdf',
  code: 'PDF-80',
  title: 'PowerPoint → PDF',
  summary: 'Slides as PDF pages, with their text, pictures, shapes and tables.',
  category: 'pdf',
  group: 'Convert',
  words: 'ppt to pdf pptx presentation slides deck convert powerpoint',
  accept: PPTX_ACCEPT,
  multiple: true,
}
