import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-adjust',
  code: 'IMG-10',
  title: 'Adjust',
  summary: 'Fix brightness, contrast, colour and warmth.',
  category: 'image',
  group: 'Adjust',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
