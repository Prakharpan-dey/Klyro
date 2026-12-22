import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-rotate',
  code: 'IMG-07',
  title: 'Rotate & Flip',
  summary: 'Turn sideways photos the right way up.',
  category: 'image',
  group: 'Edit',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
