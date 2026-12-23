import { TABLE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'csv-to-json',
  code: 'DAT-01',
  title: 'CSV → JSON',
  summary: 'Turn table rows into JSON records, lists or JSON Lines.',
  category: 'data',
  group: 'Convert',
  words: 'tsv jsonl convert',
  accept: TABLE_ACCEPT,
  multiple: true,
}
