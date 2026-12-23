import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'sql-formatter',
  code: 'DEV-11',
  title: 'Format SQL',
  summary: 'Lay out SQL so it can be read, for 16 databases.',
  category: 'dev',
  group: 'Format',
  words:
    'sql beautifier beautify pretty print query formatter postgres mysql sqlite oracle tsql bigquery snowflake',
  accept: ['.sql', 'application/sql', 'text/plain'],
  multiple: true,
}
