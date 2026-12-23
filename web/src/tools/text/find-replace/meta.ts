import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'find-replace',
  code: 'TXT-04',
  title: 'Find and Replace',
  summary: 'Replace many words at once, in one text or in many files.',
  category: 'text',
  group: 'Change',
  words:
    'find and replace search replace bulk replace text multiple words regex replace swap words batch',
  accept: TEXT_ACCEPT,
  multiple: true,
}
