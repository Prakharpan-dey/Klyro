import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Change CSV separator: comma, semicolon, tab | Klyro',
  description:
    'Convert CSV to TSV and back, or swap commas, semicolons, tabs and pipes. Quotes and line breaks inside cells stay intact, and no file is uploaded.',
  about:
    'Excel in much of Europe expects semicolons, databases often want tabs, and most other tools expect commas. This rewrites a table with the separator you need, and adds quotes only where a cell would otherwise be split. It can also mark the file so Excel shows accents properly, switch line endings, and stop cells that look like formulas from running.',
}
