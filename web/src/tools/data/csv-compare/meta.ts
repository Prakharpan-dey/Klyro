import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-compare',
  code: 'DAT-18',
  title: 'Compare CSV Files',
  summary: 'See added, removed and changed rows.',
  category: 'data',
  group: 'CSV',
  words: 'diff difference changes',
  accept: TABLE_ACCEPT,
  multiple: true,
}
