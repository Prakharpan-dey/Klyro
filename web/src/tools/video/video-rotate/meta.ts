import { VIDEO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'video-rotate',
  code: 'VID-06',
  title: 'Rotate Video',
  summary: 'Turn a sideways clip the right way up, or mirror it.',
  category: 'video',
  group: 'Video',
  accept: VIDEO_ACCEPT,
  multiple: false,
}
