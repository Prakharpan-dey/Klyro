import { IMAGE_ACCEPT, type ToolMeta } from '../types'

export const meta: ToolMeta = {
  slug: 'image-rotate',
  code: 'IMG-07',
  title: 'Rotate & Flip',
  summary: 'Turn sideways photos the right way up.',
  category: 'image',
  group: 'Image',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
