import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'join-lines',
  code: 'TXT-11',
  title: 'Join and Split Lines',
  summary: 'A column into one comma list, and a list back into lines.',
  category: 'text',
  group: 'Lines',
  words:
    'lines to comma separated list column to comma list split text by delimiter comma to new line sql in list quotes around each line convert column to row text joiner splitter',
  accept: TEXT_ACCEPT,
  multiple: true,
}
