import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'CSV or JSON to SQL INSERT statements, free | Klyro',
  description:
    'Turn CSV or JSON into CREATE TABLE and INSERT statements for PostgreSQL, MySQL or SQLite. Quotes are escaped, types are worked out, nothing is uploaded.',
  about:
    'For loading a spreadsheet export into a database without an import wizard. Pick PostgreSQL, MySQL or SQLite and get a script that makes the table and fills it, with a type chosen for each column. Codes with leading zeros stay text, quotes in the data are escaped for the database you chose, and everything runs in one transaction, so it either all goes in or none of it does.',
}
