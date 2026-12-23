import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'text-extractor',
  code: 'TXT-13',
  title: 'Extract from Text',
  summary: 'Pull out emails, links, phone numbers, dates and more.',
  category: 'text',
  group: 'Find',
  words:
    'email extractor extract emails extract links url extractor phone number extractor extract numbers hashtags mentions ip addresses dates scraper',
  accept: TEXT_ACCEPT,
  multiple: true,
}
