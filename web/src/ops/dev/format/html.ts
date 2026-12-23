/**
 * Puts quotes around values written without them, as in <a href=/about>. HTML
 * allows that and small pages are full of it, but the formatter's reader takes
 * the / for the end of the tag.
 */
export function quoteAttributes(html: string): string {
  // what is inside these is not tags
  const whole =
    /<!--[\s\S]*?-->|<(script|style|textarea|title)\b(?:"[^"]*"|'[^']*'|[^"'>])*>[\s\S]*?<\/\1\s*>|<[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi
  return html.replace(whole, (part, raw?: string) => {
    if (part.startsWith('<!--')) return part
    if (!raw) return quoteTag(part)
    const end = /^<(?:"[^"]*"|'[^']*'|[^"'>])*>/.exec(part)![0].length
    return quoteTag(part.slice(0, end)) + part.slice(end)
  })
}

function quoteTag(tag: string): string {
  return tag.replace(
    /("[^"]*"|'[^']*')|(\s[^\s"'<>/=]+\s*=\s*)([^\s"'>][^\s>]*)/g,
    (all, quoted: string | undefined, name: string, value: string) =>
      quoted || value.includes('"') ? all : `${name}"${value}"`,
  )
}

/** Things in a page the formatter cannot promise to leave looking the same. */
export function htmlNotes(page: string): string[] {
  const html = page.replace(/<!--[\s\S]*?-->/g, '')
  const notes: string[] = []
  if (/white-space\s*:\s*(?:pre|break-spaces)/i.test(html)) {
    notes.push(
      'This page shows some spaces and line breaks as typed (white-space: pre). Check those parts: only <pre> and <textarea> keep them here.',
    )
  }
  const charset = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(html)?.[1]
  if (charset && !/^utf-?8$/i.test(charset)) {
    notes.push(
      `The page says it is stored as ${charset}, but it is saved as UTF-8; change it there.`,
    )
  }
  return notes
}
