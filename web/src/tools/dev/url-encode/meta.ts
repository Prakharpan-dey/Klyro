import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'url-encode',
  code: 'DEV-02',
  title: 'URL Encode',
  summary: 'Percent-encode text for an address, or decode it.',
  category: 'dev',
  group: 'Encode',
  words:
    'url decode url decoder url encoder percent encoding uri component encodeuricomponent escape unescape',
  accept: TEXT_ACCEPT,
  multiple: true,
}
