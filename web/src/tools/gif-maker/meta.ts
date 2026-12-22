import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'gif-maker',
  code: 'IMG-25',
  title: 'GIF Maker',
  summary: 'Turn a set of pictures into an animated GIF.',
  category: 'image',
  group: 'Animate',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
