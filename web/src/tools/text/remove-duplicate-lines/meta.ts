import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'remove-duplicate-lines',
  code: 'TXT-09',
  title: 'Remove Duplicate Lines',
  summary: 'Keep each line once, count repeats, or show only the repeated ones.',
  category: 'text',
  group: 'Lines',
  words:
    'duplicate line remover dedupe unique lines remove duplicates from list deduplicate count duplicates find duplicate lines',
  accept: TEXT_ACCEPT,
  multiple: true,
}
