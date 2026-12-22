import type { PDFObject, PDFRef as PDFObjectRef } from 'pdf-lib'
import type { OutputFile } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '../core/load'
import { collectGarbagePdf } from '../core/qpdf'
import { HIDDEN_CHARS } from '../pages/splitOutline'
import { destinationResolver, readAnnotations, textReader, type PageAnnotation } from '../core/walk'

/** 'other' is anything that is neither an address nor a page here: scripts, files, phone numbers. */
export type LinkKind = 'web' | 'email' | 'page' | 'other'

export interface FoundLink {
  /** 0-based page the link sits on */
  page: number
  kind: LinkKind
  /** the address, or what the link does; empty for links to a page */
  address: string
  /** 0-based page it opens, for kind 'page' */
  target?: number
}

type LinkOnPage = FoundLink & { annotation: PageAnnotation }

/** A relative address has no scheme and counts as web; "tel:" and the like do not. */
function kindOfAddress(address: string): LinkKind {
  if (/^mailto:/i.test(address)) return 'email'
  if (/^(https?|ftp):/i.test(address)) return 'web'
  // a dot before the colon is a host and a port, not a scheme
  return /^[a-z][a-z0-9+-]*:/i.test(address) ? 'other' : 'web'
}

async function findLinks(doc: Awaited<ReturnType<typeof loadPdf>>): Promise<LinkOnPage[]> {
  const { PDFDict, PDFHexString, PDFName, PDFString } = await pdfLib()
  const text = await textReader()
  const pageOf = await destinationResolver(doc)

  const addressText = (value: PDFObject | undefined) => {
    if (!(value instanceof PDFString || value instanceof PDFHexString)) return ''
    let out: string
    try {
      // meant to be plain ASCII, but many writers put UTF-8 here
      out = new TextDecoder('utf-8', { fatal: true }).decode(value.asBytes())
    } catch {
      out = value.decodeText()
    }
    // spelled out, so an address cannot be made to look like another one
    return out.trim().replace(HIDDEN_CHARS, (c) => encodeURIComponent(c))
  }
  const fileText = (value: PDFObject | undefined) => {
    const name =
      value instanceof PDFDict
        ? (text(value.lookup(PDFName.of('UF'))) ?? text(value.lookup(PDFName.of('F'))))
        : text(value)
    return (name ?? 'unnamed').replace(HIDDEN_CHARS, '')
  }

  const describe = ({ dict, subtype }: PageAnnotation): Omit<FoundLink, 'page'> | null => {
    const action = dict.lookup(PDFName.of('A'))
    const what = action instanceof PDFDict ? text(action.lookup(PDFName.of('S'))) : undefined
    if (action instanceof PDFDict && what === 'URI') {
      const address = addressText(action.lookup(PDFName.of('URI')))
      return address
        ? { kind: kindOfAddress(address), address }
        : { kind: 'other', address: 'Empty address' }
    }
    // form buttons carry actions of their own; only their web addresses are links
    if (subtype !== 'Link') return null
    if (action instanceof PDFDict && what && what !== 'GoTo') {
      const target = action.lookup(PDFName.of('F'))
      if (what === 'GoToR') return { kind: 'other', address: `Another PDF: ${fileText(target)}` }
      if (what === 'GoToE') return { kind: 'other', address: 'An attached PDF' }
      if (what === 'Launch') return { kind: 'other', address: `Opens a file: ${fileText(target)}` }
      if (what === 'JavaScript') return { kind: 'other', address: 'Runs a script' }
      if (what === 'Named') {
        const command = text(action.lookup(PDFName.of('N'))) ?? 'unknown'
        return { kind: 'other', address: `Reader command: ${command.replace(HIDDEN_CHARS, '')}` }
      }
      return { kind: 'other', address: `Action: ${what.replace(HIDDEN_CHARS, '')}` }
    }
    const target = pageOf(dict.get(PDFName.of('Dest')) ?? dict.get(PDFName.of('A')))
    return target === null
      ? { kind: 'other', address: 'Leads nowhere' }
      : { kind: 'page', address: '', target }
  }

  return (await readAnnotations(doc)).flatMap((annotation) => {
    const link = describe(annotation)
    return link ? [{ ...link, page: annotation.page, annotation }] : []
  })
}

export async function readLinks(file: File): Promise<FoundLink[]> {
  const links = await findLinks(await loadPdf(file))
  return links.map(({ page, kind, address, target }) => ({ page, kind, address, target }))
}

/** Each web address once, in the order they appear. */
export function webAddresses(links: FoundLink[]): string[] {
  return [...new Set(links.filter((l) => l.kind === 'web').map((l) => l.address))]
}

/**
 * One CSV cell. A spreadsheet runs a cell that starts like a formula, and these
 * values come from a file someone else made, so such cells get a leading
 * apostrophe and stay text.
 */
export function csvCell(value: string | number): string {
  if (typeof value === 'number') return String(value)
  const safe = /^\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/.test(value) ? `'${value}` : value
  return /[",;\r\n\t']/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const KIND_LABEL: Record<LinkKind, string> = {
  web: 'Web',
  email: 'Email',
  page: 'Page',
  other: 'Other',
}

export function linksToCsv(files: { name: string; links: FoundLink[] }[]): string {
  const rows: (string | number)[][] = [['File', 'Page', 'Type', 'Address', 'Opens page']]
  for (const { name, links } of files) {
    for (const l of links) {
      const opens = l.target === undefined ? '' : l.target + 1
      rows.push([name, l.page + 1, KIND_LABEL[l.kind], l.address, opens])
    }
  }
  // Excel takes a file without the mark for the local code page and garbles accents
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}

export async function removeLinks(file: File, which: 'all' | 'web'): Promise<OutputFile> {
  const doc = await loadPdf(file)
  const { PDFName, PDFRef } = await pdfLib()
  const links = (await findLinks(doc)).filter((l) => which === 'all' || l.kind === 'web')
  if (!links.length) {
    throw new Error(which === 'web' ? 'It has no web links to remove' : 'It has no links to remove')
  }

  const drop = new Map<number, Set<number>>()
  for (const { annotation } of links) {
    if (annotation.subtype !== 'Link') {
      // a button stays where it is and only stops leading out
      annotation.dict.delete(PDFName.of('A'))
      continue
    }
    const set = drop.get(annotation.page) ?? new Set()
    drop.set(annotation.page, set.add(annotation.index))
  }
  const pages = doc.getPages()
  const gone: PDFObjectRef[] = []
  for (const [page, indexes] of drop) {
    const { node } = pages[page]
    const stay = node
      .Annots()!
      .asArray()
      .filter((raw, i) => {
        if (!indexes.has(i)) return true
        if (raw instanceof PDFRef) gone.push(raw)
        return false
      })
    if (stay.length) node.set(PDFName.of('Annots'), doc.context.obj(stay))
    else node.delete(PDFName.of('Annots'))
  }
  for (const ref of gone) doc.context.delete(ref)

  // the addresses are often objects of their own, and stay in the bytes until
  // the file is rebuilt from what is still reachable
  const name = `${baseName(file.name)}-no-${which === 'web' ? 'web-' : ''}links.pdf`
  let result = await savePdf(doc, name)
  let warning: string | undefined
  try {
    result = new File([(await collectGarbagePdf(result)).file], name, { type: 'application/pdf' })
  } catch {
    warning =
      'The links are gone, but the file could not be rebuilt, so their addresses may remain in the bytes.'
  }
  return {
    file: result,
    sourceName: file.name,
    sourceSize: file.size,
    note: `${links.length} link${links.length === 1 ? '' : 's'} removed`,
    warning,
  }
}
