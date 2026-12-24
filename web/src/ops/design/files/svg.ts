import { unescapeHtml } from '../../dev/encode/entities'
import { hexOf, readColour } from '../colour/space'
import { COLOUR_NAMES } from '../colour/names'
import { joinNumbers, readPath, shortNumber, writePath } from './svgPath'
import { isText, readSvg, walk, writeSvg, type SvgNode } from './svgTree'

/**
 * Smaller SVG files that look the same. Whatever is not fully understood stays as
 * it was: a few bytes are never worth a changed drawing.
 */

export interface SvgOptions {
  /** digits after the point; 2 or 3 cannot be told apart on a screen */
  digits: number
  /** scripts, links that run one, and anything that is no part of a drawing */
  scripts: boolean
  /** <title> and <desc>, which screen readers say aloud */
  titles: boolean
  /** leave out width and height, so that the page decides how large it is */
  scale: boolean
}

export interface SvgResult {
  text: string
  /** what was taken out, in words */
  removed: string[]
  notes: string[]
}

/** Everything SVG 1.1 and 2 have, spelled as they do. Anything else draws nothing. */
const ELEMENTS = new Set(
  'font font-face font-face-format font-face-name font-face-src font-face-uri glyph missing-glyph hkern vkern a animate animateMotion animateTransform circle clipPath defs desc discard ellipse feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence filter g image line linearGradient marker mask metadata mpath path pattern polygon polyline radialGradient rect set stop style svg switch symbol text textPath title tspan use view'.split(
    ' ',
  ),
)
const ANIMATIONS = new Set(['animate', 'animateMotion', 'animateTransform', 'set', 'discard'])

/** What a drawing starts with, so saying it again is only noise. */
const DEFAULTS: Record<string, string> = {
  fill: '#000',
  'fill-opacity': '1',
  'fill-rule': 'nonzero',
  stroke: 'none',
  'stroke-width': '1',
  'stroke-opacity': '1',
  'stroke-linecap': 'butt',
  'stroke-linejoin': 'miter',
  'stroke-miterlimit': '4',
  'stroke-dasharray': 'none',
  'stroke-dashoffset': '0',
  'clip-rule': 'nonzero',
  opacity: '1',
  'stop-opacity': '1',
}
/** Not handed down, so they only matter where they stand. */
const NOT_INHERITED = new Set(['opacity', 'stop-opacity'])

const COLOURS = new Set(['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color'])
const NUMBERS = new Set(
  'x y x1 y1 x2 y2 cx cy r rx ry fx fy dx dy width height stroke-width stroke-dashoffset font-size opacity fill-opacity stroke-opacity stop-opacity stroke-miterlimit offset refX refY markerWidth markerHeight'.split(
    ' ',
  ),
)
/** Where something is, for which nearly nothing may become nothing. */
const PLACES = /^(?:[cfd]?[xy]\d?|ref[XY])$/
const LISTS = new Set(['points', 'stroke-dasharray', 'viewBox'])
const TRANSFORMS = new Set(['transform', 'gradientTransform', 'patternTransform'])
/** Their numbers can be shares of what they are used on, where a thousandth is a lot. */
const SHARES = new Set([
  'linearGradient',
  'radialGradient',
  'pattern',
  'mask',
  'clipPath',
  'filter',
  'marker',
])

