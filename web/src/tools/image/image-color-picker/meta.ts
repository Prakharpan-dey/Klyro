import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-color-picker',
  code: 'IMG-29',
  title: 'Colour Picker',
  summary: 'Point at any pixel and get its HEX, RGB, HSL and CMYK.',
  category: 'image',
  group: 'Make',
  alsoIn: ['design'],
  accept: IMAGE_ACCEPT,
  multiple: false,
}
