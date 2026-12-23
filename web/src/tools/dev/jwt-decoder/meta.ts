import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'jwt-decoder',
  code: 'DEV-18',
  title: 'JWT Decoder',
  summary: 'Read a token, see its dates and check its signature.',
  category: 'dev',
  group: 'Web',
  words: 'jwt debugger decode json web token verify signature validate parser bearer jwk',
  input: 'none',
  accept: [],
  multiple: false,
}