const shortHex = (hex: string) => hex.replace(/^#(.)\1(.)\2(.)\3$/, '#$1$2$3')
const SHORT_NAMES = new Map(
  [...COLOUR_NAMES].filter(([name]) => name.length <= 4).map(([name, hex]) => [hex, name]),
)

function shortColour(value: string): string {
  const text = value.trim()
  // only what browsers read as a colour in a drawing too; ff0000 without its # is none
  if (
    !/^(?:#[\da-f]+|[a-z]+|rgb\(\s*\d+(?:\s*,\s*\d+){2}\s*\)|rgb\(\s*[\d.]+%(?:\s*,\s*[\d.]+%){2}\s*\)|hsl\(\s*[\d.]+(?:\s*,\s*[\d.]+%){2}\s*\))$/i.test(
      text,
    )
  )
    return text
  const colour = readColour(text)
  if (!colour || colour.alpha < 1) return text
  const hex = hexOf(colour.rgb)
  const short = shortHex(hex)
  const name = SHORT_NAMES.get(hex)
  const made = name && name.length < short.length ? name : short
  return made.length < text.length ? made : text
}

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi
/** Numbers with spaces or single commas between them, and nothing else. */
const PURE =
  /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:(?:\s*,\s*|\s+|(?=[+-]))[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)*\s*$/i

const shortList = (value: string, digits: number) =>
  PURE.test(value)
    ? joinNumbers(value.match(NUMBER)!.map((each) => shortNumber(Number(each), digits)))
    : value

/** At least five digits that count, wherever the point is: 0.000244141 must not become 0.0002. */
function precise(value: number, digits: number): string {
  const size = value ? Math.floor(Math.log10(Math.abs(value))) : 0
  return shortNumber(value, Math.min(12, Math.max(digits + 2, 5 - size)))
}

/** Turning and stretching multiply what they are given, so they keep more digits than moving. */
function shortTransform(value: string, digits: number): string {
  let good = true
  const made = value.replace(
    /(\w+)\s*\(([^()]*)\)[\s,]*/g,
    (whole, name: string, inside: string) => {
      if (!/^(?:matrix|translate|scale|rotate|skewX|skewY)$/.test(name) || !PURE.test(inside)) {
        good = false
        return whole
      }
      const numbers = inside.match(NUMBER)!.map((each, i) => {
        const moves =
          name === 'translate' || (name === 'matrix' && i > 3) || (name === 'rotate' && i > 0)
        return moves ? shortNumber(Number(each), digits) : precise(Number(each), digits)
      })
      return `${name}(${joinNumbers(numbers)})`
    },
  )
  return good && /^(?:\w+\([^()]*\))+$/.test(made.trim()) ? made.trim() : value
}

function shortPath(value: string, digits: number, whole: boolean): string {
  const path = readPath(value)
  if (!path) return value
  let [x, y, startX, startY] = [0, 0, 0, 0]
  let fine = digits
  for (const { command, values } of path) {
    const before = [x, y]
    if (command === 'Z') [x, y] = [startX, startY]
    else if (command === 'H') x = values[0]
    else if (command === 'V') y = values[0]
    else [x, y] = values.slice(-2)
    if (command === 'M') [startX, startY] = [x, y]
    if (command === 'A') {
      // a circle drawn as one arc ends a hair from where it starts, and which way that hair points matters
      const far = Math.hypot(x - before[0], y - before[1])
      while (far > 0 && fine < 8 && far < 60 * 10 ** -fine) fine++
    }
  }
  const made = writePath(path, fine, whole)
  return made.length < value.length ? made : value
}

/** One value, by what it means. Anything not fully understood stays as it is. */
function shortValue(key: string, value: string, digits: number, arrows: boolean): string {
  if (COLOURS.has(key)) return shortColour(value)
  if (key === 'd') return shortPath(value, digits, arrows)
  if (TRANSFORMS.has(key)) return shortTransform(value, digits)
  // some readers want a space even before a minus here
  if (key === 'viewBox')
    return PURE.test(value)
      ? value
          .match(NUMBER)!
          .map((each) => shortNumber(Number(each), digits))
          .join(' ')
      : value
  if (LISTS.has(key)) return shortList(value, digits)
  if (NUMBERS.has(key)) {
    const found = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|%)?\s*$/i.exec(value)
    // half of what is thin or faint can be seen, and none of it even more
    const size = PLACES.test(key) ? 0 : Math.ceil(-Math.log10(Math.abs(Number(found?.[1])) || 1))
    const enough = Math.min(
      8,
      Math.max(digits, size > 0 ? size + 1 : 0, /opacity|offset/.test(key) ? 3 : 0),
    )
    if (found) return shortNumber(Number(found[1]), enough) + (found[2] === '%' ? '%' : '')
  }
  return value
}

