import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Decrypt a .klyro file — open it with the password | Klyro',
  description:
    "Open a file locked with Klyro's encrypt tool. Enter the password and get the original back under its real name. Decryption runs in your browser only.",
  about:
    'The other half of file encryption: someone sent you a .klyro file and told you the password some other way. The password is turned back into the key here in the tab, and the file is checked as it is opened, so a wrong password or a file altered on the way is reported plainly instead of producing garbage. The original name comes back with it.',
}
