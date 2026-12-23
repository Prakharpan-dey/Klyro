import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'file-hash',
  code: 'FIL-03',
  title: 'Checksum',
  summary: 'MD5, SHA and CRC32 of any file, and a match check.',
  category: 'files',
  group: 'Files',
  alsoIn: ['dev'],
  accept: ANY_ACCEPT,
  multiple: true,
}
