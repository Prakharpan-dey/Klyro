import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-round-corners',
  code: 'IMG-18',
  title: 'Round Corners',
  summary: 'Soften the corners, or cut a picture into a circle.',
  category: 'image',
  group: 'Edit',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
