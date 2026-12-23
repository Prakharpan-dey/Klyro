import { JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'json-viewer',
  code: 'DAT-20',
  title: 'JSON Tree Viewer',
  summary: 'Unfold, search and copy paths in any JSON.',
  category: 'data',
  group: 'JSON',
  words: 'browse explore jsonl',
  alsoIn: ['dev'],
  accept: JSON_ACCEPT,
  multiple: false,
}
