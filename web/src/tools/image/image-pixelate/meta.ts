import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-pixelate',
  code: 'IMG-14',
  title: 'Pixelate',
  summary: 'Turn a picture into big square blocks.',
  category: 'image',
  group: 'Adjust',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
