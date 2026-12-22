import { VIDEO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'video-resize',
  code: 'VID-07',
  title: 'Resize Video',
  summary: 'Change a clip to 1080p, 720p, 480p or a height you choose.',
  category: 'video',
  group: 'Video',
  accept: VIDEO_ACCEPT,
  multiple: false,
}
