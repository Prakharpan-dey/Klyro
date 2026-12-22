import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-straighten',
  code: 'IMG-16',
  title: 'Straighten',
  summary: 'Level a tilted horizon or a crooked scan.',
  category: 'image',
  group: 'Edit',
  accept: IMAGE_ACCEPT,
  multiple: false,
}
