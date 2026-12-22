import { VIDEO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'video-to-gif',
  code: 'VID-05',
  title: 'Video → GIF',
  summary: 'Turn a few seconds of a clip into a GIF.',
  category: 'video',
  group: 'Video',
  accept: VIDEO_ACCEPT,
  multiple: false,
}
