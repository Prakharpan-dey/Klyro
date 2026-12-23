import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'compare-lists',
  code: 'TXT-12',
  title: 'Compare Lists',
  summary: 'What is only in one list, only in the other, or in both.',
  category: 'text',
  group: 'Lines',
  words:
    'compare two lists list difference intersection union common items missing items find differences between two columns list diff',
  input: 'none',
  accept: [],
  multiple: false,
}
