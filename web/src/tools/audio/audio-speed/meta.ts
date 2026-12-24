import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-speed',
  code: 'AUD-07',
  title: 'Change speed & pitch',
  summary: 'Faster or slower at the same pitch, or higher and deeper at the same speed.',
  category: 'audio',
  group: 'Audio',
  words: 'tempo pitch shifter changer transpose key semitone slow down speed up voice',
  accept: AUDIO_ACCEPT,
  multiple: true,
}
