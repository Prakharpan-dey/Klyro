import { TEXT_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'text-redactor',
  code: 'TXT-14',
  title: 'Redact Text',
  summary: 'Replace names, emails, phone and card numbers before you share.',
  category: 'text',
  group: 'Find',
  words:
    'redact text anonymize anonymise remove personal information pii mask hide names censor data masking gdpr pseudonymize',
  accept: TEXT_ACCEPT,
  multiple: true,
}
