import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'JSON to CSV converter: free, no upload | Klyro',
  description:
    'Turn JSON or JSON Lines into a CSV that opens in Excel or Sheets. Nested objects become columns, long numbers stay exact, and nothing leaves your browser.',
  about:
    'For opening an API response or a database export in a spreadsheet. Paste the JSON or drop the file: each record becomes a row, and nested values get columns named like address.city. If the records sit inside a wrapper, the list is found for you. Mistakes in the JSON are shown with their line and column, so a broken file is quick to repair.',
}
