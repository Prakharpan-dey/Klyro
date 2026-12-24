import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'file-details',
  code: 'FIL-07',
  title: 'File Details',
  summary: 'What a file really is, whatever its name says, and what is in it.',
  category: 'files',
  group: 'Files',
  words:
    'file type detector checker identify unknown extension format mime inspector video info audio info codec bitrate resolution dimensions magic number',
  accept: ANY_ACCEPT,
  multiple: true,
}
