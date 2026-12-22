import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-palette',
  code: 'IMG-28',
  title: 'Colour Palette',
  summary: 'Pull the main colours out of a picture, ready to copy.',
  category: 'image',
  group: 'Make',
  accept: IMAGE_ACCEPT,
  multiple: false,
}
