import { VIDEO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'video-speed',
  code: 'VID-10',
  title: 'Video Speed',
  summary: 'Speed a clip up or slow it down, from a quarter to four times.',
  category: 'video',
  group: 'Video',
  accept: VIDEO_ACCEPT,
  multiple: false,
}
