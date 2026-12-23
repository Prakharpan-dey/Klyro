import { HTML_ACCEPT, TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'html-to-text',
  code: 'TXT-15',
  title: 'HTML to Text',
  summary: 'The readable words of a web page or an email, without the tags.',
  category: 'text',
  group: 'Find',
  words:
    'strip html tags remove html tags html to plain text converter web page to text email to text',
  accept: [...HTML_ACCEPT, ...TEXT_ACCEPT],
  multiple: true,
}
