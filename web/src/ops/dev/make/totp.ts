import { fromBase32 } from '../encode/bytes'

/** The six-digit codes of sign-in apps (RFC 6238). */

export interface TotpSettings {
  secret: string
  digits: number
  /** seconds each code lasts */
  period: number
  hash: 'SHA-1' | 'SHA-256' | 'SHA-512'
  /** who it is for, when the secret came as a link */
  label?: string
}

/** Reads the otpauth:// link behind a QR code, or a bare secret with the usual settings. */
export function readTotp(text: string): TotpSettings {
  const given = text.trim()
  if (!/^otpauth:/i.test(given)) return { secret: given, digits: 6, period: 30, hash: 'SHA-1' }
  let url: URL
  try {
    url = new URL(given)
  } catch {
    throw new Error('This otpauth:// link is not complete')
  }
  if (!/^otpauth:\/\/totp\//i.test(given)) {
    throw new Error('Only codes that change with time work here, and this link is for another kind')
  }
  const params = url.searchParams
  const secret = params.get('secret')
  if (!secret) throw new Error('There is no secret in this link')
  const hash = `SHA-${(params.get('algorithm') ?? 'SHA1').replace(/^SHA-?/i, '')}`
  if (hash !== 'SHA-1' && hash !== 'SHA-256' && hash !== 'SHA-512') {
    throw new Error(`This link asks for ${params.get('algorithm')}, which is not one codes use`)
  }
  const number = (name: string, usual: number, low: number, high: number) => {
    const value = Number(params.get(name) ?? usual)
    if (!Number.isInteger(value) || value < low || value > high) {
      throw new Error(`The ${name} in this link is not a number that works`)
    }
    return value
  }
  let label = url.pathname.replace(/^\/+(totp\/)?/i, '')
  try {
    label = decodeURIComponent(label)
  } catch {
    // shown as it is
  }
  return {
    secret,
    digits: number('digits', 6, 6, 10),
    period: number('period', 30, 1, 86400),
    hash,
    label: label || undefined,
  }
}

export async function totpCode(settings: TotpSettings, now = Date.now()): Promise<string> {
  const { secret, digits, period, hash } = settings
  const bytes = fromBase32(secret)
  if (!bytes.length) throw new Error('Type a secret first')
  const key = await crypto.subtle.importKey(
    'raw',
    bytes as BufferSource,
    { name: 'HMAC', hash },
    false,
    ['sign'],
  )
  const counter = new DataView(new ArrayBuffer(8))
  counter.setBigUint64(0, BigInt(Math.floor(now / 1000 / period)))
  const made = new DataView(await crypto.subtle.sign('HMAC', key, counter.buffer))
  const at = made.getUint8(made.byteLength - 1) & 15
  const value = made.getUint32(at) & 0x7fffffff
  return String(value % 10 ** digits).padStart(digits, '0')
}
