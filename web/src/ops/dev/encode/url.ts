import { wellFormed, type Made } from '../made'

export interface UrlOptions {
  /** a whole address keeps the marks that hold it together: : / ? & = # */
  part: 'value' | 'address'
  /** a space as + the way forms write it, and + read as a space */
  plus: boolean
}

type Result = Pick<Made, 'text' | 'notes'>

const hex = (char: string) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`

export function encodeUrl(text: string, { part, plus }: UrlOptions): Result {
  const whole = wellFormed(text)
  const lines = whole.split(/(\r?\n)/).map((line, i) => {
    if (i % 2) return line
    let made =
      part === 'value'
        ? // encodeURIComponent leaves these alone, and some servers trip over them
          encodeURIComponent(line).replace(/[!'()*]/g, hex)
        : // what is encoded already stays as it is, and [ ] belong to IPv6 addresses
          encodeURI(plus ? spacesAsPlus(line) : line)
            .replace(/%25(?=[\da-f]{2})/gi, '%')
            .replace(/%5B/g, '[')
            .replace(/%5D/g, ']')
    if (plus && part === 'value') made = made.replaceAll('%20', '+')
    return made
  })
  return {
    text: lines.join(''),
    notes:
      whole === text
        ? []
        : ['Half of an emoji code cannot be written in an address; it is \uFFFD.'],
  }
}

/** Only in the query: in the path of an address a + is a plus and nothing else. */
const spacesAsPlus = (address: string) =>
  address.replace(
    /^([^?#]*\?)([^#]*)/,
    (_, front: string, query: string) => front + query.replaceAll(' ', '+'),
  )

export function decodeUrl(text: string, { part, plus }: UrlOptions): Result {
  let broken = 0
  const spaced = plus ? text.replaceAll('+', ' ') : text
  const made = spaced.replace(/(?:%[\da-f]{2})+/gi, (run) => {
    try {
      return part === 'address' ? decodeURI(run) : decodeURIComponent(run)
    } catch {
      // bytes that are not UTF-8: read what can be read and leave the rest as written
      return run.replace(
        /%[0-7][\da-f]|%[c-f][\da-f](?:%[89ab][\da-f])+|%[89a-f][\da-f]/gi,
        (each) => {
          try {
            return part === 'address' ? decodeURI(each) : decodeURIComponent(each)
          } catch {
            broken++
            return each
          }
        },
      )
    }
  })
  const loose = text.match(/%(?![\da-f]{2})/gi)?.length ?? 0
  const notes = []
  if (broken) {
    notes.push(
      `${broken === 1 ? 'One code is' : `${broken} codes are`} not UTF-8 text and ${broken === 1 ? 'was' : 'were'} left as written.`,
    )
  }
  if (loose) notes.push('A % that does not start a code was left as it is.')
  return { text: made, notes }
}
