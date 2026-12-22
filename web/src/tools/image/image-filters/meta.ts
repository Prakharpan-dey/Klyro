import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-filters',
  code: 'IMG-11',
  title: 'Filters',
  summary: 'Black and white, sepia, duotone and other looks.',
  category: 'image',
  group: 'Adjust',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
