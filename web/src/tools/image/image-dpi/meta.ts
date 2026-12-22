import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-dpi',
  code: 'IMG-31',
  title: 'Change DPI',
  summary: 'Set the print resolution of JPEG and PNG files without touching the pixels.',
  category: 'image',
  group: 'Make',
  accept: ['image/jpeg', 'image/png'],
  multiple: true,
}
