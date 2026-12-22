import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-waveform',
  code: 'AUD-10',
  title: 'Waveform image',
  summary: 'Draw a sound file as a waveform picture, as PNG or SVG, in your own colours.',
  category: 'audio',
  group: 'Audio',
  accept: AUDIO_ACCEPT,
  multiple: false,
}
