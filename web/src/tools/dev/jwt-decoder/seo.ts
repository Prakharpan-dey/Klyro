import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'JWT decoder and signature checker, private | Klyro',
  description:
    'Read what is inside a JSON Web Token, see when it runs out, and check its signature with a secret, a public key or a JWK. It never leaves your tab.',
  about:
    'For finding out why a sign-in fails: who the token is for, what it allows and when it ran out. Reading a token proves nothing, as anyone can write one, so checking the signature is a separate step and the page never calls an unchecked token valid. A live token is as good as a password. Here it stays in this tab and is not kept.',
}
