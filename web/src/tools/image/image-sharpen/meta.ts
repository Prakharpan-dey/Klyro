import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-sharpen',
  code: 'IMG-12',
  title: 'Sharpen',
  summary: 'Crisp up soft photos and blurry scans.',
  category: 'image',
  group: 'Adjust',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
