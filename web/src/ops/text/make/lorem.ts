import { seeded } from '../../data/random'

export type LoremLanguage = 'latin' | 'english' | 'hindi'
export interface LoremOptions {
  language: LoremLanguage
  unit: 'words' | 'sentences' | 'paragraphs'
  amount: number
  /** begin with "Lorem ipsum dolor sit amet" */
  classic: boolean
  /** each paragraph in <p> */
  html: boolean
  /** which text; the same number gives the same one */
  seed: number
}

const OPENING = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit'
const LATIN =
  'ad adipiscing aliqua aliquip amet anim aute cillum commodo consectetur consequat culpa cupidatat deserunt do dolor dolore duis ea eiusmod elit enim esse est et eu ex excepteur exercitation fugiat id in incididunt ipsum irure labore laboris laborum lorem magna minim mollit nisi non nostrud nulla occaecat officia pariatur proident qui quis reprehenderit sed sint sit sunt tempor ullamco ut velit veniam voluptate'.split(
    ' ',
  )

/** English put together from parts that fit each other, so that every sentence is one. */
const WHO = [
  'The baker',
  'An old sailor',
  'My neighbour',
  'The night train',
  'A quiet teacher',
  'The gardener',
  'Her brother',
  'The small shop',
  'A young painter',
  'The village band',
  'The last bus',
  'A grey cat',
  'The postman',
  'His aunt',
  'The morning market',
  'A tall stranger',
  'The head cook',
  'The river boat',
]
const DOES = [
  'waited',
  'stopped',
  'turned up',
  'stood still',
  'made a stop',
  'slowed down',
  'was seen',
  'came to rest',
  'made some noise',
  'drew a crowd',
  'left a note',
  'was missed',
  'took a break',
]
const WHERE = [
  'by the bridge',
  'near the harbour',
  'outside the library',
  'at the corner',
  'under the old tree',
  'behind the station',
  'beside the lake',
  'in front of the school',
  'at the edge of the field',
  'close to the town hall',
  'along the main road',
  'at the top of the hill',
]
const WHEN = [
  'before sunrise',
  'in the late afternoon',
  'after the rain',
  'on a cold evening',
  'just after lunch',
  'during the festival',
  'at the end of summer',
  'while the lamps were lit',
  'on the first day of spring',
  'as the shops were closing',
  'without a word',
  'for a short while',
]
const THEN = [
  'and nobody seemed to mind',
  'and the street went quiet',
  'so the children came out to look',
  'but the day went on as usual',
  'and someone opened a window',
  'so we all stayed a little longer',
  'and the smell of fresh bread was everywhere',
  'but it was soon forgotten',
]

/** Hindi words change with who does what, so these are whole sentences. */
const HINDI = [
  'सुबह की हल्की धूप आँगन में फैल रही थी।',
  'बच्चे मैदान में पतंग उड़ा रहे थे।',
  'दादी ने सबको एक पुरानी कहानी सुनाई।',
  'नदी के किनारे ठंडी हवा चल रही थी।',
  'बाज़ार में आज बहुत चहल-पहल थी।',
  'गाड़ी थोड़ी देर से स्टेशन पहुँची।',
  'खिड़की के बाहर हल्की बारिश हो रही थी।',
  'माली ने बगीचे में नए पौधे लगाए।',
  'शाम होते ही दीये जला दिए गए।',
  'पुस्तकालय में गहरी शांति थी।',
  'रसोई से ताज़ी रोटी की खुशबू आ रही थी।',
  'पहाड़ों पर बादल उतर आए थे।',
  'दुकानदार ने मुस्कुराकर नमस्ते कहा।',
  'रास्ते के दोनों ओर ऊँचे पेड़ थे।',
  'मेले में हर तरफ़ रंग ही रंग थे।',
  'डाकिया एक चिट्ठी देकर चला गया।',
  'तालाब में कमल के फूल खिले थे।',
  'सब लोग छत पर बैठकर चाय पी रहे थे।',
  'दूर से मंदिर की घंटी सुनाई दी।',
  'लड़की ने अपनी किताब बंद कर दी।',
  'खेतों में सरसों के पीले फूल लहरा रहे थे।',
  'रात को आसमान तारों से भर गया।',
  'कुम्हार चाक पर मिट्टी का घड़ा बना रहा था।',
  'गाँव का रास्ता नदी से होकर जाता था।',
  'सर्दियों की छुट्टियाँ शुरू हो गई थीं।',
  'पुराने घर की दीवारें नीले रंग की थीं।',
  'बिल्ली दीवार पर चुपचाप बैठी थी।',
  'चाचा जी शहर से मिठाई लेकर आए।',
  'हवा से दरवाज़ा अपने आप खुल गया।',
  'नाव धीरे-धीरे दूसरे किनारे की ओर बढ़ी।',
]

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/** Words and sentences at random, never the same one twice in a row. */
class Source {
  private readonly next: () => number
  private readonly last = new Map<readonly string[], string>()
  private readonly language: LoremLanguage
  constructor(language: LoremLanguage, seed: number) {
    this.language = language
    this.next = seeded(seed)
  }
  between(low: number, high: number) {
    return low + Math.floor(this.next() * (high - low + 1))
  }
  private from(items: readonly string[]): string {
    let item = items[this.between(0, items.length - 1)]
    if (item === this.last.get(items)) item = items[(items.indexOf(item) + 1) % items.length]
    this.last.set(items, item)
    return item
  }
  sentence(): string {
    if (this.language === 'hindi') return this.from(HINDI)
    if (this.language === 'english') {
      const parts = [this.from(WHO), this.from(DOES), this.from(WHERE)]
      const kind = this.next()
      if (kind < 0.7) parts.push(this.from(WHEN))
      const said = parts.join(' ')
      return kind > 0.4 ? `${said}, ${this.from(THEN)}.` : `${said}.`
    }
    const size = this.between(6, 16)
    const words = Array.from({ length: size }, () => this.from(LATIN))
    if (size > 9) words[this.between(3, size - 5)] += ','
    return `${capital(words.join(' '))}.`
  }
}

export function loremText(options: LoremOptions): string {
  const { language, unit, amount, seed } = options
  const source = new Source(language, seed)
  const classic = options.classic && language === 'latin'
  let first = classic
  const sentence = () => {
    if (!first) return source.sentence()
    first = false
    return `${OPENING}.`
  }
  if (unit === 'words') {
    const words: string[] = []
    while (words.length < amount) words.push(...sentence().split(' '))
    const cut = words
      .slice(0, amount)
      .join(' ')
      .replace(/[,.।]$/, '')
    const made = `${cut}${language === 'hindi' ? '।' : '.'}`
    return options.html ? `<p>${made}</p>` : made
  }
  const paragraphs: string[][] = []
  if (unit === 'sentences') {
    // a long run is easier to look at in paragraphs of five
    for (let i = 0; i < amount; i++) {
      if (i % 5 === 0) paragraphs.push([])
      paragraphs.at(-1)!.push(sentence())
    }
  } else {
    for (let i = 0; i < amount; i++) {
      paragraphs.push(Array.from({ length: source.between(4, 7) }, sentence))
    }
  }
  const made = paragraphs.map((some) => some.join(' '))
  return options.html ? made.map((each) => `<p>${each}</p>`).join('\n') : made.join('\n\n')
}
