import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'js-formatter',
  code: 'DEV-07',
  title: 'Format JavaScript',
  summary: 'Tidy JavaScript, TypeScript, JSX and TSX.',
  category: 'dev',
  group: 'Format',
  words: 'js beautifier beautify pretty print typescript ts jsx tsx react prettier code formatter',
  accept: [
    '.js',
    '.mjs',
    '.cjs',
    '.jsx',
    '.ts',
    '.mts',
    '.cts',
    '.tsx',
    'text/javascript',
    'text/plain',
  ],
  multiple: true,
}
