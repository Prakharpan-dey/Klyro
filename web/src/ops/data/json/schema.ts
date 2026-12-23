import { Validator, type Schema, type SchemaDraft } from '@cfworker/json-schema'
import type { Json, JsonObject } from './parse'
import { plainNumber } from './compare'
import { toPlain } from './parse'
import { pathOf } from './tree'

export interface SchemaProblem {
  /** as code would write it */
  path: string
  problem: string
}

const isObject = (value: Json): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && value.kind === 'object'
const get = (value: Json, key: string) =>
  isObject(value) ? value.entries.find(([name]) => name === key)?.[1] : undefined

const TYPES = new Set(['array', 'boolean', 'integer', 'null', 'number', 'object', 'string'])
/** Keys whose value is data rather than more schema. */
const DATA_KEYS = new Set(['const', 'enum', 'default', 'examples'])
/** Keys that hold schemas under names of the author's own. */
const NAMED = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
])

/** How much a value reads like a schema; data can use some of the same words. */
export function schemaScore(value: Json): number {
  if (!isObject(value)) return 0
  let score = 0
  for (const [key, inner] of value.entries) {
    if (key === '$schema' && typeof inner === 'string' && /json-schema/.test(inner)) score += 10
    else if (key === 'type') {
      const names = Array.isArray(inner) ? inner : [inner]
      if (names.length && names.every((name) => typeof name === 'string' && TYPES.has(name)))
        score += 2
    } else if (key === 'required') {
      if (Array.isArray(inner) && inner.every((name) => typeof name === 'string')) score += 2
    } else if (NAMED.has(key)) {
      if (
        isObject(inner) &&
        inner.entries.every(([, each]) => isObject(each) || typeof each === 'boolean')
      ) {
        score += inner.entries.length ? 3 : 1
      }
    } else if (key === '$ref') score += typeof inner === 'string' ? 3 : 0
    else if (['oneOf', 'anyOf', 'allOf'].includes(key)) {
      if (Array.isArray(inner) && inner.length && inner.every(isObject)) score += 3
    } else if (
      ['items', 'additionalProperties', 'not', 'enum', 'const', 'format', 'pattern'].includes(key)
    ) {
      score += 1
    }
  }
  return score
}

/** The version of the rules a schema asks for; the newest when it does not say. */
function draftOf(schema: Json): SchemaDraft {
  const named = get(schema, '$schema')
  if (typeof named !== 'string') return '2020-12'
  if (/draft-0?[1-3]\b/.test(named)) {
    throw new Error('The schema is written for an older draft than 4, which works differently')
  }
  if (/draft-0?4/.test(named)) return '4'
  if (/draft-0?[67]/.test(named)) return '7'
  return /2019-09/.test(named) ? '2019-09' : '2020-12'
}

/** Turns "#/users/0/full name" into the positions of each step. */
function positions(root: Json, pointer: string): number[] {
  const at: number[] = []
  let value: Json | undefined = root
  for (const raw of pointer.split('/').slice(1)) {
    const step = decodeURIComponent(raw).replaceAll('~1', '/').replaceAll('~0', '~')
    if (value === undefined) break
    if (Array.isArray(value)) {
      at.push(Number(step))
      value = value[Number(step)]
    } else if (isObject(value)) {
      // of repeated keys the last is the one that was checked
      const i = value.entries.findLastIndex(([name]) => name === step)
      if (i < 0) break
      at.push(i)
      value = value.entries[i][1]
    }
  }
  return at
}

/** Rules that only say "something inside is wrong"; the inside speaks for itself. */
const WRAPPERS = new Set([
  'properties',
  'patternProperties',
  'additionalProperties',
  'items',
  'prefixItems',
  'additionalItems',
  'allOf',
  '$ref',
  '$dynamicRef',
  '$recursiveRef',
  'if',
  'then',
  'else',
  'dependentSchemas',
  'dependencies',
  'unevaluatedProperties',
  'unevaluatedItems',
  'propertyNames',
])

