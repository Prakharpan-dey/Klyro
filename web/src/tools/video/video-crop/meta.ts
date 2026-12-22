import { VIDEO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'video-crop',
  code: 'VID-09',
  title: 'Crop Video',
  summary: 'Cut the frame down to the part that matters.',
  category: 'video',
  group: 'Video',
  accept: VIDEO_ACCEPT,
  multiple: false,
}
