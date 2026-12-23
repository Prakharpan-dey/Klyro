import type { Json } from '../json/parse'

export interface TypeOptions {
  /** name of the outermost type */
  root: string
  style: 'interface' | 'type'
}

/** What the values seen in one place had in common. */
interface Shape {
  /** string, number, boolean and null, as they turned up */
  plain: Set<string>
  fields?: Map<string, { shape: Shape; seen: number }>
  /** how many objects `fields` was put together from */
  objects: number
  items?: Shape
}

const emptyShape = (): Shape => ({ plain: new Set(), objects: 0 })

const RESERVED = new Set(
  'any as bigint boolean break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let never new null number object package private protected public return static string super switch symbol this throw true try type typeof undefined unknown var void while with yield Array Record Date Map Set Object String Number Boolean'.split(
    ' ',
  ),
)

function look(value: Json, shape: Shape, big: { count: number }) {
  if (value === null) shape.plain.add('null')
  else if (typeof value !== 'object') shape.plain.add(typeof value)
  else if (Array.isArray(value)) {
    shape.items ??= emptyShape()
    for (const item of value) look(item, shape.items, big)
  } else if (value.kind === 'number') {
    shape.plain.add('number')
    if (/^-?\d+$/.test(value.text) && !Number.isSafeInteger(Number(value.text))) big.count++
  } else {
    shape.fields ??= new Map()
    shape.objects++
    // a repeated key is still one key
    for (const [key, inner] of new Map(value.entries)) {
      let field = shape.fields.get(key)
      if (!field) shape.fields.set(key, (field = { shape: emptyShape(), seen: 0 }))
      field.seen++
      look(inner, field.shape, big)
    }
  }
}

/** "user-details" → "UserDetails" */
function typeName(from: string): string {
  const name = from
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('')
  return /^[\p{L}]/u.test(name) ? name : `Type${name}`
}

/** The name for one of a list: "cities" → "city", "addresses" → "address". */
function single(name: string): string {
  if (/(series|species)$/i.test(name)) return `${name}Item`
  if (/(movies|cookies|caches)$/i.test(name)) return name.slice(0, -1)
  if (/ies$/i.test(name) && name.length > 4) return `${name.slice(0, -3)}y`
  if (/((ss|sh|ch|x|zz)es|[^aeo]uses)$/i.test(name)) return name.slice(0, -2)
  if (/(ss|us|is)$/i.test(name) || !/s$/i.test(name)) return `${name}Item`
  return name.slice(0, -1)
}

/** TypeScript types that fit every value in the JSON. */
export function jsonToTypes(
  value: Json,
  { root, style }: TypeOptions,
): { text: string; notes: string[] } {
  const big = { count: 0 }
  const shape = emptyShape()
  look(value, shape, big)

  /** finished declarations by their body, so equal shapes share one name */
  const byBody = new Map<string, string>()
  const used = new Set<string>(RESERVED)
  const written: string[] = []

  const free = (wanted: string) => {
    let name = wanted
    for (let n = 2; used.has(name); n++) name = `${wanted}${n}`
    used.add(name)
    return name
  }

  const objectType = (each: Shape, wanted: string, fixed?: string): string => {
    const lines = [...each.fields!].map(([key, field]) => {
      const name = /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(key) ? key : JSON.stringify(key)
      const optional = field.seen < each.objects ? '?' : ''
      return `  ${name}${optional}: ${typeOf(field.shape, key)}`
    })
    if (!lines.length) return 'Record<string, never>'
    const body = `{\n${lines.join('\n')}\n}`
    const known = byBody.get(body)
    if (known) return known
    const name = fixed ?? free(typeName(wanted))
    byBody.set(body, name)
    written.push(
      style === 'interface' ? `export interface ${name} ${body}` : `export type ${name} = ${body}`,
    )
    return name
  }

  const typeOf = (each: Shape, wanted: string): string => {
    const parts: string[] = []
    if (each.fields) parts.push(objectType(each, wanted))
    if (each.items) {
      const item = typeOf(each.items, single(wanted))
      parts.push(/[ |]/.test(item) && !item.endsWith('>') ? `(${item})[]` : `${item}[]`)
    }
    // null reads best at the end
    for (const plain of ['string', 'number', 'boolean', 'null']) {
      if (each.plain.has(plain)) parts.push(plain)
    }
    return parts.join(' | ') || 'unknown'
  }

  const name = typeName(root || 'Root')
  // taken first, so that no inner type of the same name gets it
  used.add(name)
  const alone = shape.fields && !shape.items && !shape.plain.size
  const outer = alone ? objectType(shape, name, name) : typeOf(shape, name)
  if (outer !== name) written.push(`export type ${name} = ${outer}`)

  return {
    text: `${written.toReversed().join('\n\n')}\n`,
    notes: big.count
      ? [
          `${big.count} ${big.count === 1 ? 'number is' : 'numbers are'} too long for JavaScript to hold exactly; ask for ${big.count === 1 ? 'it' : 'them'} as text if you can.`,
        ]
      : [],
  }
}
