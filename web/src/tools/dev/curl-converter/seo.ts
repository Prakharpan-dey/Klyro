import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Convert curl to fetch, Python or Axios | Klyro',
  description:
    'Paste a curl command and get the same request as JavaScript fetch, Axios, Python requests or HTTPie. Reads commands copied from browser tools.',
  about:
    'For an example in some API’s documents, or a request copied from the network panel of your browser. Headers, bodies, forms, sign-ins and redirects are carried over, and anything that has no match is named rather than dropped without a word. The command is only read, never sent. Copied requests often hold a live cookie or key, so it matters that this happens in your tab.',
}
