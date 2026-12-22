import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'CSV validator: find errors by line | Klyro',
  description:
    'Check a CSV for uneven rows, unclosed quotes, repeated or missing column names and encoding trouble, each with its line number. Nothing is uploaded.',
  about:
    'When an import fails with no useful reason, the cause is usually one bad line: a comma too many, a quote that never closes, or two columns with the same name. This reads the whole file and lists what it finds with line numbers, so you can go straight there. It also tells you which separator, text encoding and line endings the file uses.',
}
