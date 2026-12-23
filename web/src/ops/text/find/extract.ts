import type { MadeTable } from '../../dev/made'
import { detect, type Kind } from './detect'

export type ExtractKind = Exclude<Kind, 'card' | 'id'>

export const EXTRACT_KINDS: { value: ExtractKind; label: string; heading: string }[] = [
  { value: 'email', label: 'Emails', heading: 'Email' },
  { value: 'link', label: 'Links', heading: 'Link' },
  { value: 'phone', label: 'Phone numbers', heading: 'Phone' },
  { value: 'date', label: 'Dates', heading: 'Date' },
  { value: 'number', label: 'Numbers', heading: 'Number' },
  { value: 'hashtag', label: 'Hashtags', heading: 'Hashtag' },
  { value: 'mention', label: '@ mentions', heading: 'Mention' },
  { value: 'ip', label: 'IP addresses', heading: 'IP address' },
]

export interface ExtractOptions {
  kinds: ExtractKind[]
  /** each one once */
  once: boolean
  sort: boolean
  /** a table with the kind and how often, in place of a plain list */
  table: boolean
}

export interface Extracted {
  text: string
  /** everything there was, repeats too */
  found: number
  listed: number
  counts: MadeTable
}

const cell = (text: string) => {
  // a spreadsheet would run a cell that starts like a sum
  const safe = /^[=@\t\r]|^[+-](?![\d\s().-]*$)/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function extractText(text: string, options: ExtractOptions): Extracted {
  const finds = options.kinds.length ? detect(text, options.kinds) : []
  const kinds = EXTRACT_KINDS.filter(({ value }) => options.kinds.includes(value))
  const parts = kinds.map(({ value, heading, label }) => {
    const all = finds.filter(({ kind }) => kind === value).map((find) => find.text)
    const items = new Map<string, { text: string; count: number }>()
    for (const each of all) {
      // an address is the same address in capitals; a link's path is not
      const key =
        value === 'email' || value === 'hashtag' || value === 'mention' || value === 'ip'
          ? each.toLowerCase()
          : value === 'phone'
            ? each.replace(/[^\p{Nd}+]/gu, '')
            : each
      const known = items.get(key)
      if (known) known.count++
      else items.set(key, { text: each, count: 1 })
    }
    const once = options.once || options.table
    const list = once ? [...items.values()] : all.map((each) => ({ text: each, count: 1 }))
    if (options.sort) {
      const order = new Intl.Collator(undefined, { numeric: true }).compare
      const size = (each: string) => Number(each.replaceAll(',', '').replace('\u2212', '-'))
      list.sort((a, b) =>
        value === 'number' ? size(a.text) - size(b.text) || 0 : order(a.text, b.text),
      )
    }
    return { heading, label, list, total: all.length, different: items.size }
  })
  const listed = parts.reduce((sum, { list }) => sum + list.length, 0)
  const some = parts.filter(({ list }) => list.length)
  let made: string
  if (options.table) {
    made = `Kind,Found,Times\n${some
      .flatMap(({ heading, list }) => list.map((e) => `${heading},${cell(e.text)},${e.count}\n`))
      .join('')}`
  } else {
    // with one kind the list needs no heading
    made = some
      .map(({ label, list }) => {
        const lines = list.map((each) => `${each.text}\n`).join('')
        return kinds.length > 1 ? `${label}\n${lines}` : lines
      })
      .join('\n')
  }
  return {
    text: listed ? made : '',
    found: finds.length,
    listed,
    counts: {
      label: 'What was found',
      names: ['Kind', 'Found', 'Different'],
      rows: parts.map(({ label, total, different }) => [
        label,
        total.toLocaleString('en'),
        different.toLocaleString('en'),
      ]),
      total: parts.length,
    },
  }
}
