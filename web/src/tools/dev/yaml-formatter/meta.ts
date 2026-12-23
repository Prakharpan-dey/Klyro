import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'yaml-formatter',
  code: 'DEV-12',
  title: 'Format YAML',
  summary: 'Tidy and check YAML, with its comments kept.',
  category: 'dev',
  group: 'Format',
  words:
    'yaml beautifier beautify validator validate lint yml checker pretty print kubernetes docker compose',
  alsoIn: ['data'],
  accept: ['.yaml', '.yml', 'application/yaml', 'text/plain'],
  multiple: true,
}
