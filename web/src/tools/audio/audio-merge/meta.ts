import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-merge',
  code: 'AUD-03',
  title: 'Join audio',
  summary:
    'Put several sound files end to end, in the order you drag them, with an optional crossfade.',
  category: 'audio',
  group: 'Audio',
  words: 'merge combine mp3 wav songs',
  accept: AUDIO_ACCEPT,
  multiple: true,
}
