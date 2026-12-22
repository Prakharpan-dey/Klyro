import { VIDEO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'video-reverse',
  code: 'VID-12',
  title: 'Reverse Video',
  summary: 'Play a short clip backwards, sound and all.',
  category: 'video',
  group: 'Video',
  accept: VIDEO_ACCEPT,
  multiple: false,
}
