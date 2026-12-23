import { parseJson, type Json } from '../../data/json/parse'
import { printJson } from '../../data/json/print'
import { fromBase64, toBase64 } from '../encode/base64'
import { privateKeyBytes, publicKeyBytes, readPem } from '../make/der'

export interface Claim {
  name: string
  value: string
  /** what a standard claim is for, or the date behind a number */
  meaning?: string
}

export interface DecodedJwt {
  header: string
  payload: string
  algorithm: string
  signature: string
  claims: Claim[]
  /** what its dates say, which is not whether it is genuine */
  dates: { state: 'open' | 'expired' | 'early' | 'none'; text: string }
  warnings: string[]
}

const CLAIMS: Record<string, string> = {
  iss: 'Who made it',
  sub: 'Who or what it is about',
  aud: 'Who it is for',
  exp: 'Not valid after',
  nbf: 'Not valid before',
  iat: 'Made at',
  jti: 'Its own ID',
  auth_time: 'Signed in at',
  scope: 'What it allows',
  azp: 'Which app asked for it',
}
const DATES = new Set(['exp', 'nbf', 'iat', 'auth_time'])

function readPart(part: string, what: string): { text: string; value: Json } {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(fromBase64(part))
  } catch {
    throw new Error(`The ${what} of this token is not Base64 text`)
  }
  try {
    const { value } = parseJson(text)
    return { text: printJson(value, { indent: 2 }), value }
  } catch {
    throw new Error(`The ${what} of this token is not JSON`)
  }
}

const field = (value: Json, name: string): Json | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && value.kind === 'object'
    ? value.entries.findLast(([key]) => key === name)?.[1]
    : undefined

function seconds(value: Json | undefined): number | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  return value.kind === 'number' ? Number(value.text) : undefined
}

export function dateOf(time: number): string {
  const date = new Date(time * 1000)
  return Number.isNaN(date.getTime())
    ? 'not a date'
    : `${date
        .toISOString()
        .replace('T', ' ')
        .replace(/\.\d+Z$/, '')} UTC`
}

