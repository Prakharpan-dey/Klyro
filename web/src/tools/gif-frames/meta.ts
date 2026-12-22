import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'gif-frames',
  code: 'IMG-26',
  title: 'GIF Frames',
  summary: 'Pull every frame out of an animated GIF as PNGs.',
  category: 'image',
  group: 'Animate',
  accept: ['image/gif'],
  multiple: false,
}
