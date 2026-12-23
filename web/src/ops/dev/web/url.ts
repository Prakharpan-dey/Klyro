import { wellFormed } from '../made'

/** Taking an address apart, changing it and putting it back. */

export interface UrlParts {
  scheme: string
  user: string
  password: string
  host: string
  port: string
  path: string
  hash: string
  params: [string, string][]
}

/** Added by advertising and mail programs to follow people, never needed by the page. */
const TRACKERS =
  /^(utm_\w+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|li_fat_id|igshid|igsh|mc_cid|mc_eid|_hsenc|_hsmi|__hs\w+|hsCtaTracking|vero_id|vero_conv|oly_anon_id|oly_enc_id|_openstat|wickedid|rb_clickid|s_cid|mkt_tok|epik|_ga|_gl|srsltid|ref_src|ref_url|spm|scm|cvid|oicd|ysclid|zanpid|pk_\w+|mtm_\w+|matomo_\w+|piwik_\w+|sc_(campaign|channel|content|medium|outcome|geo|country)|trk_\w+|at_(medium|campaign|custom\d|ptr_name)|cmpid|_branch_match_id|_kx|sharesource)$/i

export const isTracker = (name: string) => TRACKERS.test(name)

export function parseUrl(text: string): UrlParts {
  const given = text.trim()
  if (!given) throw new Error('Type or paste an address first')
  // example.com/a is what people paste; a: with a number after it is a port, not a scheme
  const whole = /^[a-z][a-z\d+.-]*:(?!\d+(\/|$))/i.test(given) ? given : `https://${given}`
  let url: URL
  try {
    url = new URL(whole)
  } catch {
    throw new Error('This is not a whole address, such as https://example.com/page?a=1')
  }
  // some browsers take "hello world" for the name of a site
  if (/[\s%]/.test(url.hostname)) {
    throw new Error('This is not a whole address, such as https://example.com/page?a=1')
  }
  return {
    scheme: url.protocol.replace(/:$/, ''),
    user: decode(url.username),
    password: decode(url.password),
    host: url.hostname,
    port: url.port,
    path: url.pathname,
    hash: decode(url.hash.replace(/^#/, '')),
    params: [...url.searchParams],
  }
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

export interface QueryPart {
  name: string
  value: string
  /** as it stands in the address; gone once it is changed here */
  raw?: string
  /** its codes are not UTF-8, so they are shown and kept as codes */
  coded?: boolean
}

const cut = (text: string) => {
  const [, front, query, hash] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/s.exec(text.trim())!
  return { front, query, hash: hash ?? '' }
}

function isCoded(raw: string): boolean {
  try {
    decodeURIComponent(raw)
    return false
  } catch {
    return /%[\da-f]{2}/i.test(raw)
  }
}

export function queryParts(text: string): QueryPart[] {
  const { query } = cut(text)
  if (!query) return []
  return query.split('&').map((raw) => {
    const at = raw.indexOf('=')
    const plain = (part: string) => decode(part.replaceAll('+', ' '))
    const coded = isCoded(raw) || undefined
    return at < 0
      ? { raw, coded, name: plain(raw), value: '' }
      : { raw, coded, name: plain(raw.slice(0, at)), value: plain(raw.slice(at + 1)) }
  })
}

/** The address with this query. What was not touched keeps its exact spelling. */
export function buildUrl(text: string, parts: QueryPart[]): string {
  const { front, hash } = cut(text)
  const query = parts
    .filter(({ raw, name, value }) => raw !== undefined || name || value)
    .map(({ raw, name, value, coded }) => {
      if (raw !== undefined) return raw
      const made = value ? `${escape(name)}=${escape(value)}` : escape(name)
      return coded ? made.replace(/%25(?=[\da-f]{2})/gi, '%') : made
    })
    .join('&')
  return front + (query ? `?${query}` : '') + hash
}

/** Only what would break the query; the rest stays readable. */
const escape = (text: string) =>
  encodeURIComponent(wellFormed(text)).replace(/%(3A|2F|2C|40|3B|24|5B|5D)/gi, (code) =>
    decodeURIComponent(code),
  )

/** The same address without trackers. What is left keeps its exact spelling. */
export function stripTrackers(text: string): { url: string; removed: string[] } {
  const given = text.trim()
  const [, front, query, hash] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/s.exec(given)!
  const removed: string[] = []
  const kept = (query ?? '').split('&').filter((pair) => {
    const name = decode(pair.split('=')[0].replaceAll('+', ' '))
    if (!isTracker(name)) return Boolean(pair)
    removed.push(name)
    return false
  })
  if (!removed.length) return { url: given, removed }
  return { url: front + (kept.length ? `?${kept.join('&')}` : '') + (hash ?? ''), removed }
}

export interface Campaign {
  source: string
  medium: string
  campaign: string
  id: string
  term: string
  content: string
}

/** Counted apart, "Email" and "email" split one campaign in two. */
export const plainTag = (text: string) => text.trim().toLowerCase().replace(/\s+/g, '_')

/** One tagged address for each line. Earlier tags are replaced, other settings stay. */
export function campaignUrls(text: string, campaign: Campaign, plain: boolean) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  return lines.map((line) => {
    try {
      if (/^javascript:/i.test(line)) throw new Error('Not a web address')
      const scheme = /^[a-z][a-z\d+.-]*:(?!\d)/i.exec(line)?.[0]
      if (scheme && !line.startsWith(`${scheme}//`)) throw new Error('Not a web address')
      const whole = (scheme ? line : `https://${line.replace(/^\/\//, '')}`).replace(/\s/g, '%20')
      const { host } = parseUrl(whole)
      // "notes" by itself is a word and not a site
      if (!scheme && !/\.|^localhost$|^\[/.test(host)) throw new Error('Not a web address')
      const [, front, query, hash] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/s.exec(whole)!
      const names = Object.entries(campaign).filter(([, value]) => value.trim())
      const own = new Set(names.map(([name]) => `utm_${name}`))
      const kept = (query ?? '').split('&').filter((pair) => pair && !own.has(pair.split('=')[0]))
      const added = names.map(
        ([name, value]) =>
          `utm_${name}=${encodeURIComponent(plain ? plainTag(value) : value.trim())}`,
      )
      return { line, url: `${front}?${[...kept, ...added].join('&')}${hash ?? ''}` }
    } catch (err) {
      return { line, problem: err instanceof Error ? err.message : String(err) }
    }
  })
}
