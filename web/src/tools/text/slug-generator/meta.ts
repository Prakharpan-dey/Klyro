import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'slug-generator',
  code: 'TXT-06',
  title: 'Slug Generator',
  summary: 'Turn titles into clean web addresses, one or a whole list.',
  category: 'text',
  group: 'Change',
  words: 'slugify url slug permalink seo friendly url title to url filename slug',
  accept: TEXT_ACCEPT,
  multiple: true,
}
