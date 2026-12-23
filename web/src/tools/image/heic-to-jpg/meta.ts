import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'heic-to-jpg',
  code: 'IMG-05',
  title: 'HEIC → JPG',
  summary: 'Open iPhone photos anywhere.',
  category: 'image',
  group: 'Optimise',
  words: 'convert converter heif iphone photo jpeg png',
  accept: ['image/heic', 'image/heif'],
  multiple: true,
}
