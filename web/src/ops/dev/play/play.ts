import prelude from './prelude.js?raw'

export type LineKind = 'log' | 'warn' | 'error' | 'table'

export interface PlayLine {
  kind: LineKind
  text: string
  /** where in the visitor's own code it went wrong */
  line?: number
}

export type PlayMessage =
  | { kind: 'ready' }
  | { kind: LineKind; text: string; line?: number; run: number }
  | { kind: 'flood' | 'clear' | 'end' | 'failed' | 'toomuch'; text: string; run: number }

const KINDS = new Set([
  'ready',
  'log',
  'warn',
  'error',
  'table',
  'flood',
  'clear',
  'end',
  'failed',
  'toomuch',
])

/** Whatever runs in there can also send messages of its own, so none is trusted. */
export function readMessage(data: unknown): PlayMessage | undefined {
  if (typeof data !== 'object' || data === null) return undefined
  const { kind, text, line, run } = data as Record<string, unknown>
  if (typeof kind !== 'string' || !KINDS.has(kind)) return undefined
  if (kind === 'ready') return { kind }
  if (typeof text !== 'string' || typeof run !== 'number') return undefined
  return {
    kind: kind as LineKind,
    text: text.slice(0, 25_000),
    run,
    ...(typeof line === 'number' && line > 0 && { line }),
  }
}

const HEAD = prelude.trimEnd()
/** Lines that stand before the visitor's own first one. */
export const LINES_BEFORE = HEAD.split('\n').length + 1

/**
 * What the worker is given. The code stands in a function, so that await works
 * everywhere in it, and so that its end and its failure can both be told.
 */
export const wrapCode = (code: string) =>
  `${HEAD}
;(async () => {
${code}
})().then(
  () => self.dispatchEvent(new Event('klyro-end')),
  (error) => self.dispatchEvent(Object.assign(new Event('klyro-fail'), { error })),
)`

/** A line of the worker as a line of what was typed; nothing when it is neither. */
export function ownLine(line: number | undefined, code: string): number | undefined {
  if (line === undefined) return undefined
  const own = line - LINES_BEFORE
  return own > 0 && own <= code.split('\n').length ? own : undefined
}

/** The start of a page that runs `script` and nothing else. */
export const framePage = (script: string) => `<!doctype html><script src="${script}"></script>`
