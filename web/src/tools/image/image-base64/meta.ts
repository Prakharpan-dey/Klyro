import { IMAGE_ACCEPT, SVG_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-base64',
  code: 'IMG-30',
  title: 'Image to Base64',
  summary: 'Turn a picture into a data URI, or paste base64 to get the picture back.',
  category: 'image',
  group: 'Make',
  alsoIn: ['dev'],
  accept: [...IMAGE_ACCEPT, ...SVG_ACCEPT, 'image/x-icon', 'image/vnd.microsoft.icon'],
  multiple: false,
}
