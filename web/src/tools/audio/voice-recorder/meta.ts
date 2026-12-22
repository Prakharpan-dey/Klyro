import { type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'voice-recorder',
  code: 'AUD-11',
  title: 'Voice recorder',
  summary: 'Record from your microphone, trim the take, and save it as WAV or MP3.',
  category: 'audio',
  group: 'Audio',
  // starts from the microphone, not a file
  input: 'none',
  accept: [],
  multiple: false,
}
