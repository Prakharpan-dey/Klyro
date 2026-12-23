import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'html-formatter',
  code: 'DEV-08',
  title: 'Format HTML',
  summary: 'Tidy HTML, with the CSS and JavaScript inside it.',
  category: 'dev',
  group: 'Format',
  words: 'html beautifier beautify pretty print indent code formatter',
  accept: ['.html', '.htm', 'text/html', 'text/plain'],
  multiple: true,
}
