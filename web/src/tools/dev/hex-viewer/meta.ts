import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'hex-viewer',
  code: 'DEV-17',
  title: 'Hex Viewer',
  summary: 'Look at the bytes of any file, and search them.',
  category: 'dev',
  group: 'Test',
  words: 'hex editor online binary file viewer hexdump byte inspector magic number',
  accept: ANY_ACCEPT,
  multiple: false,
}
