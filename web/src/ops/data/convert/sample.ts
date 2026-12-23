import type { Json } from '../json/parse'
import { seeded } from '../random'

export type SampleKind =
  | 'number'
  | 'name'
  | 'first'
  | 'last'
  | 'email'
  | 'phone'
  | 'company'
  | 'city'
  | 'country'
  | 'date'
  | 'time'
  | 'whole'
  | 'amount'
  | 'yes'
  | 'uuid'
  | 'words'

export interface SampleColumn {
  name: string
  kind: SampleKind
}

export interface SampleOptions {
  columns: SampleColumn[]
  rows: number
  /** the same seed always gives the same data */
  seed: string
}

export const SAMPLE_KINDS: { value: SampleKind; label: string; name: string }[] = [
  { value: 'number', label: 'Row number', name: 'id' },
  { value: 'name', label: 'Full name', name: 'name' },
  { value: 'first', label: 'First name', name: 'first_name' },
  { value: 'last', label: 'Last name', name: 'last_name' },
  { value: 'email', label: 'Email', name: 'email' },
  { value: 'phone', label: 'Phone', name: 'phone' },
  { value: 'company', label: 'Company', name: 'company' },
  { value: 'city', label: 'City', name: 'city' },
  { value: 'country', label: 'Country', name: 'country' },
  { value: 'date', label: 'Date', name: 'date' },
  { value: 'time', label: 'Date and time', name: 'created_at' },
  { value: 'whole', label: 'Whole number', name: 'quantity' },
  { value: 'amount', label: 'Amount', name: 'amount' },
  { value: 'yes', label: 'True or false', name: 'active' },
  { value: 'uuid', label: 'UUID', name: 'uuid' },
  { value: 'words', label: 'A few words', name: 'note' },
]

const list = (text: string) => text.split(', ')
const FIRST = list(
  'Asha, Ben, Chen, Diego, Elena, Farah, Grace, Hiro, Ines, Jonas, Kavya, Liam, Maya, Noah, Olu, Priya, Quinn, Ravi, Sara, Tomás, Uma, Victor, Wei, Ximena, Yusuf, Zoe, Aarav, Björn, Chloé, Dmitri, Emeka, Freya, Imran, Léa, Mateo, Nadia, Rohan, Sofía, Thandi, Yuki',
)
const LAST = list(
  "Rao, Smith, Li, García, Rossi, Khan, Kim, Tanaka, Silva, Müller, Iyer, Brown, Okafor, Novak, Sharma, Dubois, Hansen, Ivanov, O'Neil, Patel, Costa, Nguyen, Haddad, Larsen, Moreau, Singh, Wójcik, Yılmaz, Mensah, Das",
)
const PLACES: [string, string][] = [
  ['Pune', 'India'],
  ['Mumbai', 'India'],
  ['Jaipur', 'India'],
  ['Berlin', 'Germany'],
  ['Hamburg', 'Germany'],
  ['São Paulo', 'Brazil'],
  ['Lagos', 'Nigeria'],
  ['Osaka', 'Japan'],
  ['Kyoto', 'Japan'],
  ['Toronto', 'Canada'],
  ['Montréal', 'Canada'],
  ['Madrid', 'Spain'],
  ['Lyon', 'France'],
  ['Leeds', 'United Kingdom'],
  ['Austin', 'United States'],
  ['Denver', 'United States'],
  ['Nairobi', 'Kenya'],
  ['Oslo', 'Norway'],
  ['Seoul', 'South Korea'],
  ['Melbourne', 'Australia'],
]
const COMPANY = list(
  'Northwind, Blue Harbor, Cedar, Bright Path, Silverline, Granite, Lotus, Evergreen, Copperfield, Summit, Willow, Redstone',
)
const TRADE = list('Traders, Labs, Foods, Studio, Logistics, Textiles, Energy, Books')
const WORDS = list(
  'paper, river, quiet, green, open, seven, market, light, stone, early, garden, simple, window, copper, north, travel, small, winter, letter, bridge',
)

/** Any text becomes a number to start from; the same text, the same number. */
function hash(text: string): number {
  let made = 2166136261
  for (let i = 0; i < text.length; i++) made = Math.imul(made ^ text.charCodeAt(i), 16777619)
  return made >>> 0
}

const two = (n: number) => String(n).padStart(2, '0')
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[^\p{L}]/gu, '')
    .replaceAll('ı', 'i')
    .replaceAll('ł', 'l')
    .toLowerCase()

/**
 * Made-up records. Every column draws from its own stream of chance, so adding
 * one leaves the others as they were. Emails use a domain that is set aside for
 * examples, and phone numbers a range kept for fiction, so none is anyone's.
 */
export function sampleRows({ columns, rows, seed }: SampleOptions): Json[][] {
  const people = seeded(hash(`${seed}/people`))
  const places = seeded(hash(`${seed}/places`))
  const own = columns.map(({ name, kind }) => seeded(hash(`${seed}/${kind}/${name}`)))
  const from = Date.UTC(2021, 0, 1)
  const span = Date.UTC(2026, 0, 1) - from

  return Array.from({ length: rows }, (_, i) => {
    // one person and one place for the row, so its name and email belong together
    const first = FIRST[Math.floor(people() * FIRST.length)]
    const last = LAST[Math.floor(people() * LAST.length)]
    const [city, country] = PLACES[Math.floor(places() * PLACES.length)]

    return columns.map(({ kind }, c): Json => {
      const random = own[c]
      const upTo = (n: number) => Math.floor(random() * n)
      const number = (text: string | number): Json => ({ kind: 'number', text: String(text) })
      switch (kind) {
        case 'number':
          return number(i + 1)
        case 'name':
          return `${first} ${last}`
        case 'first':
          return first
        case 'last':
          return last
        case 'email':
          // the row number keeps every address different
          return `${plain(first)}.${plain(last)}${i + 1}@example.com`
        case 'phone':
          return `+1 ${200 + upTo(700)}-555-01${two(upTo(100))}`
        case 'company':
          return `${COMPANY[upTo(COMPANY.length)]} ${TRADE[upTo(TRADE.length)]}`
        case 'city':
          return city
        case 'country':
          return country
        case 'date':
          return new Date(from + random() * span).toISOString().slice(0, 10)
        case 'time':
          return `${new Date(from + random() * span).toISOString().slice(0, 19)}Z`
        case 'whole':
          return number(1 + upTo(100))
        case 'amount':
          return number((1 + random() * 999).toFixed(2))
        case 'yes':
          return random() < 0.5
        case 'uuid': {
          const hex = Array.from({ length: 32 }, () => upTo(16).toString(16))
          hex[12] = '4'
          hex[16] = '89ab'[upTo(4)]
          return hex.join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
        }
        case 'words': {
          const words = Array.from({ length: 3 + upTo(5) }, () => WORDS[upTo(WORDS.length)])
          return words.join(' ').replace(/^./, (letter) => letter.toUpperCase())
        }
      }
    })
  })
}
