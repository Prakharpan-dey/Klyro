import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'line-numbers',
  code: 'TXT-10',
  title: 'Number and Mark Lines',
  summary: 'Add numbers or text to every line, or take them away.',
  category: 'text',
  group: 'Lines',
  words:
    'add line numbers number lines prefix suffix add text to each line remove line numbers remove numbering bullet points beginning of line end of line',
  accept: TEXT_ACCEPT,
  multiple: true,
}
