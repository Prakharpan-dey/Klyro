import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'sort-lines',
  code: 'TXT-08',
  title: 'Sort Lines',
  summary: 'Put lines in order by alphabet, number, length or date, or shuffle them.',
  category: 'text',
  group: 'Lines',
  words:
    'sort text alphabetize alphabetical order sort list numerically reverse lines shuffle lines randomize list random order natural sort line sorter',
  accept: TEXT_ACCEPT,
  multiple: true,
}
