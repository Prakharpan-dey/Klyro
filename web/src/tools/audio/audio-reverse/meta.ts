import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-reverse',
  code: 'AUD-08',
  title: 'Reverse audio',
  summary: 'Play a recording backwards, from the last sample to the first.',
  category: 'audio',
  group: 'Audio',
  accept: AUDIO_ACCEPT,
  multiple: true,
}
