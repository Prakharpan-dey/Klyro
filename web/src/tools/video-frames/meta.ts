import { VIDEO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'video-frames',
  code: 'VID-11',
  title: 'Video → Frames',
  summary: 'Save stills from a clip as PNG or JPG.',
  category: 'video',
  group: 'Video',
  alsoIn: ['image'],
  accept: VIDEO_ACCEPT,
  multiple: false,
}
