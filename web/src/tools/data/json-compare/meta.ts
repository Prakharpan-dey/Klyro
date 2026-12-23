import { JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'json-compare',
  code: 'DAT-21',
  title: 'Compare JSON',
  summary: 'List what changed, whatever the key order.',
  category: 'data',
  group: 'JSON',
  words: 'diff difference changes',
  alsoIn: ['dev'],
  accept: JSON_ACCEPT,
  multiple: true,
}
