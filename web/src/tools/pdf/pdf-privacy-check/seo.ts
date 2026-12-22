import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Remove Hidden Data from a PDF | Klyro',
  description:
    'Find the metadata, scripts, attachments and earlier revisions hiding in a PDF, strip them, then see the proof that the bytes are actually gone. No upload.',
  about:
    'Most tools remove hidden data by unlinking it, which leaves the bytes in the file for anyone who looks. This rebuilds the document from what is still reachable, then searches its own output for the exact values the original held and shows you the result. It shows the check, not just the claim.',
}
