import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-delimiter',
  code: 'DAT-05',
  title: 'Change Separator',
  summary: 'Swap commas, semicolons, tabs and pipes in a CSV.',
  category: 'data',
  group: 'Convert',
  words: 'tsv delimiter comma semicolon tab convert',
  accept: TABLE_ACCEPT,
  multiple: true,
}
