import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'css-formatter',
  code: 'DEV-09',
  title: 'Format CSS',
  summary: 'Tidy CSS, SCSS and Less, or minify CSS.',
  category: 'dev',
  group: 'Format',
  words: 'css beautifier beautify minify css minifier compress scss sass less pretty print',
  alsoIn: ['design'],
  accept: ['.css', '.scss', '.less', 'text/css', 'text/plain'],
  multiple: true,
}
