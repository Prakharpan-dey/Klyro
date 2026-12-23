import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Chmod calculator: 755, 644 and rwx explained | Klyro',
  description:
    'Tick who may read, write and run a file and get the chmod number and command, or type 755 or rwxr-xr-x to see what it allows. Warns about unsafe ones.',
  about:
    'For the moment SSH says your key is too open, or a script will not run. Tick the boxes, type a number, or paste a line from ls -l, and the other forms follow along with the command to copy. The three special bits are there too. Modes that let anyone change a file are pointed out, since 777 is almost never the right answer.',
}
