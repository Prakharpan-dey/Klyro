import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'File checksum: MD5, SHA-256, CRC32 — no upload | Klyro',
  description:
    'Get the MD5, SHA-1, SHA-256, SHA-384, SHA-512 and CRC32 of any file, then paste the hash from a download page to see if it matches. Runs in your browser.',
  about:
    "The way to tell whether an installer or a disk image is the one its publisher made, or whether two copies of a file are really the same. Every digest is computed here in the tab, SHA through the browser's own WebCrypto, so a large file is read from your disk and never sent anywhere. Paste a published hash and the match check ignores case and spaces.",
}
