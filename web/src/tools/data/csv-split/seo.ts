import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Split a large CSV into smaller files | Klyro',
  description:
    'Split a CSV by number of rows, into equal parts, or into one file for each value of a column. Every part keeps the header, and nothing is uploaded.',
  about:
    'For an import that takes only so many rows at a time, a file too long for Excel, or one list that has to go to several people. Cut it every few thousand rows, into a number of equal parts, or by a column, such as one file for each city. Every part starts with the column names, and all of them can be saved together as a zip.',
}
