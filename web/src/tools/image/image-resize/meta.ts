import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-resize',
  code: 'IMG-02',
  title: 'Resize',
  summary: 'px, percent or cm at a chosen DPI.',
  category: 'image',
  group: 'Edit',
  words: 'passport photo id photo',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
