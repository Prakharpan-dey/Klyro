/** A file and where it was inside of the folder it came with. */
export interface PathFile {
  file: File
  path: string
}

export const withPath = (file: File): PathFile => ({
  file,
  path: file.webkitRelativePath || file.name,
})

/** More than this makes a list nobody reads, and a page that no longer moves. */
export const MOST_FILES = 20_000

async function walk(entry: FileSystemEntry, out: PathFile[]): Promise<void> {
  if (out.length >= MOST_FILES) return
  if (entry.isFile) {
    const file = await new Promise<File | undefined>((done) =>
      (entry as FileSystemFileEntry).file(done, () => done(undefined)),
    )
    if (file) out.push({ file, path: entry.fullPath.replace(/^\//, '') })
    return
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  for (;;) {
    // a folder is handed over a hundred at a time, until there is nothing left
    const some = await new Promise<FileSystemEntry[]>((done) =>
      reader.readEntries(done, () => done([])),
    )
    if (!some.length) return
    for (const each of some) await walk(each, out)
  }
}

/** Everything that was dropped, folders with all that is in them. */
export async function readDropped(data: DataTransfer): Promise<PathFile[]> {
  // both have to be read before anything is waited for; the list is empty afterwards
  const entries = Array.from(data.items, (item) => item.webkitGetAsEntry?.() ?? null)
  const plain = Array.from(data.files)
  if (!entries.some((entry) => entry?.isDirectory)) return plain.map(withPath)
  const out: PathFile[] = []
  for (const entry of entries) if (entry) await walk(entry, out)
  return out
}
