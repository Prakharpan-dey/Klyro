import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'html-entities',
  code: 'DEV-03',
  title: 'HTML Entities',
  summary: 'Escape text for HTML, or turn &amp; back into &.',
  category: 'dev',
  group: 'Encode',
  words: 'html encode decode escape unescape special characters amp lt gt nbsp',
  accept: TEXT_ACCEPT,
  multiple: true,
}