/** Rules of a style, parted at the ; that stand in no quotes and no brackets. */
const rulesOf = (style: string): [string, string][] =>
  (
    style.match(/(?:[^;"'(]|"[^"]*"|'[^']*'|\((?:[^)"']|"[^"]*"|'[^']*')*\)|["'(])+/g) ?? []
  ).flatMap((rule) => {
    const at = rule.indexOf(':')
    const name = rule.slice(0, at).trim()
    const key = name.startsWith('--') ? name : name.toLowerCase()
    return at > 0 && key ? [[key, rule.slice(at + 1).trim()] as [string, string]] : []
  })

/**
 * Whether an address runs something. Pages read &Tab; and &colon; where a file does
 * not, and both skip spaces and control signs in the middle, so all of that is undone.
 */
function runs(value: string, picture = false): boolean {
  const meant = unescapeHtml(unescapeHtml(value).text).text
  // oxlint-disable-next-line no-control-regex -- exactly those signs
  const bare = meant.replace(/[\u0000-\u0020\u007f-\u00a0\u200b-\u200f\u2028\u2029\ufeff]/g, '')
  if (/^(?:javascript|vbscript|livescript):/i.test(bare)) return true
  // shown as a picture nothing in it can run, and draw.io keeps its symbols that way
  return !picture && /^data:(?!image\/(?!svg)|font\/|audio\/|video\/)/i.test(bare)
}
const isHref = (key: string) => /(?:^|:)href$/i.test(unescapeHtml(key).text.trim())

export function optimizeSvg(source: string, options: SvgOptions): SvgResult {
  const root = readSvg(source)
  const removed = new Map<string, number>()
  const note = (what: string, times = 1) => removed.set(what, (removed.get(what) ?? 0) + times)
  const notes: string[] = []
  if (/<!--/.test(source)) note('comments', source.match(/<!--/g)!.length)

  // ---- things that are no part of the drawing
  /** rules such as :nth-child(3) count what is there, so something has to stay in its place */
  const counted = /<(?:\w+:)?style/i.test(source) && /:(?:nth|first|last|only)-|[+~]/.test(source)
  let words = false
  const drop = (node: SvgNode, test: (child: SvgNode, parent: SvgNode) => string | undefined) => {
    node.children = node.children.flatMap((child) => {
      const why = isText(child) ? undefined : test(child, node)
      if (!why) return [child]
      note(why)
      return counted ? [{ name: 'metadata', attrs: new Map(), children: [], text: '' }] : []
    })
    for (const child of node.children) if (!isText(child)) drop(child, test)
  }
  const inPage = new Set<SvgNode>()
  for (const node of walk(root)) {
    if (node.name === 'foreignObject' && !node.foreign)
      for (const each of walk(node)) inPage.add(each)
  }
  drop(root, (child, parent) => {
    const { name, attrs } = child
    if (!options.scripts && inPage.has(child)) return undefined
    if (name === 'foreignObject' && !child.foreign) {
      words ||= [...walk(child)].some(({ text }) => text.trim())
      return 'pages inside the drawing'
    }
    if (child.foreign) return 'notes of the drawing program'
    if (name === 'metadata' && (child.children.length || !counted)) return 'details about the file'
    if (!options.titles && (name === 'title' || name === 'desc')) return 'titles'
    if (name === 'script') return options.scripts ? 'scripts' : undefined
    if (!options.scripts) return undefined
    if (/^script$/i.test(name)) return 'scripts'
    // pasted into a page, tags inside a title would be read as part of that page
    if (!ELEMENTS.has(name) || /^(?:title|desc|style)$/.test(parent.name))
      return 'parts that are no SVG'
    if (ANIMATIONS.has(name) && /^\s*on/i.test(attrs.get('attributeName') ?? '')) return 'scripts'
    if (ANIMATIONS.has(name) && isHref(attrs.get('attributeName') ?? '')) {
      const to = ['to', 'from', 'by', 'values'].flatMap((key) => (attrs.get(key) ?? '').split(';'))
      if (to.some((each) => runs(each))) return 'links that run a script'
    }
    return undefined
  })

  let outside = false
  const away = (value: string) => /^\s*(?:https?:)?\/\//i.test(value)
  for (const node of walk(root)) {
    for (const key of [...node.attrs.keys()]) {
      if (!key.startsWith('?:')) continue
      node.attrs.delete(key)
      note('notes of the drawing program')
    }
    if (!options.scripts && inPage.has(node)) continue
    for (const [key, value] of [...node.attrs]) {
      if (options.scripts && /^on/i.test(key)) {
        node.attrs.delete(key)
        note('scripts')
      } else if (/^(?:xlink:)?href$/i.test(key)) {
        if (options.scripts && runs(value, node.name === 'image' || node.name === 'feImage')) {
          node.attrs.delete(key)
          note('links that run a script')
        } else if (node.name !== 'a' && away(value)) outside = true
      } else if (options.scripts && /^(?:src|srcdoc|action|formaction|data)$/i.test(key)) {
        // no part of SVG has these; only a page would do something with them
        node.attrs.delete(key)
        note('parts that are no SVG')
      }
    }
    if (/url\(\s*['"]?\s*(?:https?:)?\/\//i.test(node.attrs.get('style') ?? '')) outside = true
  }

  // ---- what there is, which says how careful to be
  const all = [...walk(root)]
  const styles = all.filter(({ name }) => name === 'style')
  const css = styles.flatMap((node) => node.children.map(({ text }) => text)).join('\n')
  if (/@import|url\(\s*['"]?\s*(?:https?:)?\/\//i.test(css)) outside = true
  const scripted = all.some(
    ({ name, attrs }) => name === 'script' || [...attrs.keys()].some((key) => /^on/i.test(key)),
  )
  /** rules can ask for a value as it is written, as in [fill="#ff0000"] */
  const exact = scripted || css.includes('[')
  // other files may use a symbol with colours of their own
  const reused = all.some(({ name }) => name === 'use' || name === 'symbol')
  const moves = new Set(
    all
      .filter(({ name }) => ANIMATIONS.has(name))
      .map(({ attrs }) => attrs.get('attributeName')?.trim()),
  )

  // ---- settings
  const box = root.attrs
    .get('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  const side =
    box?.length === 4 && box[2] > 0
      ? Math.max(box[2], box[3])
      : Number.parseFloat(root.attrs.get('width') ?? '') || 100
  // in a drawing one unit wide a thousandth can be seen, and so it can in one that is blown up
  const zoom = largestScale(root)
  /** blown up this much, browsers run out of digits themselves, so points stay as they are */
  const far = zoom > 1000
  const arrows = /marker/.test(source)
  /** dashes are then counted in shares of the whole line */
  const measured = all.some(({ attrs }) => attrs.has('pathLength'))
  const digits = Math.min(
    8,
    options.digits +
      (side <= 2 ? 3 : side <= 10 ? 1 : 0) +
      Math.max(0, Math.ceil(Math.log10(zoom) - 0.3)),
  )

  const tidy = (node: SvgNode, set: Set<string>, share: boolean) => {
    if (isText(node) || inPage.has(node)) return
    const own = new Set(set)
    const shares = share || SHARES.has(node.name)
    const fine = Math.min(8, digits + (shares ? 2 : 0))
    const rules = rulesOf(node.attrs.get('style') ?? '')
    if (node.attrs.has('style')) {
      const made = rules
        .filter(([key]) => !/^-(?:inkscape|qt)-/.test(key))
        .map(([key, value]) => `${key}:${COLOURS.has(key) && !exact ? shortColour(value) : value}`)
        .join(';')
      if (made) node.attrs.set('style', made)
      else node.attrs.delete('style')
      for (const [key] of rules) own.add(key)
    }
    const animation = ANIMATIONS.has(node.name)
    for (const [key, value] of [...node.attrs]) {
      if (/^(?:style|id|class)$/.test(key) || /href$/.test(key) || animation) continue
      // a drawing that changes its shape needs both shapes made of the same pieces
      const made =
        exact ||
        moves.has(key) ||
        (measured && key.startsWith('stroke-dash')) ||
        (far && key === 'd')
          ? value
          : shortValue(key, value, fine, arrows)
      const usual =
        Object.hasOwn(DEFAULTS, key) &&
        (made === DEFAULTS[key] || (key === 'fill' && made === 'black'))
      const inherits = !NOT_INHERITED.has(key)
      // CSS, something further out, or whoever uses this piece may set another value
      const free =
        !css &&
        !scripted &&
        !moves.has(key) &&
        (inherits ? !own.has(key) && !reused && !shares : !rules.some(([rule]) => rule === key))
      if (key === 'enable-background' || (usual && free)) {
        node.attrs.delete(key)
        note('settings that change nothing')
      } else {
        node.attrs.set(key, made)
        own.add(key)
      }
    }
    if (node.attrs.get('class') === '') node.attrs.delete('class')
    for (const child of node.children) tidy(child, own, shares)
  }
  tidy(root, new Set(), false)

  // ---- names nothing asks for
  const used = new Set<string>()
  const ask = (id: string) => used.add(id).add(decode(id)).add(id.replace(/\\/g, ''))
  for (const node of all) {
    for (const [key, value] of node.attrs) {
      for (const [, , id] of value.matchAll(/url\(\s*(["']?)\s*#(.*?)\1\s*\)/gi)) ask(id)
      if (/^(?:xlink:)?href$/.test(key) && value.trim().startsWith('#')) ask(value.trim().slice(1))
      if (/^aria-/.test(key)) for (const id of value.split(/\s+/)) ask(id)
      if (/^(?:begin|end)$/.test(key))
        for (const [, id] of value.matchAll(/([^\s;+]+?)\.[a-z]/gi)) ask(id.replace(/\\/g, ''))
      if (/^(?:to|from|by|values)$/.test(key))
        for (const [, id] of value.matchAll(/#([^;)\s"']+)/g)) ask(id)
    }
  }
  // rules can also ask for a part of a name, or write its signs as codes
  if (!scripted && !/\[\s*id|\\/i.test(css)) {
    for (const node of all) {
      const id = node.attrs.get('id')
      // symbols and views are there for pages to ask for by name
      const offered = node === root || node.name === 'symbol' || node.name === 'view'
      if (id !== undefined && !offered && !used.has(id) && !css.includes(id) && !inPage.has(node)) {
        node.attrs.delete('id')
        note('names that nothing uses')
      }
    }
  }

  // ---- empty things and groups that group nothing
  const TEXTS = new Set(['text', 'title', 'desc', 'style', 'script', 'a', 'foreignObject'])
  const fold = (node: SvgNode, inText: boolean) => {
    const inside = inText || TEXTS.has(node.name)
    if (!inside)
      node.children = node.children.filter((child) => !isText(child) || child.text.trim())
    node.children = node.children.flatMap((child) => {
      if (isText(child) || inPage.has(child)) return [child]
      fold(child, inside)
      // CSS may count children, and a script look for them
      if (css || scripted) return [child]
      const { name, attrs, children } = child
      const filtered = attrs.has('filter') || /filter/.test(attrs.get('style') ?? '')
      if (
        (name === 'g' || name === 'defs') &&
        !children.length &&
        !filtered &&
        node.name !== 'switch' &&
        !used.has(attrs.get('id') ?? '\0')
      ) {
        note('empty groups')
        return []
      }
      // an animation or a title belongs to the group it stands in
      const bound = children.some(
        (each) => ANIMATIONS.has(each.name) || each.name === 'title' || each.name === 'desc',
      )
      if (name === 'g' && !attrs.size && !bound && !/^(?:clipPath|switch)$/.test(node.name)) {
        note('groups that group nothing')
        return children
      }
      return [child]
    })
  }
  fold(root, false)
  for (const node of styles) for (const child of node.children) child.text = shortCss(child.text)

  // ---- the outermost tag
  const spaced = all.some(({ name }) => name === 'text')
  for (const key of ['version', 'baseProfile', 'xml:space']) {
    if (key !== 'xml:space' || !spaced) root.attrs.delete(key)
  }
  if (!/<(?:\w+:)?svg\b[^>]*\sxmlns/i.test(source)) {
    notes.push('It did not say that it is an SVG, which a file has to. Now it does.')
  }
  if (options.scale) {
    if (root.attrs.has('viewBox')) {
      root.attrs.delete('width')
      root.attrs.delete('height')
    } else {
      notes.push(
        'Width and height stay, because without a viewBox nothing else says how large it is.',
      )
    }
  }
  if (words) {
    notes.push(
      'Some of its words are written as a piece of a web page, and went with the scripts. Keep scripts if you need them, and only if you trust the file.',
    )
  }
  if (outside) {
    notes.push(
      'It asks for something from another site. As a picture on a page that part does not show, and opened by itself it tells that site.',
    )
  }
  if (!options.scripts && (scripted || inPage.size))
    notes.push('There may be a script in it, and it stays.')
  return {
    text: writeSvg(root),
    removed: [...removed].map(([what, times]) =>
      times > 1 ? `${what} (${times.toLocaleString('en')})` : what,
    ),
    notes,
  }
}

/** How much larger than written the most enlarged piece is drawn. */
function largestScale(root: SvgNode): number {
  let most = 1
  const look = (node: SvgNode, outer: number) => {
    let own = outer
    const inner =
      node === root
        ? undefined
        : node.attrs
            .get('viewBox')
            ?.trim()
            .split(/[\s,]+/)
            .map(Number)
    if (inner?.length === 4 && inner[2] > 0 && inner[2] < 10) own *= 10 / inner[2]
    for (const key of [...TRANSFORMS, 'style']) {
      for (const [, name, inside] of (node.attrs.get(key) ?? '').matchAll(
        /(\w+)\s*\(([^()]*)\)/g,
      )) {
        const numbers = (inside.match(NUMBER) ?? []).map(Number)
        if (name === 'scale') own *= Math.max(...numbers.map(Math.abs), 0)
        if (name === 'matrix')
          own *=
            Math.max(Math.hypot(numbers[0], numbers[1]), Math.hypot(numbers[2], numbers[3])) || 0
      }
    }
    if (own > most) most = own
    for (const child of node.children) look(child, own)
  }
  look(root, 1)
  return Math.min(1e6, most)
}

const decode = (id: string) => {
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}

/** Strings are left alone, as a space or a /* in one is part of it. */
const shortCss = (text: string) =>
  text
    .replace(
      /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(?:\/\*[\s\S]*?\*\/|\s)+/g,
      (whole, string: string) =>
        string ?? (/\s/.test(whole.replace(/\/\*[\s\S]*?\*\//g, '')) ? ' ' : ''),
    )
    .replace(
      /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')| ?([{};]) ?/g,
      (_, string: string, sign: string) => string ?? sign,
    )
    .replace(/;}/g, '}')
    .trim()

export interface SvgFacts {
  shapes: number
  points: number
  colours: string[]
  /** pictures made of pixels, which make up most of a file that has any */
  pictures: number
  texts: number
  fonts: string[]
  /** it has parts that move, which a comparison of two still pictures does not see */
  moves: boolean
}

export function svgFacts(source: string): SvgFacts {
  const root = readSvg(source)
  const facts: SvgFacts = {
    shapes: 0,
    points: 0,
    colours: [],
    pictures: 0,
    texts: 0,
    fonts: [],
    moves: false,
  }
  const colours = new Set<string>()
  const fonts = new Set<string>()
  const rule = (key: string, value: string) => {
    if (COLOURS.has(key)) {
      const colour = readColour(value)
      if (colour && colour.alpha) colours.add(hexOf(colour.rgb))
    }
    if (key === 'font-family') fonts.add(value.replace(/['"]/g, '').split(',')[0].trim())
  }
  for (const node of walk(root)) {
    if (node.foreign) continue
    const { name, attrs } = node
    if (/^(?:path|rect|circle|ellipse|line|polyline|polygon)$/.test(name)) facts.shapes++
    if (name === 'path') facts.points += readPath(attrs.get('d') ?? '')?.length ?? 0
    if (name === 'image') facts.pictures++
    if (name === 'text') facts.texts++
    if (ANIMATIONS.has(name)) facts.moves = true
    if (name === 'style') {
      for (const { text } of node.children) {
        if (/@keyframes|transition/.test(text)) facts.moves = true
        for (const [, key, value] of text.matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g))
          rule(key, value.trim())
      }
    }
    for (const [key, value] of attrs) {
      if (key === 'style') for (const [own, set] of rulesOf(value)) rule(own, set)
      else rule(key, value)
    }
  }
  facts.colours = [...colours]
  facts.fonts = [...fonts]
  return facts
}
