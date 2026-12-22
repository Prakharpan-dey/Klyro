import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-crop',
  code: 'IMG-06',
  title: 'Crop',
  summary: 'Trim a photo to the part that matters.',
  category: 'image',
  group: 'Edit',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
