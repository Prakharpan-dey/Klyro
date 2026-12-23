import type { ToolMeta } from '@/tools/types'

// systems rarely have a type for these, and a query or a script is what goes in here most
const ENDINGS = ['.sql', '.md', '.log', '.xml', '.yaml', '.yml', '.js', '.ts', '.css', '.py', '.sh']

export const meta: ToolMeta = {
  slug: 'json-escape',
  code: 'DAT-24',
  title: 'Escape JSON',
  summary: 'Text into a JSON string, or a string into text.',
  category: 'data',
  group: 'JSON',
  words: 'unescape stringify string',
  alsoIn: ['dev'],
  accept: ['text/*', 'text/plain', 'text/csv', 'text/html', 'application/json', ...ENDINGS],
  multiple: true,
}
