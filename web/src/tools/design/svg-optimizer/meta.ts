import { SVG_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'svg-optimizer',
  code: 'DES-06',
  title: 'SVG Optimizer',
  summary: 'Make SVG files smaller without a visible change, and see what is in them.',
  category: 'design',
  group: 'Files',
  words:
    'svg optimizer svg minifier compress svg minify svg clean svg reduce svg size svg cleaner remove metadata inkscape illustrator figma svg viewer inspector sanitize svg',
  accept: SVG_ACCEPT,
  multiple: true,
}
