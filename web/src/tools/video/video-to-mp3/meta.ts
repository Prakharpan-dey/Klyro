import { AUDIO_ACCEPT, VIDEO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'video-to-mp3',
  code: 'VID-08',
  title: 'Video → MP3',
  summary: 'Save the sound of a video, or any audio file, as an MP3.',
  category: 'video',
  group: 'Video',
  words: 'mp4 mov webm sound',
  // the same job people look for under audio, so it is listed there too
  alsoIn: ['audio'],
  accept: [...VIDEO_ACCEPT, ...AUDIO_ACCEPT],
  multiple: false,
}
