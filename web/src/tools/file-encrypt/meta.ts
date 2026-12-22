import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'file-encrypt',
  code: 'FIL-04',
  title: 'Encrypt file',
  summary: 'Lock any file with a password, AES-256.',
  category: 'files',
  group: 'Files',
  accept: ANY_ACCEPT,
  multiple: true,
}
