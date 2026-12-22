import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-fade',
  code: 'AUD-06',
  title: 'Fade in and out',
  summary: 'Ease a recording in from silence and out to silence, over the lengths you choose.',
  category: 'audio',
  group: 'Audio',
  accept: AUDIO_ACCEPT,
  multiple: true,
}
