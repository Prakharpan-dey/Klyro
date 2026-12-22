import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-watermark',
  code: 'IMG-08',
  title: 'Watermark',
  summary: 'Stamp text across photos before sharing.',
  category: 'image',
  group: 'Edit',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
