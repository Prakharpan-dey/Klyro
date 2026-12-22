import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'CSV to JSON converter: free, no upload | Klyro',
  description:
    'Convert CSV or TSV to JSON objects, arrays or JSON Lines. Long IDs and leading zeros survive, separators are detected, and the file stays on your device.',
  about:
    'For handing a spreadsheet export to a website, a script or an API that wants JSON. Paste the rows or drop the file and see the result before saving it. Numbers become real numbers only where a whole column holds them, so postcodes with leading zeros and long order numbers are not altered. Large files are read in the background, on your own machine.',
}