/** Python and others allow \\- and \\@ in a pattern; JavaScript only where they are needed. */
export function plainPattern(pattern: string): string {
  try {
    new RegExp(pattern, 'u')
    return pattern
  } catch {
    let inClass = false
    return pattern.replace(/\\([^])|[[\]]/g, (whole, escaped?: string) => {
      if (escaped === undefined) {
        inClass = whole === '['
        return whole
      }
      const needed = /[\^$\\.*+?()[\]{}|/a-zA-Z0-9]/.test(escaped) || (inClass && escaped === '-')
      return needed ? whole : escaped
    })
  }
}

/** The schema as plain JavaScript, its patterns made readable and its types checked. */
function prepare(schema: Json): Schema | boolean {
  const visit = (value: Json): unknown => {
    if (Array.isArray(value)) return value.map(visit)
    if (!isObject(value)) return toPlain(value)
    return Object.fromEntries(
      value.entries.map(([key, inner]): [string, unknown] => {
        if (DATA_KEYS.has(key)) return [key, toPlain(inner)]
        if (NAMED.has(key) && isObject(inner)) {
          const own = inner.entries.map(([name, each]): [string, unknown] => [
            key === 'patternProperties' ? plainPattern(name) : name,
            visit(each),
          ])
          return [key, Object.fromEntries(own)]
        }
        if (key === 'pattern' && typeof inner === 'string') return [key, plainPattern(inner)]
        if (key === 'type') {
          const wrong = (Array.isArray(inner) ? inner : [inner]).find(
            (name) => typeof name === 'string' && !TYPES.has(name),
          )
          if (wrong !== undefined) {
            throw new Error(`"${String(wrong)}" is not a type JSON Schema knows`)
          }
        }
        return [key, visit(inner)]
      }),
    )
  }
  return visit(schema) as Schema | boolean
}

/** The package's messages, in words that do not need the specification beside them. */
function reword(keyword: string, error: string): string {
  const quoted = [...error.matchAll(/"([^"]*)"/g)].map((match) => match[1])
  switch (keyword) {
    case 'type': {
      const [is, ...expected] = quoted
      return `This is ${is}, and ${expected.join(' or ')} is expected.`
    }
    case 'required':
      return error.replace(
        /^Instance does not have required property (.*)\.$/s,
        'The key $1 is missing.',
      )
    case 'false':
      return 'The schema does not allow this here.'
    case 'enum':
      return error.replace('Instance does not match any of', 'This is none of')
    case 'const':
      return error.replace('Instance does not match', 'This is not')
    case 'exclusiveMinimum':
      return error.replace('is less than', 'is not more than')
    case 'maxProperties':
      return error.replace('Instance does not have at least', 'This has more than')
    case 'anyOf':
      return 'This fits none of the choices the schema gives (anyOf).'
    case 'oneOf': {
      const matches = /\((\d+) matches/.exec(error)?.[1]
      return matches === '0'
        ? 'This fits none of the choices the schema gives (oneOf).'
        : `This fits ${matches} of the choices the schema gives, and only one may fit (oneOf).`
    }
    case 'not':
      return 'This fits what the schema rules out (not).'
    default:
      return error.replace(/^Instance /, 'This ').replace(/ {2,}/g, ' ')
  }
}

/** Whether any number is too long to be compared exactly. */
export function hasLongNumbers(value: Json): boolean {
  if (Array.isArray(value)) return value.some(hasLongNumbers)
  if (isObject(value)) return value.entries.some(([, inner]) => hasLongNumbers(inner))
  if (value === null || typeof value !== 'object') return false
  return plainNumber(value.text) !== plainNumber(String(Number(value.text)))
}

export function checkSchema(data: Json, schema: Json): SchemaProblem[] {
  if (!isObject(schema) && typeof schema !== 'boolean') {
    throw new Error('A schema is an object, and this is not one')
  }
  let result
  try {
    const validator = new Validator(prepare(schema), draftOf(schema), false)
    result = validator.validate(toPlain(data))
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const missing = /Unresolved \$ref "([^"]+)"/.exec(message)?.[1]
    throw new Error(
      missing
        ? `The schema points to ${missing}, which is not in it. Schemas on other sites are not fetched`
        : `The schema itself does not work: ${message.split('\n')[0]}`,
    )
  }
  if (result.valid) return []

  // a choice that fits none is one problem, not one for every branch
  const choices = result.errors
    .filter(({ keyword }) => keyword === 'anyOf' || keyword === 'oneOf')
    .map(({ instanceLocation, keywordLocation }) => ({ instanceLocation, keywordLocation }))
  const inChoice = (instance: string, keyword: string) =>
    choices.some(
      (each) =>
        keyword.startsWith(`${each.keywordLocation}/`) &&
        instance.startsWith(each.instanceLocation),
    )

  const seen = new Set<string>()
  const problems: SchemaProblem[] = []
  const add = (all: boolean) => {
    for (const { instanceLocation, keyword, keywordLocation, error } of result.errors) {
      if (!all && WRAPPERS.has(keyword) && !/does not have/.test(error)) continue
      if (inChoice(instanceLocation, keywordLocation)) continue
      const path = pathOf(data, positions(data, instanceLocation)) || '(everything)'
      const problem = reword(keyword, error)
      const key = `${path}\0${problem}`
      if (seen.has(key)) continue
      seen.add(key)
      problems.push({ path, problem })
    }
  }
  add(false)
  // a schema of false, say, gives nothing but the wrappers to go by
  if (!problems.length) add(true)
  return problems
}

