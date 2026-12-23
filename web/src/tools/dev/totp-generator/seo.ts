import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: '2FA code generator: TOTP from a secret | Klyro',
  description:
    'Get the current two-factor code from a secret or an otpauth:// link, with a countdown and the next code. For testing sign-ins. Nothing is stored.',
  about:
    'For developers who build or test a sign-in with two steps and are tired of reaching for a phone. Paste the secret or the link behind the QR code and see the code that is valid now and the one after it. Lengths, periods and hashes other than the usual ones work too. For your own accounts an app on your phone is better, as a secret kept next to a password is no second step.',
}
