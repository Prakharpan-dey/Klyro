import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-convert',
  code: 'IMG-03',
  title: 'Convert',
  summary: 'Switch between JPG, PNG, WebP and AVIF.',
  category: 'image',
  group: 'Optimise',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
