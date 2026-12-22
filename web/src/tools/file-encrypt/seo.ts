import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Encrypt any file with a password — AES-256 | Klyro',
  description:
    'Lock any file with a password using AES-256-GCM and a 600,000-round key. Encrypted in your browser, so the file and the password never leave your machine.',
  about:
    'For sending something private through a channel you do not control, such as email or a shared drive. The key comes from your password through 600,000 rounds of PBKDF2, and the file is sealed with AES-256-GCM, which also detects any change made to it later. Even the original file name is encrypted. Klyro has no copy of the password, so it cannot be recovered if forgotten.',
}
