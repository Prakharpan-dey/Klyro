import { YAML_JSON_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'yaml-json',
  code: 'DAT-06',
  title: 'YAML ↔ JSON',
  summary: 'Convert either way, with numbers kept as written.',
  category: 'data',
  group: 'Convert',
  accept: YAML_JSON_ACCEPT,
  multiple: true,
}
