import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'JSON to TypeScript types generator, free | Klyro',
  description:
    'Paste JSON and get TypeScript interfaces or types that fit it. Optional and mixed fields are worked out from every record, and your data stays in the tab.',
  about:
    'Writing types for an API response by hand is slow, and easy to get wrong when some records lack a field. Paste a sample and this looks at every record in it: fields that are sometimes missing become optional, mixed values become unions, and nested objects get names of their own. Equal shapes share one type. The more records in your sample, the better the types fit.',
}
