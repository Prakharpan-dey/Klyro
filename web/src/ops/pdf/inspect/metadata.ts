import type { PDFDocument } from 'pdf-lib'
import type { OutputFile } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '../core/load'

export interface PdfMetadata {
  title?: string
  author?: string
  subject?: string
  keywords?: string
  creator?: string
  producer?: string
  created?: string
  modified?: string
}

export interface PdfReport extends PdfMetadata {
  pages: number
  /** distinct page sizes in millimetres, e.g. "210 x 297 mm" */
  pageSizes: string[]
  encrypted: boolean
}

const asText = (value: string | undefined) => (value && value.trim() ? value.trim() : undefined)
const asDate = (value: Date | undefined) => (value ? value.toISOString().slice(0, 10) : undefined)

function sizeLabel(width: number, height: number) {
  const mm = (pt: number) => Math.round((pt * 25.4) / 72)
  return `${mm(width)} x ${mm(height)} mm`
}

export function readMetadata(doc: PDFDocument): PdfReport {
  const sizes = new Set(doc.getPages().map((p) => sizeLabel(p.getWidth(), p.getHeight())))
  return {
    title: asText(doc.getTitle()),
    author: asText(doc.getAuthor()),
    subject: asText(doc.getSubject()),
    keywords: asText(doc.getKeywords()),
    creator: asText(doc.getCreator()),
    producer: asText(doc.getProducer()),
    created: asDate(doc.getCreationDate()),
    modified: asDate(doc.getModificationDate()),
    pages: doc.getPageCount(),
    pageSizes: [...sizes],
    encrypted: doc.isEncrypted,
  }
}

export async function inspectPdf(file: File): Promise<PdfReport> {
  return readMetadata(await loadPdf(file))
}

/** Writes the given fields; empty strings clear them. */
export async function writeMetadata(file: File, fields: PdfMetadata): Promise<OutputFile> {
  const doc = await loadPdf(file)
  doc.setTitle(fields.title ?? '')
  doc.setAuthor(fields.author ?? '')
  doc.setSubject(fields.subject ?? '')
  // stored as typed: pdf-lib joins a list with spaces, which loses the commas
  doc.setKeywords(fields.keywords?.trim() ? [fields.keywords.trim()] : [])
  doc.setCreator(fields.creator ?? '')
  doc.setProducer(fields.producer ?? '')
  doc.setModificationDate(new Date())

  return {
    file: await savePdf(doc, `${baseName(file.name)}-metadata.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${doc.getPageCount()} pp`,
  }
}

/** Empties every document information field and drops the XMP metadata stream. */
export async function clearMetadata(file: File): Promise<OutputFile> {
  const doc = await loadPdf(file)
  const { PDFName, PDFRef } = await pdfLib()
  // pdf-lib writes every object it holds, linked or not, so unlinking the
  // information dictionary would leave its dates (when the file was made) in
  // the bytes. The objects themselves are deleted, then the links to them.
  const xmp = doc.catalog.get(PDFName.of('Metadata'))
  if (xmp instanceof PDFRef) doc.context.delete(xmp)
  doc.catalog.delete(PDFName.of('Metadata'))
  const info = doc.context.trailerInfo.Info
  if (info instanceof PDFRef) doc.context.delete(info)
  delete doc.context.trailerInfo.Info

  return {
    file: await savePdf(doc, `${baseName(file.name)}-clean.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: 'metadata cleared',
  }
}

export function metadataToText(report: PdfReport, fileName: string): string {
  const rows: [string, string | undefined][] = [
    ['File', fileName],
    ['Pages', String(report.pages)],
    ['Page sizes', report.pageSizes.join(', ')],
    ['Title', report.title],
    ['Author', report.author],
    ['Subject', report.subject],
    ['Keywords', report.keywords],
    ['Creator', report.creator],
    ['Producer', report.producer],
    ['Created', report.created],
    ['Modified', report.modified],
  ]
  return rows
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`)
    .join('\n')
}
