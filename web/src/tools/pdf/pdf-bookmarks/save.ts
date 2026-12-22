import type { OutputFile } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '@/ops/pdf/core/load'
import { writeOutline } from '@/ops/pdf/core/outline'
import { dropUnreachable } from '@/ops/pdf/core/pagePicker'
import { checkRow, toTree, type Row } from './tree'

export async function saveBookmarks(file: File, rows: Row[]): Promise<OutputFile> {
  const doc = await loadPdf(file)
  const count = doc.getPageCount()
  for (const row of rows) {
    const { title, page } = checkRow(row, count)
    if (title || page) throw new Error(`"${row.title.trim()}": ${title ?? page}`)
  }
  await writeOutline(doc, toTree(rows))
  // the web address of a deleted bookmark should not outlive it
  dropUnreachable(await pdfLib(), doc)
  return {
    file: await savePdf(doc, `${baseName(file.name)}-bookmarks.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: rows.length ? `${rows.length} bookmark${rows.length === 1 ? '' : 's'}` : 'no bookmarks',
  }
}
