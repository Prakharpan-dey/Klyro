import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-transparent',
  code: 'IMG-20',
  title: 'Remove Background Colour',
  summary: 'Turn a flat white or coloured background transparent.',
  category: 'image',
  group: 'Edit',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
