import { IMAGE_ACCEPT, type ToolMeta } from '../types'

export const meta: ToolMeta = {
  slug: 'image-compare',
  code: 'IMG-24',
  title: 'Compare Images',
  summary: 'Spot every pixel that changed between two pictures.',
  category: 'image',
  group: 'Combine',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
