/**
 * Letters that look like bold or handwriting but are signs of their own, made
 * for mathematics and other uses. They work anywhere text does, which is also
 * what is wrong with them: a screen reader spells them out or skips them.
 */

export interface FancyStyle {
  id: string
  name: string
  make: (text: string) => string
}

const code = (char: string) => char.codePointAt(0)!
const row = (first: string, count = 26) =>
  Array.from({ length: count }, (_, i) => String.fromCodePoint(code(first) + i))

const CAPITALS = row('A')
const SMALL = row('a')
const DIGITS = row('0', 10)

type Letters = Map<string, string>

/** `holes` are the letters that had a sign of their own before the rest were added. */
function alphabet(
  capitals: string | string[],
  small?: string | string[],
  digits?: string | string[],
  holes: Record<string, string> = {},
): Letters {
  const letters: Letters = new Map()
  const add = (plain: string[], made: string | string[] | undefined) => {
    if (!made) return
    const all = typeof made === 'string' ? row(made, plain.length) : made
    plain.forEach((letter, i) => letters.set(letter, holes[letter] ?? all[i]))
  }
  add(CAPITALS, capitals)
  add(SMALL, small)
  add(DIGITS, digits)
  return letters
}

const SCRIPT_HOLES = {
  B: 'ℬ',
  E: 'ℰ',
  F: 'ℱ',
  H: 'ℋ',
  I: 'ℐ',
  L: 'ℒ',
  M: 'ℳ',
  R: 'ℛ',
  e: 'ℯ',
  g: 'ℊ',
  o: 'ℴ',
}
const GOTHIC_HOLES = { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' }
const DOUBLE_HOLES = { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' }

const SMALL_CAPS = [...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ']
// the signs for q and a few capitals are so new that most devices show a box, so those stand in
const RAISED = [...'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖqʳˢᵗᵘᵛʷˣʸᶻ']
const RAISED_CAPITALS = [...'ᴬᴮᶜᴰᴱᶠᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾQᴿˢᵀᵁⱽᵂˣʸᶻ']
const TURNED: Letters = new Map(
  [...'abcdefghijklmnopqrstuvwxyz'].map((letter, i) => [
    letter,
    [...'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz'][i],
  ]),
)
;[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].forEach((letter, i) =>
  TURNED.set(letter, [...'∀ᗺƆᗡƎℲ⅁HIſꓘ⅂WNOԀꝹᴚS⊥∩ΛMX⅄Z'][i]),
)
;[...'0123456789'].forEach((digit, i) => TURNED.set(digit, [...'0ƖᄅƐㄣϛ9ㄥ86'][i]))
;[...'.,?!\'"()[]{}<>&_;'].forEach((sign, i) => TURNED.set(sign, [..."˙'¿¡,„)(][}{><⅋‾؛"][i]))

const signs = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** Changes the letters it has a sign for. An accent stays on the letter it stood on. */
const by = (letters: Letters) => (text: string) =>
  text
    .normalize('NFD')
    .replace(/[A-Za-z0-9]/g, (char) => letters.get(char) ?? char)
    .normalize('NFC')

const over = (mark: string) => (text: string) =>
  Array.from(signs.segment(text), ({ segment }) =>
    /^\s+$/.test(segment) && /[\r\n]/.test(segment) ? segment : segment + mark,
  ).join('')

const turnLines = (text: string, letters: Letters) =>
  text
    .split(/(\r\n|\n|\r)/)
    .map((line, i) =>
      i % 2
        ? line
        : Array.from(signs.segment(line), ({ segment }) => letters.get(segment) ?? segment)
            .reverse()
            .join(''),
    )
    .join('')

const ALPHABETS: [id: string, name: string, letters: Letters][] = [
  ['bold', 'Bold', alphabet('𝐀', '𝐚', '𝟎')],
  ['italic', 'Italic', alphabet('𝐴', '𝑎', undefined, { h: 'ℎ' })],
  ['bold-italic', 'Bold italic', alphabet('𝑨', '𝒂', '𝟎')],
  ['sans', 'Plain sans', alphabet('𝖠', '𝖺', '𝟢')],
  ['sans-bold', 'Bold sans', alphabet('𝗔', '𝗮', '𝟬')],
  ['sans-italic', 'Italic sans', alphabet('𝘈', '𝘢', '𝟢')],
  ['script', 'Script', alphabet('𝒜', '𝒶', undefined, SCRIPT_HOLES)],
  ['script-bold', 'Bold script', alphabet('𝓐', '𝓪')],
  ['gothic', 'Gothic', alphabet('𝔄', '𝔞', undefined, GOTHIC_HOLES)],
  ['gothic-bold', 'Bold gothic', alphabet('𝕬', '𝖆')],
  ['double', 'Double struck', alphabet('𝔸', '𝕒', '𝟘', DOUBLE_HOLES)],
  ['mono', 'Typewriter', alphabet('𝙰', '𝚊', '𝟶')],
  ['wide', 'Wide', alphabet('Ａ', 'ａ', '０')],
  ['circles', 'In circles', alphabet('Ⓐ', 'ⓐ', ['⓪', ...row('①', 9)])],
  ['black-circles', 'In black circles', alphabet('🅐', row('🅐'), ['⓿', ...row('❶', 9)])],
  ['squares', 'In squares', alphabet('🄰', row('🄰'))],
  ['black-squares', 'In black squares', alphabet('🅰', row('🅰'))],
  ['small-caps', 'Small capitals', alphabet(CAPITALS, SMALL_CAPS)],
  ['raised', 'Raised', alphabet(RAISED_CAPITALS, RAISED, [...'⁰¹²³⁴⁵⁶⁷⁸⁹'])],
]

export const FANCY_STYLES: FancyStyle[] = [
  ...ALPHABETS.map(([id, name, letters]) => ({ id, name, make: by(letters) })),
  { id: 'upside-down', name: 'Upside down', make: (text) => turnLines(text, TURNED) },
  { id: 'struck', name: 'Struck through', make: over('\u0336') },
  { id: 'underlined', name: 'Underlined', make: over('\u0332') },
]

/** Every sign back to its letter. Where one stands for both, the small letter comes last and wins. */
const BACK: Letters = new Map(
  ALPHABETS.flatMap(([, , letters]) => [...letters].filter(([plain, made]) => made !== plain)).map(
    ([plain, made]) => [made, plain],
  ),
)
const TURNED_BACK: Letters = new Map(
  [...TURNED].filter(([a, b]) => a !== b).map(([a, b]) => [b, a]),
)
/** Signs that are only ever used for turned letters, as against q, p, b, d and u. */
const ONLY_TURNED = /[ɐɔǝɟƃɥᴉɾʞɯɹʇʌʍʎ∀ᗺƆᗡƎℲ⅁ꓘ⅂ԀꝹᴚ⊥∩⅄ㄣㄥ⅋]/gu

/** Plain letters out of fancy ones; anything that is neither stays as it is. */
export function plainLetters(text: string): string {
  const bare = text.replace(/[\u0336\u0332]/g, '')
  const turned = bare.match(ONLY_TURNED)?.length ?? 0
  const letters = bare.match(/\p{L}/gu)?.length ?? 0
  // one odd letter among many is phonetics and not text on its head
  if (turned > 0 && turned * 5 > letters) return turnLines(bare, TURNED_BACK)
  return Array.from(bare.normalize('NFD'), (char) => BACK.get(char) ?? char)
    .join('')
    .normalize('NFC')
}
