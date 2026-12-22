import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'file-split-join',
  code: 'FIL-06',
  title: 'Split & join',
  summary: 'Cut a big file into numbered parts, or rejoin them.',
  category: 'files',
  group: 'Files',
  accept: ANY_ACCEPT,
  multiple: true,
}
