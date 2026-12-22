import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-volume',
  code: 'AUD-05',
  title: 'Change volume',
  summary:
    'Make a recording louder or quieter by a set number of decibels, or bring its peak to a level.',
  category: 'audio',
  group: 'Audio',
  accept: AUDIO_ACCEPT,
  multiple: true,
}
