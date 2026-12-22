import { ZIP_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'zip-extract',
  code: 'FIL-02',
  title: 'Unzip',
  summary: 'Look inside a .zip and save what you need.',
  category: 'files',
  group: 'Files',
  accept: ZIP_ACCEPT,
  multiple: false,
}
