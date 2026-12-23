import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'curl-converter',
  code: 'DEV-22',
  title: 'cURL Converter',
  summary: 'A curl command as fetch, Axios, Python or HTTPie.',
  category: 'dev',
  group: 'Web',
  words:
    'curl to fetch curl to python curl to javascript curl to axios httpie requests convert api',
  accept: TEXT_ACCEPT,
  multiple: true,
}
