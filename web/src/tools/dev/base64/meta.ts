import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'base64',
  code: 'DEV-01',
  title: 'Base64',
  summary: 'Text or files into Base64, and back again.',
  category: 'dev',
  group: 'Encode',
  words: 'encode decode base 64 data uri string url safe converter',
  accept: ANY_ACCEPT,
  multiple: true,
}
