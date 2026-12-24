import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'batch-rename',
  code: 'FIL-09',
  title: 'Rename Files',
  summary: 'New names for many files at once, with numbers, dates or other words.',
  category: 'files',
  group: 'Files',
  words: 'batch bulk rename multiple files renamer numbering sequence photos prefix suffix',
  accept: ANY_ACCEPT,
  multiple: true,
}
