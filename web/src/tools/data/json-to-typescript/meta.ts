import { JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'json-to-typescript',
  code: 'DAT-08',
  title: 'JSON → TypeScript',
  summary: 'Get types that fit your data, from a sample.',
  category: 'data',
  group: 'Convert',
  words: 'types interface ts',
  alsoIn: ['dev'],
  accept: JSON_ACCEPT,
  multiple: true,
}
