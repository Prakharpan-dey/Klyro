import { JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'json-schema',
  code: 'DAT-23',
  title: 'JSON Schema',
  summary: 'Check data against a schema, or make one.',
  category: 'data',
  group: 'JSON',
  words: 'validate schema validator generate draft',
  alsoIn: ['dev'],
  accept: JSON_ACCEPT,
  multiple: true,
}
