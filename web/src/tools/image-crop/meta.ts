import { IMAGE_ACCEPT, type ToolMeta } from '../types'

export const meta: ToolMeta = {
  slug: 'image-crop',
  code: 'IMG-06',
  title: 'Crop',
  summary: 'Trim a photo to the part that matters.',
  category: 'image',
  group: 'Image',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
