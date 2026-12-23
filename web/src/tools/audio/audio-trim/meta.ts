import { AUDIO_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'audio-trim',
  code: 'AUD-02',
  title: 'Trim audio',
  summary: 'Drag two handles on the waveform; keep the part between them or cut it out.',
  category: 'audio',
  group: 'Audio',
  words: 'mp3 cutter cut',
  accept: AUDIO_ACCEPT,
  multiple: false,
}