interface Seen {
  kinds: Set<string>
  /** formats every text so far has matched */
  formats?: Set<string>
  objects: number
  fields: Map<string, { seen: Seen; count: number }>
  items?: Seen
}

const FORMATS: Record<string, RegExp> = {
  'date-time': /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/,
  date: /^\d{4}-\d\d-\d\d$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  uuid: /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i,
  uri: /^https?:\/\/\S+$/,
}

const judges = new Map<string, Validator>()
function judge(format: string): Validator {
  let found = judges.get(format)
  if (!found) judges.set(format, (found = new Validator({ type: 'string', format })))
  return found
}

const nothing = (): Seen => ({ kinds: new Set(), objects: 0, fields: new Map() })

function look(value: Json, seen: Seen) {
  if (value === null) seen.kinds.add('null')
  else if (typeof value === 'boolean') seen.kinds.add('boolean')
  else if (typeof value === 'string') {
    seen.kinds.add('string')
    // the same judge that will check it later, so a sample always fits its own schema
    const fits = Object.keys(FORMATS).filter(
      (name) => FORMATS[name].test(value) && judge(name).validate(value).valid,
    )
    seen.formats = new Set(seen.formats ? fits.filter((name) => seen.formats!.has(name)) : fits)
  } else if (Array.isArray(value)) {
    seen.kinds.add('array')
    seen.items ??= nothing()
    for (const item of value) look(item, seen.items)
  } else if (value.kind === 'number') {
    seen.kinds.add(Number.isInteger(Number(value.text)) ? 'integer' : 'number')
  } else {
    seen.kinds.add('object')
    seen.objects++
    for (const [key, inner] of new Map(value.entries)) {
      let field = seen.fields.get(key)
      if (!field) seen.fields.set(key, (field = { seen: nothing(), count: 0 }))
      field.count++
      look(inner, field.seen)
    }
  }
}

export interface MakeSchemaOptions {
  /** turn away keys the sample does not have */
  strict: boolean
}

/** A schema every value in the sample passes, no stricter than the sample shows. */
export function makeSchema(value: Json, { strict }: MakeSchemaOptions): Json {
  const root = nothing()
  look(value, root)
  const object = (entries: [string, Json][]): JsonObject => ({ kind: 'object', entries })

  const write = (seen: Seen): [string, Json][] => {
    const { kinds } = seen
    // every whole number is a number, so naming both says the same twice
    if (kinds.has('number')) kinds.delete('integer')
    const names = [...kinds]
    const out: [string, Json][] = []
    if (names.length) out.push(['type', names.length === 1 ? names[0] : names])
    const [format] = seen.formats ?? []
    // a format speaks of text alone, so other kinds beside it do no harm
    if (format) out.push(['format', format])
    if (kinds.has('object')) {
      const fields = [...seen.fields]
      out.push([
        'properties',
        object(fields.map(([key, field]) => [key, object(write(field.seen))])),
      ])
      const always = fields.filter(([, field]) => field.count === seen.objects).map(([key]) => key)
      if (always.length) out.push(['required', always])
      if (strict) out.push(['additionalProperties', false])
    }
    if (seen.items) out.push(['items', object(write(seen.items))])
    return out
  }
  return object([['$schema', 'https://json-schema.org/draft/2020-12/schema'], ...write(root)])
}
