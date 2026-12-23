import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'text-analyzer',
  code: 'TXT-02',
  title: 'Text Analysis',
  summary: 'Most used words and phrases, doubled words, long sentences and reading ease.',
  category: 'text',
  group: 'Count',
  words:
    'word frequency keyword density readability flesch kincaid reading level repeated words duplicate words long sentences text statistics analyser',
  input: 'none',
  accept: [],
  multiple: false,
}
