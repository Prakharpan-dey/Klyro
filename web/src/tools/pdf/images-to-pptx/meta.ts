import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'images-to-pptx',
  code: 'PDF-60',
  title: 'Images → PowerPoint',
  summary: 'Build a slide deck from photos, in order.',
  category: 'pdf',
  group: 'Convert',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
