import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'JWT generator: make signed test tokens | Klyro',
  description:
    'Create a signed JSON Web Token for testing, with HS256, RS256, ES256, EdDSA and more. Set when it runs out and add your own claims. Free, private.',
  about:
    'For testing an API without going through its sign-in each time. Write the claims as JSON, choose how to sign and give a shared secret or a private key. Buttons set the start and end times for you. Use test keys only: whoever holds the key of a live system can sign in as anyone, so that key should stay on its server.',
}
