import { ANY_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'text-to-binary',
  code: 'DEV-04',
  title: 'Text to Binary & Hex',
  summary: 'Text as binary, octal, decimal, hex or Base32, both ways.',
  category: 'dev',
  group: 'Encode',
  words:
    'text to binary binary to text hex to text text to hex octal ascii converter bytes base32 decode',
  accept: ANY_ACCEPT,
  multiple: true,
}
