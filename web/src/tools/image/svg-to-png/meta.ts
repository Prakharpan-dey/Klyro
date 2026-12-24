import { SVG_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'svg-to-png',
  code: 'IMG-09',
  title: 'SVG → PNG',
  summary: 'Turn SVG icons and logos into sharp PNG, JPG or WebP at any size.',
  category: 'image',
  group: 'Optimise',
  alsoIn: ['design'],
  accept: SVG_ACCEPT,
  multiple: true,
}
