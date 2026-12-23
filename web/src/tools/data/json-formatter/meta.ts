import { JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'json-formatter',
  code: 'DAT-19',
  title: 'Format JSON',
  summary: 'Tidy, shrink, sort and check JSON.',
  category: 'data',
  group: 'JSON',
  words:
    'pretty print validate json check json pretty beautify minify validate validator lint sort',
  alsoIn: ['dev'],
  accept: JSON_ACCEPT,
  multiple: true,
}
