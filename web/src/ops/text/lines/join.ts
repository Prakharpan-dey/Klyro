export interface JoinOptions {
  /** one line back into many */
  back: boolean
  separator: string
  quote: '' | "'" | '"'
  /** what goes around the whole, e.g. ( and ) */
  open: string
  close: string
  /** items to a line; nothing for all on one */
  each?: number
  /** leave out spaces around items, and empty ones */
  tidy: boolean
}

export function joinLines(lines: string[], options: JoinOptions): string {
  const { quote, separator, tidy, each } = options
  const items = (tidy ? lines.map((line) => line.trim()).filter(Boolean) : lines).map((item) =>
    // SQL and CSV both write a quote inside quotes twice
    quote ? `${quote}${item.replaceAll(quote, quote + quote)}${quote}` : item,
  )
  let body = items.join(separator)
  if (each) {
    const rows: string[] = []
    for (let i = 0; i < items.length; i += each) rows.push(items.slice(i, i + each).join(separator))
    // the separator stays at the end of a line, without the space it had after it
    body = rows.join(`${separator.trimEnd()}\n`)
  }
  return `${options.open}${body}${options.close}`
}

export function splitItems(text: string, options: JoinOptions): string[] {
  let body = text.trim()
  const { open, close, quote, tidy } = options
  if (open && body.startsWith(open)) body = body.slice(open.length)
  if (close && body.endsWith(close)) body = body.slice(0, body.length - close.length)
  // ", " also has to find a comma with no space after it; " and " must not find sandy
  const given = options.separator
  const mark = /^\s+\S/.test(given) ? given : given.trim() || given || '\n'
  const items: string[] = []
  let item = ''
  let inside = false
  let quoted = false
  const push = () => {
    // what stood in quotes keeps its spaces
    const made = tidy && !quoted ? item.trim() : item
    if (made || !tidy) items.push(made)
    item = ''
    quoted = false
  }
  for (let i = 0; i < body.length; i++) {
    if (inside) {
      if (body[i] !== quote) item += body[i]
      else if (body[i + 1] === quote) item += body[++i]
      else inside = false
      continue
    }
    if (quote && body[i] === quote && !item.trim()) {
      inside = quoted = true
      item = ''
    } else if (body.startsWith(mark, i)) {
      push()
      i += mark.length - 1
    } else if (/[\r\n]/.test(body[i])) {
      // a line end parts items too, unless a separator already did
      if (item.trim() || quoted) push()
    } else if (!(quoted && /\s/.test(body[i]))) item += body[i]
  }
  if (item || quoted) push()
  return items
}
