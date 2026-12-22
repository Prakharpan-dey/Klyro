import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Compare two JSON files and see the differences | Klyro',
  description:
    'Compare JSON files or pasted text and list every value added, removed or changed, with its path. The order of keys is ignored, and nothing is uploaded.',
  about:
    'For seeing what changed between two versions of a config file or two answers from the same API. A plain text comparison trips over spacing and the order of keys; this compares the values themselves and lists each difference with the path to it. Items in a list can be matched by their ID, so an entry that only moved is not reported as a change.',
}
