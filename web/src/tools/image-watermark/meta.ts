import { IMAGE_ACCEPT, type ToolMeta } from '../types'

export const meta: ToolMeta = {
  slug: 'image-watermark',
  code: 'IMG-08',
  title: 'Watermark',
  summary: 'Stamp text across photos before sharing.',
  category: 'image',
  group: 'Image',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
