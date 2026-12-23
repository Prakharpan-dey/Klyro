export interface CompareListsOptions {
  ignoreCase: boolean
  /** sort what comes out; otherwise it keeps the order of the lists */
  sort: boolean
}

export interface ComparedLists {
  onlyFirst: string[]
  onlySecond: string[]
  both: string[]
  /** everything once */
  all: string[]
  first: { items: number; repeats: number }
  second: { items: number; repeats: number }
}

export function compareLists(
  first: string,
  second: string,
  { ignoreCase, sort }: CompareListsOptions,
): ComparedLists {
  const read = (text: string) => {
    const items = new Map<string, string>()
    let total = 0
    for (const line of text.split(/\r\n|\n|\r/)) {
      const item = line.trim().replace(/\s+/g, ' ')
      if (!item) continue
      total++
      const plain = item.normalize('NFC')
      const key = ignoreCase ? plain.toLowerCase() : plain
      if (!items.has(key)) items.set(key, item)
    }
    return { items, facts: { items: total, repeats: total - items.size } }
  }
  const a = read(first)
  const b = read(second)
  const order = new Intl.Collator(undefined, { numeric: true }).compare
  const pick = (from: Map<string, string>, keep: (key: string) => boolean) => {
    const out: string[] = []
    for (const [key, item] of from) if (keep(key)) out.push(item)
    return sort ? out.sort(order) : out
  }
  const onlySecond = pick(b.items, (key) => !a.items.has(key))
  const all = [...a.items.values(), ...onlySecond]
  return {
    onlyFirst: pick(a.items, (key) => !b.items.has(key)),
    onlySecond,
    both: pick(a.items, (key) => b.items.has(key)),
    all: sort ? all.sort(order) : all,
    first: a.facts,
    second: b.facts,
  }
}
