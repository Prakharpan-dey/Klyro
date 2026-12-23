import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Encrypt and decrypt text with a password | Klyro',
  description:
    'Lock a message with a password so it can go through any chat or email, and unlock it here again. AES-256, done in your browser, nothing is stored.',
  about:
    'For sending an account number or a door code over a channel you do not quite trust. The message becomes a block of letters that only the password opens. Send the password another way, by phone for instance. It uses AES-256 with a key made slowly from your password, so guessing is expensive, but a short password is still weak. Without it nobody can open the message, and neither can we.',
}
