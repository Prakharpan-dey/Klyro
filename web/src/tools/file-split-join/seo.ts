import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Split a large file into parts, or join them | Klyro',
  description:
    'Cut a file that is too big to send into numbered parts by size or count, then rejoin .001, .002 parts into the original. Works on any file, in your browser.',
  about:
    'For the upload form with a 25 MB limit or the USB stick formatted to refuse anything over 4 GB. Parts are named the way 7-Zip and HJSplit name them, so they can be joined here or with those tools. Splitting slices the file without copying it, so even very large files split quickly, and joining puts parts in numeric order and warns about any that are missing.',
}
