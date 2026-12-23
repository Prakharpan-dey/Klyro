import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Hash generator: SHA-256, MD5 and HMAC | Klyro',
  description:
    'Get the MD5, SHA-1, SHA-256, SHA-384, SHA-512 and CRC32 of any text as you type, or an HMAC with a key. In hex and Base64, never uploaded.',
  about:
    'For checking a signature from a webhook, making a cache key or comparing two texts without showing them. All the common hashes appear at once, in hex or Base64. Add a key and you get HMACs, which is what Stripe, GitHub and others use to sign their messages. To store passwords, use bcrypt or Argon2 on your server: these hashes are far too quick for that.',
}
