import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'SSH and RSA key generator, in your browser | Klyro',
  description:
    'Make an Ed25519, ECDSA or RSA key pair as PEM or in OpenSSH form, with its fingerprint. Made by your own browser, and the private key stays there.',
  about:
    'For an SSH login, a deploy key or signing test tokens, on a computer where you have no ssh-keygen. Ed25519 is short, fast and the best choice unless something old needs RSA. The pair is made by your browser’s own cryptography and never sent. The private key is not locked with a password, so keep the file somewhere safe or add one with ssh-keygen -p.',
}
