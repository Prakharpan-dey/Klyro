import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Password Protect a PDF — no upload | Klyro',
  description:
    'Lock a PDF with a password in your browser. The file and the password are never sent anywhere, because the encryption runs on your own machine with qpdf.',
  about:
    'Worth doing before emailing anything with a number on it. The document is encrypted here in the tab using qpdf compiled to WebAssembly, so neither the file nor the password you choose is transmitted. Anyone opening it later needs that password, and the encryption is AES-256.',
}
