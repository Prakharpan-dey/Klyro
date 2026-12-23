import { JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'json-flatten',
  code: 'DAT-22',
  title: 'Flatten JSON',
  summary: 'Nested keys to one level, and back again.',
  category: 'data',
  group: 'JSON',
  words: 'unflatten nested',
  accept: JSON_ACCEPT,
  multiple: true,
}
