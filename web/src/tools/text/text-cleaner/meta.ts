import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'text-cleaner',
  code: 'TXT-05',
  title: 'Clean Up Text',
  summary: 'Take out extra spaces, broken lines, hidden characters and curly quotes.',
  category: 'text',
  group: 'Change',
  words:
    'remove extra spaces remove line breaks remove blank lines empty lines whitespace remover strip formatting smart quotes remove accents diacritics invisible characters pdf copy paste unwrap trim',
  accept: TEXT_ACCEPT,
  multiple: true,
}