/** Tokens get copied with what is around them: "Authorization: Bearer …", quotes, line breaks. */
export function cleanToken(text: string): string {
  return text
    .trim()
    .replace(/^(?:authorization:\s*)?bearer\s+/i, '')
    .replace(/^["']|["',;]+$/g, '')
    .replace(/\s+/g, '')
}

export function decodeJwt(text: string, now = Date.now()): DecodedJwt {
  const token = cleanToken(text)
  const parts = token.split('.')
  if (parts.length === 5) {
    throw new Error('This token is encrypted (JWE), so only the one with its key can read it')
  }
  if (parts.length !== 3) {
    throw new Error(
      `A token has three parts with dots between them, and this has ${parts.length === 1 ? 'only one' : parts.length}`,
    )
  }
  const header = readPart(parts[0], 'header')
  const payload = readPart(parts[1], 'payload')
  const given = field(header.value, 'alg')
  const algorithm = typeof given === 'string' ? given : ''

  const { value } = payload
  const claims: Claim[] = []
  if (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    value.kind === 'object'
  ) {
    for (const [name, each] of value.entries) {
      const time = DATES.has(name) ? seconds(each) : undefined
      const meaning = Object.hasOwn(CLAIMS, name) ? CLAIMS[name] : undefined
      claims.push({
        name,
        value: typeof each === 'string' ? each : printJson(each, { indent: 0 }),
        meaning: time === undefined ? meaning : `${meaning} ${dateOf(time)}`,
      })
    }
  }

  const date = (name: string) => {
    const each = field(value, name)
    // a date in quotes is wrong, but better read than passed over
    return typeof each === 'string' && /^\d{9,13}$/.test(each) ? Number(each) : seconds(each)
  }
  const [exp, nbf] = [date('exp'), date('nbf')]
  const at = now / 1000
  const dates: DecodedJwt['dates'] =
    exp !== undefined && exp <= at
      ? { state: 'expired', text: `Expired on ${dateOf(exp)}` }
      : nbf !== undefined && nbf > at
        ? { state: 'early', text: `Not valid until ${dateOf(nbf)}` }
        : exp !== undefined
          ? { state: 'open', text: `In date until ${dateOf(exp)}` }
          : field(value, 'exp') !== undefined
            ? {
                state: 'none',
                text: 'Its end date cannot be read; it has to be a number of seconds',
              }
            : { state: 'none', text: 'It has no end date, so it never runs out by itself' }

  const warnings: string[] = []
  if (/^none$/i.test(algorithm)) {
    warnings.push(
      'It says "none" for its signature, so anyone could have written it. Never trust one.',
    )
  } else if (!algorithm) warnings.push('Its header does not say how it was signed.')
  else if (!parts[2]) warnings.push('Its signature is missing, so it cannot be checked.')
  for (const name of ['exp', 'nbf']) {
    const each = field(value, name)
    if (each !== undefined && seconds(each) === undefined) {
      warnings.push(
        `${name} is ${typeof each === 'string' ? 'text' : 'something else'} here and has to be a number; many programs refuse such a token.`,
      )
    }
  }
  const names = claims.map(({ name }) => name)
  const twice = names.find((name, i) => names.indexOf(name) !== i)
  if (twice !== undefined) {
    warnings.push(`${twice} is there twice. Programs differ in which one they believe.`)
  }
  const critical = field(header.value, 'crit')
  if (critical !== undefined) {
    warnings.push(
      `Its header says that ${printJson(critical, { indent: 0 })} must be understood (crit). A program that does not know them has to refuse it, whatever its signature.`,
    )
  }
  if (exp !== undefined && exp > 1e11) {
    warnings.push('Its end date is in milliseconds; the standard counts in seconds.')
  }
  return {
    header: header.text,
    payload: payload.text,
    algorithm,
    signature: parts[2],
    claims,
    dates,
    warnings,
  }
}

export const JWT_ALGORITHMS = [
  'HS256',
  'HS384',
  'HS512',
  'RS256',
  'RS384',
  'RS512',
  'PS256',
  'PS384',
  'PS512',
  'ES256',
  'ES384',
  'ES512',
  'EdDSA',
] as const
export type JwtAlgorithm = (typeof JWT_ALGORITHMS)[number]

const CURVES: Record<string, string> = { ES256: 'P-256', ES384: 'P-384', ES512: 'P-521' }

function howTo(algorithm: string) {
  const hash = `SHA-${algorithm.slice(2)}`
  if (/^HS(256|384|512)$/.test(algorithm)) {
    return { key: { name: 'HMAC', hash }, sign: { name: 'HMAC' } }
  }
  if (/^RS(256|384|512)$/.test(algorithm)) {
    return { key: { name: 'RSASSA-PKCS1-v1_5', hash }, sign: { name: 'RSASSA-PKCS1-v1_5' } }
  }
  if (/^PS(256|384|512)$/.test(algorithm)) {
    const saltLength = Number(algorithm.slice(2)) / 8
    return { key: { name: 'RSA-PSS', hash }, sign: { name: 'RSA-PSS', saltLength } }
  }
  if (Object.hasOwn(CURVES, algorithm)) {
    return {
      key: { name: 'ECDSA', namedCurve: CURVES[algorithm] },
      sign: { name: 'ECDSA', hash },
    }
  }
  if (algorithm === 'EdDSA' || algorithm === 'Ed25519') {
    return { key: { name: 'Ed25519' }, sign: { name: 'Ed25519' } }
  }
  throw new Error(`Signatures of the kind "${algorithm || 'unnamed'}" cannot be checked here`)
}

export const isShared = (algorithm: string) => algorithm.startsWith('HS')

export interface JwtKey {
  text: string
  /** a shared secret given as Base64 stands for the bytes behind it */
  base64: boolean
}

type Jwk = JsonWebKey & { kid?: string }

/**
 * The keys in a JWK or a set of them, those with the token's ID when it names
 * one. A shared secret can be JSON and no key at all, and then there are none.
 */
function readJwks(text: string, algorithm: string, keyId?: string): Jwk[] | undefined {
  let found: unknown
  try {
    found = JSON.parse(text)
  } catch {
    if (isShared(algorithm)) return undefined
    throw new Error('This looks like a JWK, but its JSON has a mistake')
  }
  const isKey = (each: unknown): each is Jwk =>
    typeof each === 'object' && each !== null && typeof (each as Jwk).kty === 'string'
  if (isKey(found)) return [found]
  const { keys } = found as { keys?: unknown }
  if (!Array.isArray(keys)) {
    if (isShared(algorithm)) return undefined
    throw new Error('This is JSON, but not a JWK: it has no kty and no list of keys')
  }
  const all = keys.filter(isKey)
  if (!all.length) throw new Error('There are no keys in this set')
  if (keyId === undefined || all.length === 1) return all
  const named = all.filter(({ kid }) => kid === keyId)
  if (!named.length) {
    throw new Error(
      `None of the ${all.length} keys in this set has the ID the token names, ${keyId}`,
    )
  }
  return named
}

async function openKeys(
  key: JwtKey,
  algorithm: string,
  use: 'sign' | 'verify',
  keyId?: string,
): Promise<CryptoKey[]> {
  if (!key.text.trim()) throw new Error('A key is needed')
  const jwks = key.text.trim().startsWith('{')
    ? readJwks(key.text.trim(), algorithm, keyId)
    : undefined
  if (!jwks) return [await openKey(key, algorithm, use)]
  const opened = await Promise.allSettled(jwks.map((jwk) => openKey(key, algorithm, use, jwk)))
  const good = opened.flatMap((each) => (each.status === 'fulfilled' ? each.value : []))
  if (!good.length) throw (opened[0] as PromiseRejectedResult).reason
  return good
}

async function openKey(
  { text, base64 }: JwtKey,
  algorithm: string,
  use: 'sign' | 'verify',
  from?: Jwk,
): Promise<CryptoKey> {
  const { key } = howTo(algorithm)
  const given = text.trim()
  let jwk: JsonWebKey | undefined = from
  if (jwk) {
    if (use === 'verify' && jwk.kty !== 'oct') {
      // a private key holds the public one as well
      const { kty, crv, x, y, n, e } = jwk
      jwk = { kty, crv, x, y, n, e }
    }
    // a key may say it is only for the other use, and that is for its owner to mind
    jwk = { ...jwk, key_ops: undefined, use: undefined, alg: undefined }
  }

  try {
    if (jwk) return await crypto.subtle.importKey('jwk', jwk, key, false, [use])
    if (isShared(algorithm)) {
      if (readPem(given)) {
        throw new Error(
          `${algorithm} uses a shared secret, not a key pair. A token that suddenly asks for this can be an attack`,
        )
      }
      const bytes = base64 ? fromBase64(given) : new TextEncoder().encode(text)
      if (!bytes.length) throw new Error('A key is needed')
      return await crypto.subtle.importKey('raw', bytes as BufferSource, key, false, [use])
    }
    const pem = readPem(given)
    if (!pem) throw new Error(`${algorithm} needs a key as PEM (-----BEGIN…) or as a JWK`)
    const form = use === 'verify' ? 'spki' : 'pkcs8'
    const bytes = use === 'verify' ? publicKeyBytes(pem) : privateKeyBytes(pem)
    return await crypto.subtle.importKey(form, bytes as BufferSource, key, false, [use])
  } catch (err) {
    if (err instanceof Error && err.constructor === Error) throw err
    throw new Error(`This key does not fit ${algorithm}`, { cause: err })
  }
}

/** Whether the signature was made with this key. Says nothing about dates. */
export async function verifyJwt(text: string, key: JwtKey): Promise<boolean> {
  const token = cleanToken(text)
  const { algorithm } = decodeJwt(token)
  const [header, payload, signature] = token.split('.')
  if (/^none$/i.test(algorithm)) throw new Error('This token has no signature to check')
  const { sign } = howTo(algorithm)
  const id = field(readPart(header, 'header').value, 'kid')
  const keys = await openKeys(key, algorithm, 'verify', typeof id === 'string' ? id : undefined)
  const made = fromBase64(signature) as BufferSource
  const body = new TextEncoder().encode(`${header}.${payload}`)
  const right = await Promise.all(keys.map((each) => crypto.subtle.verify(sign, each, made, body)))
  return right.includes(true)
}

/** The claims with new times, and everything else exactly as it was. */
export function setTimes(payload: string, from: number, seconds: number): string {
  const { value } = parseJson(payload.trim() || '{}')
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.kind !== 'object'
  ) {
    throw new Error('The claims have to be a JSON object, in { }')
  }
  const times: [string, number][] = [
    ['iat', from],
    ['exp', from + seconds],
  ]
  const entries = value.entries.filter(([name]) => name !== 'iat' && name !== 'exp')
  for (const [name, time] of times) entries.push([name, { kind: 'number', text: String(time) }])
  return printJson({ kind: 'object', entries }, { indent: 2 })
}

export async function signJwt(
  header: string,
  payload: string,
  algorithm: JwtAlgorithm,
  key: JwtKey,
): Promise<string> {
  const pack = (text: string, what: string) => {
    let value: Json
    try {
      ;({ value } = parseJson(text))
    } catch (err) {
      throw new Error(`The ${what} has a mistake: ${err instanceof Error ? err.message : err}`, {
        cause: err,
      })
    }
    if (
      value === null ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      value.kind !== 'object'
    ) {
      throw new Error(`The ${what} has to be a JSON object, in { }`)
    }
    return toBase64(new TextEncoder().encode(printJson(value, { indent: 0 })), { urlSafe: true })
  }
  const body = `${pack(header, 'header')}.${pack(payload, 'payload')}`
  const { sign } = howTo(algorithm)
  const [opened] = await openKeys(key, algorithm, 'sign')
  const made = await crypto.subtle.sign(sign, opened, new TextEncoder().encode(body))
  return `${body}.${toBase64(new Uint8Array(made), { urlSafe: true })}`
}
