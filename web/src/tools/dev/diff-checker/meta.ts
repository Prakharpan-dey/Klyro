import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'diff-checker',
  code: 'DEV-14',
  title: 'Diff Checker',
  summary: 'What changed between two texts, down to the word.',
  category: 'dev',
  group: 'Test',
  words:
    'compare text text compare compare two files text difference code compare patch side by side',
  alsoIn: ['text'],
  input: 'none',
  accept: [],
  multiple: false,
}
