import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-blur',
  code: 'IMG-13',
  title: 'Blur',
  summary: 'Soften a whole picture into a backdrop.',
  category: 'image',
  group: 'Adjust',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
