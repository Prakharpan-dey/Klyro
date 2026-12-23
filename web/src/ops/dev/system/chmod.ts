/** File permissions on Linux and macOS, as a number, as letters and as boxes. */

export const WHO = ['owner', 'group', 'others'] as const
export const MAY = ['read', 'write', 'run'] as const

/** Bits of a mode: 0o400 is the owner's read, 0o1 is others' run. */
export const bitOf = (who: number, may: number) => 1 << ((2 - who) * 3 + (2 - may))

export const SPECIAL = [
  { bit: 0o4000, label: 'Run as its owner (setuid)' },
  { bit: 0o2000, label: 'Run as its group (setgid)' },
  { bit: 0o1000, label: 'Only owners may delete (sticky)' },
]

export const toOctal = (mode: number) => mode.toString(8).padStart(mode > 0o777 ? 4 : 3, '0')

/** As ls shows it, without the letter for the kind of file. */
export function toLetters(mode: number): string {
  let out = ''
  for (let who = 0; who < 3; who++) {
    out += mode & bitOf(who, 0) ? 'r' : '-'
    out += mode & bitOf(who, 1) ? 'w' : '-'
    const run = Boolean(mode & bitOf(who, 2))
    const special = Boolean(mode & SPECIAL[who].bit)
    const letter = who === 2 ? 't' : 's'
    out += special ? (run ? letter : letter.toUpperCase()) : run ? 'x' : '-'
  }
  return out
}

/** 755, 0o755, rwxr-xr-x, or a whole line of ls -l. */
export function readMode(text: string): number {
  const given = text.trim().split(/\s+/)[0]
  const octal = /^(?:0o)?([0-7]{1,5})$/i.exec(given)?.[1]
  if (octal !== undefined) {
    const mode = parseInt(octal, 8)
    if (mode > 0o7777) throw new Error('A mode has at most four digits, up to 7777')
    return mode
  }
  if (/^\d+$/.test(given)) throw new Error('Each digit goes from 0 to 7')
  const words = /^[ugo]=[rwxst]*(?:,[ugo]=[rwxst]*)*$/.test(given)
  if (words) {
    let mode = 0
    for (const part of given.split(',')) {
      const who = 'ugo'.indexOf(part[0])
      for (const c of part.slice(2)) {
        if (c === 't' ? who !== 2 : c === 's' && who === 2) {
          throw new Error(`${c} does not go with ${part[0]}: s is for u and g, and t for o`)
        }
        mode |= 'rwx'.includes(c) ? bitOf(who, 'rwx'.indexOf(c)) : SPECIAL[who].bit
      }
    }
    return mode
  }
  // a letter for the kind of file in front, and + @ or . after when there is more to it
  const letters = /^[-dlbcps]?((?:[r-][w-][xsS-]){2}[r-][w-][xtT-])[+@.]?$/.exec(given)?.[1]
  if (!letters) throw new Error('Type a mode such as 755 or rwxr-xr-x')
  let mode = 0
  for (let who = 0; who < 3; who++) {
    const [r, w, x] = letters.slice(who * 3, who * 3 + 3)
    if (r === 'r') mode |= bitOf(who, 0)
    if (w === 'w') mode |= bitOf(who, 1)
    if (/[xst]/.test(x)) mode |= bitOf(who, 2)
    if (/[st]/i.test(x)) mode |= SPECIAL[who].bit
  }
  return mode
}

/** The same said with letters: u=rwx,g=rx,o=rx. */
export function toSymbolic(mode: number): string {
  const [u, g, o] = ['u', 'g', 'o'].map((name, who) => {
    const set = ['r', 'w', 'x'].filter((_, may) => mode & bitOf(who, may)).join('')
    const special = mode & SPECIAL[who].bit ? (who === 2 ? 't' : 's') : ''
    return `${name}=${set}${special}`
  })
  return `${u},${g},${o}`
}

export function modeNotes(mode: number): string[] {
  const notes: string[] = []
  const any = [0, 1, 2].map((who) => (mode >> ((2 - who) * 3)) & 7)
  if (any[2] & 2) notes.push('Anyone on the computer can change this file.')
  if (mode & 0o4000 && any[2] & 1) {
    notes.push('Anyone who runs it does so with its owner’s rights, which attackers look for.')
  }
  if ((any[0] & 4) === 0 && any[1] + any[2] > 0) {
    notes.push('The owner cannot read it, though others can do something with it.')
  }
  return notes
}

export const READY_MODES = [
  { mode: 0o644, label: 'Ordinary file' },
  { mode: 0o755, label: 'Program or folder' },
  { mode: 0o600, label: 'Private file, SSH key' },
  { mode: 0o700, label: 'Private folder, .ssh' },
  { mode: 0o664, label: 'File shared with a group' },
  { mode: 0o775, label: 'Folder shared with a group' },
  { mode: 0o444, label: 'Read only' },
]
