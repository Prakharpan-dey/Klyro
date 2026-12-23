import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'text-wrap',
  code: 'TXT-07',
  title: 'Wrap Text',
  summary: 'Break lines at a width, or join broken lines into paragraphs.',
  category: 'text',
  group: 'Change',
  words: 'word wrap line wrap hard wrap 80 columns unwrap reflow paragraphs line length join lines',
  accept: TEXT_ACCEPT,
  multiple: true,
}
