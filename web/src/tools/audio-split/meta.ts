import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-split',
  code: 'AUD-04',
  title: 'Split audio',
  summary: 'Cut a recording into parts every few minutes, or at the times you type, and get a zip.',
  category: 'audio',
  group: 'Audio',
  accept: AUDIO_ACCEPT,
  multiple: false,
}
