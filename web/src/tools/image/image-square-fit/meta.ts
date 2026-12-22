import { IMAGE_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'image-square-fit',
  code: 'IMG-19',
  title: 'Fit to Square',
  summary: 'Fit a whole picture into a square or story frame, no cropping.',
  category: 'image',
  group: 'Edit',
  accept: IMAGE_ACCEPT,
  multiple: true,
}
