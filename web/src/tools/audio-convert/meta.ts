import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-convert',
  code: 'AUD-01',
  title: 'Convert audio',
  summary: 'Turn sound files into MP3, M4A, OGG or WAV, several at a time.',
  category: 'audio',
  group: 'Audio',
  accept: AUDIO_ACCEPT,
  multiple: true,
}
