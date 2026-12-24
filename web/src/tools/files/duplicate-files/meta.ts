import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'duplicate-files',
  code: 'FIL-08',
  title: 'Duplicates & Compare',
  summary: 'Find files that are exactly the same, or the first place where two differ.',
  category: 'files',
  group: 'Files',
  words:
    'duplicate file finder identical copies same compare two files binary diff folder size analyzer largest files disk space clean up',
  accept: ANY_ACCEPT,
  multiple: true,
}
