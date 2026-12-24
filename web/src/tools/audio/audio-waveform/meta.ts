import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-waveform',
  code: 'AUD-10',
  title: 'Waveform image',
  summary: 'A picture of a sound: its loudness as a waveform, or its frequencies over time.',
  category: 'audio',
  group: 'Audio',
  words: 'spectrogram spectrum analyzer frequency visualizer podcast cover png svg',
  accept: AUDIO_ACCEPT,
  multiple: false,
}
