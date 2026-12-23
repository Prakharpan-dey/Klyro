import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'case-converter',
  code: 'TXT-03',
  title: 'Change Case',
  summary: 'Capitals, small letters, titles, sentences, camelCase, snake_case and more.',
  category: 'text',
  group: 'Change',
  words:
    'case converter uppercase lowercase upper case lower case title case sentence case capitalize camelcase snake case kebab case pascal case constant case dot case caps lock toggle case',
  accept: TEXT_ACCEPT,
  multiple: true,
}
