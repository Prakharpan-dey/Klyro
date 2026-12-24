import { IMAGE_ACCEPT, SVG_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'favicon-generator',
  code: 'IMG-27',
  title: 'Favicon Generator',
  summary: 'A logo, a letter or an emoji in; favicon.ico, app icons and a web manifest out.',
  category: 'image',
  group: 'Make',
  alsoIn: ['dev', 'design'],
  words:
    'app icon generator ios android launcher play store app store icon text favicon letter emoji favicon',
  accept: [...IMAGE_ACCEPT, ...SVG_ACCEPT],
  multiple: false,
}
