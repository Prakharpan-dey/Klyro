const PLAIN = String.raw`\d+`
/** 1,250,000 and, as India writes it, 12,50,000. */
const GROUPED = String.raw`\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}`
// an exponent counts only with its sign, as programs write it: 1e5 may be a code
const NUMBER = new RegExp(
  String.raw`^[+-]?(?:(?:${GROUPED}|${PLAIN})(?:\.\d+)?|\.\d+)(?:e[+-]\d+)?$`,
  'i',
)

/** Reads "1,250.50" and "-3" as numbers for comparing; undefined for anything else. */
export function looseNumber(cell: string): number | undefined {
  const text = cell.trim()
  if (!NUMBER.test(text)) return undefined
  const value = Number(text.replaceAll(',', ''))
  return Number.isFinite(value) ? value : undefined
}

/** Reads "$1,250.50", "₹90", "-3" and "12%" as the number in them. */
export function amount(cell: string): number | undefined {
  const bare = cell
    .trim()
    .replace(/^([+-]?)\s*[$€£¥₹]\s*/, '$1')
    .replace(/\s*[%€]$/, '')
  return looseNumber(bare)
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/

/** The moment a cell such as 2026-12-22 or 2026-12-22 14:30 names, in milliseconds. */
export function moment(cell: string): number | undefined {
  const parts = DATE.exec(cell.trim())
  if (!parts) return undefined
  const [year, month, day, hour = 0, minute = 0, second = 0] = parts
    .slice(1)
    .map((part) => (part === undefined ? undefined : Number(part)))
  const date = new Date(Date.UTC(year!, month! - 1, day, hour, minute, second))
  // 2026-02-30 would quietly become 2 March
  const real = date.getUTCMonth() === month! - 1 && date.getUTCDate() === day && hour! < 24
  return real ? date.getTime() : undefined
}
