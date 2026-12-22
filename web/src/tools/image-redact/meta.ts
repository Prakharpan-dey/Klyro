import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-redact',
  code: 'IMG-15',
  title: 'Redact',
  summary: 'Black out names, numbers and faces in a photo.',
  category: 'image',
  group: 'Adjust',
  accept: IMAGE_ACCEPT,
  multiple: false,
}
