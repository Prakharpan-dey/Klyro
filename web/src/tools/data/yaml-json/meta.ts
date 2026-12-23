import { YAML_JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'yaml-json',
  code: 'DAT-06',
  title: 'YAML ↔ JSON',
  summary: 'Convert either way, with numbers kept as written.',
  category: 'data',
  group: 'Convert',
  words: 'yml convert config',
  alsoIn: ['dev'],
  accept: YAML_JSON_ACCEPT,
  multiple: true,
}
