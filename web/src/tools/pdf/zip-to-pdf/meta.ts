import { ZIP_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'zip-to-pdf',
  code: 'PDF-55',
  title: 'ZIP → PDF',
  summary: 'Page through an archive of scans in order.',
  category: 'pdf',
  group: 'Convert',
  accept: ZIP_ACCEPT,
  multiple: false,
}
