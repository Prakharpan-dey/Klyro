import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'sprite-sheet',
  code: 'IMG-32',
  title: 'Sprite & Contact Sheet',
  summary: 'Many pictures on one sheet, with CSS for a web page or with names for print.',
  category: 'image',
  group: 'Combine',
  words:
    'css sprites generator texture packer atlas icons spritesheet thumbnails proof sheet index print photos pdf',
  alsoIn: ['design'],
  accept: IMAGE_ACCEPT,
  multiple: true,
}
