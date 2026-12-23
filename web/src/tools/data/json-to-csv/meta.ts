import { JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'json-to-csv',
  code: 'DAT-02',
  title: 'JSON → CSV',
  summary: 'Turn records into a table, nested values and all.',
  category: 'data',
  group: 'Convert',
  words: 'jsonl table convert spreadsheet',
  accept: JSON_ACCEPT,
  multiple: true,
}
