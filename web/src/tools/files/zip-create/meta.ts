import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'zip-create',
  code: 'FIL-01',
  title: 'ZIP files',
  summary: 'Pack any files into one .zip archive.',
  category: 'files',
  group: 'Files',
  accept: ANY_ACCEPT,
  multiple: true,
}
