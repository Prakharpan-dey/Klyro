import { readFile } from 'node:fs/promises'
import { vi } from 'vitest'

/** For tests: the site's own files, read from disk in place of being fetched. */
export function filesFromDisk() {
  const fetched: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url)
    // a package kept outside this folder is given by its whole path
    const outside = /^\/@fs\/([a-z]:)?(.*)/i.exec(url)
    const path = outside ? `${outside[1] ?? ''}/${outside[2].replace(/^\//, '')}` : `.${url}`
    return new Response(await readFile(path))
  })
  return fetched
}
