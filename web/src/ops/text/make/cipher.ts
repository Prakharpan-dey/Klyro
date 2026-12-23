export type CipherKind = 'rot13' | 'caesar' | 'atbash' | 'vigenere'

export interface CipherOptions {
  kind: CipherKind
  /** the way back */
  back: boolean
  /** letters to move on, for Caesar */
  shift: number
  /** the word, for Vigenère */
  key: string
}

const turn = (letter: string, by: number) => {
  const first = letter <= 'Z' ? 65 : 97
  return String.fromCharCode(((((letter.charCodeAt(0) - first + by) % 26) + 26) % 26) + first)
}

export const caesar = (text: string, shift: number) =>
  text.replace(/[a-z]/gi, (letter) => turn(letter, shift))

const keyLetters = (key: string) =>
  key
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z]/g, '')

export function cipherText(text: string, { kind, back, shift, key }: CipherOptions): string {
  if (kind === 'rot13') return caesar(text, 13)
  if (kind === 'caesar') return caesar(text, back ? -shift : shift)
  if (kind === 'atbash') {
    return text.replace(/[a-z]/gi, (letter) => {
      const first = letter <= 'Z' ? 65 : 97
      return String.fromCharCode(first + 25 - (letter.charCodeAt(0) - first))
    })
  }
  const steps = Array.from(keyLetters(key), (letter) => letter.charCodeAt(0) - 97)
  if (!steps.length) throw new Error('The key needs at least one letter from A to Z')
  let i = 0
  // only letters use up the key, as it was done by hand
  return text.replace(/[a-z]/gi, (letter) => {
    const step = steps[i++ % steps.length]
    return turn(letter, back ? -step : step)
  })
}

/** Usual share of each letter in English, a to z, in thousandths. */
const USUAL = [
  82, 15, 28, 43, 127, 22, 20, 61, 70, 2, 8, 40, 24, 67, 75, 19, 1, 60, 63, 91, 28, 10, 24, 2, 20,
  1,
]

export interface Shifted {
  shift: number
  text: string
  /** how far its letters are from those of English; less is closer */
  distance: number
}

/** All 25 ways back, with the one that looks most like English marked by its distance. */
export function allShifts(text: string, shown = 160): Shifted[] {
  const counts = new Array<number>(26).fill(0)
  let total = 0
  for (const letter of text.toLowerCase()) {
    const i = letter.charCodeAt(0) - 97
    if (letter.length === 1 && i >= 0 && i < 26) {
      counts[i]++
      total++
    }
  }
  const start = text.slice(0, shown)
  return Array.from({ length: 25 }, (_, i) => {
    const shift = i + 1
    let distance = 0
    for (let j = 0; j < 26; j++) {
      const expected = (USUAL[j] / 1000) * total
      distance += (counts[(j + shift) % 26] - expected) ** 2 / (expected || 1)
    }
    return { shift, text: caesar(start, -shift), distance }
  })
}
