import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-border',
  code: 'IMG-17',
  title: 'Border',
  summary: 'Frame pictures with padding, a border and a shadow.',
  category: 'image',
  group: 'Edit',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
