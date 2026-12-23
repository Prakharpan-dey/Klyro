/**
 * The tools a visitor pinned, by slug, in the order they were pinned. Kept in
 * this browser and nowhere else, and only what was pinned on purpose: which
 * tools someone merely used is never written down.
 */

export const MOST_PINS = 8

const KEY = 'klyro.pins'
/** The menu before this one kept its open sections here. */
const OLD_KEY = 'klyro.rail.open'

const known = (value: unknown): string[] =>
  Array.isArray(value)
    ? [...new Set(value.filter((v): v is string => typeof v === 'string'))].slice(0, MOST_PINS)
    : []

function read(): string[] {
  try {
    localStorage.removeItem(OLD_KEY)
    return known(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  } catch {
    // storage blocked, or a value changed by hand: start with none
    return []
  }
}

let pins: string[] | undefined
const listeners = new Set<() => void>()

export function getPins(): string[] {
  pins ??= read()
  return pins
}

function set(next: string[]) {
  pins = next
  try {
    if (next.length) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // they last for this visit then
  }
  for (const tell of listeners) tell()
}

/** False when there is no room for another. Pins of tools that are gone take none. */
export function togglePin(slug: string, exists: (slug: string) => boolean = () => true): boolean {
  const now = getPins().filter(exists)
  if (now.includes(slug)) set(now.filter((each) => each !== slug))
  else if (now.length >= MOST_PINS) return false
  else set([...now, slug])
  return true
}

/** Also told when another tab changes them. */
export function onPins(tell: () => void): () => void {
  const elsewhere = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== null) return
    pins = undefined
    tell()
  }
  listeners.add(tell)
  if (typeof window !== 'undefined') window.addEventListener('storage', elsewhere)
  return () => {
    listeners.delete(tell)
    if (typeof window !== 'undefined') window.removeEventListener('storage', elsewhere)
  }
}

/** For tests: as if the page had just been opened. */
export function forgetPins() {
  pins = undefined
}
