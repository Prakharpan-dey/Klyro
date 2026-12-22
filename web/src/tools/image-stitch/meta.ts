import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-stitch',
  code: 'IMG-22',
  title: 'Stitch Images',
  summary: 'Join pictures side by side, stacked, or in a grid.',
  category: 'image',
  group: 'Combine',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
