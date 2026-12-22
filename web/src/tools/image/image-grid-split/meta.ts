import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-grid-split',
  code: 'IMG-23',
  title: 'Split Into Grid',
  summary: 'Cut one picture into equal tiles, rows by columns.',
  category: 'image',
  group: 'Combine',
  accept: IMAGE_ACCEPT,
  multiple: false,
}
