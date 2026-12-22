import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'file-decrypt',
  code: 'FIL-05',
  title: 'Decrypt file',
  summary: 'Open a .klyro file with its password.',
  category: 'files',
  group: 'Files',
  accept: ANY_ACCEPT,
  multiple: true,
}
