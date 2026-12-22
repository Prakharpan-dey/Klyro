import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-speed',
  code: 'AUD-07',
  title: 'Change speed',
  summary: 'Play a recording faster or slower, from half to double speed. Pitch moves with it.',
  category: 'audio',
  group: 'Audio',
  accept: AUDIO_ACCEPT,
  multiple: true,
}
