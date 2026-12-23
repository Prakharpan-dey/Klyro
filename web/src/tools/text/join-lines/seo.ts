import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Lines to comma separated list, and back | Klyro',
  description:
    'Turn a column into one line with commas, or any other separator, with quotes round each item if you like. Or split a list back into one item a line.',
  about:
    'For a column out of a spreadsheet that has to become a list for an SQL query, a formula or a search box, or for the opposite. Items can be put in quotes, with quotes inside them written twice as SQL and CSV expect, and the whole can go in brackets. Going back, a comma inside quotes does not split an item. The list stays in this tab.',
}
