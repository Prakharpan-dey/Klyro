import { IMAGE_ACCEPT, SVG_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'favicon-generator',
  code: 'IMG-27',
  title: 'Favicon Generator',
  summary: 'One logo in, favicon.ico, app icons and a web manifest out.',
  category: 'image',
  group: 'Make',
  alsoIn: ['dev'],
  accept: [...IMAGE_ACCEPT, ...SVG_ACCEPT],
  multiple: false,
}
