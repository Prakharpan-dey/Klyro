import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-silence',
  code: 'AUD-09',
  title: 'Remove silence',
  summary: 'Cut out the pauses longer than you choose and see how much time it saved.',
  category: 'audio',
  group: 'Audio',
  accept: AUDIO_ACCEPT,
  multiple: true,
}
