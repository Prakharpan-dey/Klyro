import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lacking, readFont, scriptsOf, weightName } from './font'
import { planMockup } from './mockup'
import { optimizeSvg, svgFacts, type SvgOptions } from './svg'
import { jobs } from '../jobs'
import { joinNumbers, readPath, shortNumber, writePath } from './svgPath'

const shorten = (d: string, digits = 3) => writePath(readPath(d)!, digits)

describe('path data', () => {
  it.each([
    ['M 10 10 L 20 10 L 20 20 Z', 'm10 10h10v10z'],
    ['M0,0 L0.5,0.5 L-0.5,0.5', 'm0 0 .5.5h-1'],
    ['m1 1 2 2 3 3', 'm1 1 2 2 3 3'],
    ['M10 10m5 5', 'm10 10m5 5'],
    ['M0 0a1 1 0 01.5.5', 'm0 0a1 1 0 0 1 .5.5'],
    ['M0 0h0v0h5', 'm0 0h0 5'],
    ['M5 5z', 'm5 5z'],
    ['M1e2 1E1L.5.5', 'm100 10L.5.5'],
  ])('%s', (d, wanted) => expect(shorten(d)).toBe(wanted))
  it('leaves what it cannot read', () => {
    for (const bad of ['', 'L1 1', 'M1', 'M1 1 X', 'M0 0 z 5 5', 'M0 0 a1 1 0 2 0 5 5'])
      expect(readPath(bad)).toBeUndefined()
  })
  it('ends where it did, however many small steps there are', () => {
    const d = `M0 0${'l0.3333 0.6667'.repeat(3000)}`
    const [x, y] = readPath(shorten(d, 1))!.at(-1)!.values.slice(-2)
    expect(Math.abs(x - 999.9)).toBeLessThan(0.11)
    expect(Math.abs(y - 2000.1)).toBeLessThan(0.11)
  })
  it('draws the same with every command there is', () => {
    let seed = 3
    const r = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const count = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 } as Record<
      string,
      number
    >
    for (let k = 0; k < 400; k++) {
      let d = `M${r(100)} ${r(100)}`
      for (let i = 0; i < 12; i++) {
        const letter = Object.keys(count)[r(10)]
        const numbers = Array.from({ length: count[letter] }, (_, n) =>
          letter === 'a' && (n === 3 || n === 4)
            ? r(2)
            : ((r(4000) - (letter === 'a' && n < 2 ? 0 : 2000)) / 17).toFixed(4),
        )
        d += (r(2) ? letter : letter.toUpperCase()) + numbers.join(' ')
      }
      const made = readPath(shorten(d))!
      // the pen has to be at the same places in the same order
      const pens = (path: ReturnType<typeof readPath>) => {
        let [x, y, sx, sy] = [0, 0, 0, 0]
        const out: string[] = []
        for (const { command, values } of path!) {
          if (command === 'Z') [x, y] = [sx, sy]
          else if (command === 'H') x = values[0]
          else if (command === 'V') y = values[0]
          else [x, y] = values.slice(-2)
          if (command === 'M') [sx, sy] = [x, y]
          const place = `${Math.round(x * 50)} ${Math.round(y * 50)}`
          if (place !== out.at(-1)) out.push(place)
        }
        return out
      }
      const [a, b] = [pens(readPath(d)), pens(made)]
      expect(b.length).toBe(a.length)
      a.forEach((place, i) => {
        const [p, q] = [place, b[i]].map((s) => s.split(' ').map(Number))
        expect(Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]), `${d}\n${shorten(d)}`).toBeLessThan(3)
      })
    }
  })
  it('writes numbers without what they do not need', () => {
    expect([0.5, -0.5, -0.0001, 10, 1.23456].map((v) => shortNumber(v, 3))).toEqual([
      '.5',
      '-.5',
      '0',
      '10',
      '1.235',
    ])
    expect(joinNumbers(['1', '.5', '.5', '-2', '3'])).toBe('1 .5.5-2 3')
  })
})

const usual: SvgOptions = { digits: 3, scripts: true, titles: true, scale: false }
const optimize = (inside: string, given: Partial<SvgOptions> = {}) =>
  optimizeSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">${inside}</svg>`,
    { ...usual, ...given },
  )
const body = (inside: string, given = {}) =>
  /^<svg[^>]*>([\s\S]*)<\/svg>$/.exec(optimize(inside, given).text)?.[1] ?? ''

describe('optimizeSvg', () => {
  it.each([
    [
      '<!-- x --><g><g><path d="M 0 0 L 10 0" fill="#ff0000"/></g></g>',
      '<path d="m0 0h10" fill="red"/>',
    ],
    [
      '<rect x="0.12345" y="1.00000" width="10px" fill="rgb(255, 255, 255)" stroke="none"/>',
      '<rect x=".123" y="1" width="10" fill="#fff"/>',
    ],
    [
      '<g stroke="red"><path d="M0 0h1" stroke="none"/></g>',
      '<g stroke="red"><path d="M0 0h1" stroke="none"/></g>',
    ],
    [
      '<g fill="none"><rect fill="#000000" width="1"/></g>',
      '<g fill="none"><rect fill="#000" width="1"/></g>',
    ],
    ['<g opacity="0.5"><rect opacity="1" width="1"/></g>', '<g opacity=".5"><rect width="1"/></g>'],
    [
      '<defs><linearGradient id="a"/><linearGradient id="b"/></defs><rect fill="url(#a)"/>',
      '<defs><linearGradient id="a"/><linearGradient/></defs><rect fill="url(#a)"/>',
    ],
    ['<text x="1"> a <tspan>b</tspan> </text>', '<text x="1"> a <tspan>b</tspan> </text>'],
    [
      '<rect style="fill: #ff0000; -inkscape-font: x ; stroke:none"/>',
      '<rect style="fill:red;stroke:none"/>',
    ],
    [
      '<g transform="translate(10.00001, 20) rotate(45.123456)"><rect/></g>',
      '<g transform="translate(10 20)rotate(45.12346)"><rect/></g>',
    ],
    ['<polygon points="0,0 10,0.5 10,10"/>', '<polygon points="0 0 10 .5 10 10"/>'],
    ['<g></g><defs/><g id="x"/>', ''],
    [
      '<clipPath id="c"><g><rect/></g></clipPath><rect clip-path="url(#c)"/>',
      '<clipPath id="c"><g><rect/></g></clipPath><rect clip-path="url(#c)"/>',
    ],
  ])('%s', (given, wanted) => expect(body(given)).toBe(wanted))

  it('is careful when there is CSS', () => {
    const inside =
      '<style> .a { fill : red ; } /* x */ #b{x:y}</style><g><rect class="a" id="b" fill="#000"/></g><rect id="c"/>'
    expect(body(inside)).toBe(
      '<style>.a{fill : red}#b{x:y}</style><g><rect class="a" id="b" fill="#000"/></g><rect/>',
    )
  })
  it('takes scripts out however they are written, or says that they stay', () => {
    const bad =
      '<script>alert(1)</script><rect onclick="x()"/><a xlink:href="java&#10;script:x"><rect/></a><a href="https://a.org"><set attributeName="href" to="javascript:x"/><rect/></a><foreignObject><p/></foreignObject>'
    expect(body(bad)).toBe('<rect/><a><rect/></a><a href="https://a.org"><rect/></a>')
    expect(optimize(bad, { scripts: false }).text).toContain('alert(1)')
    expect(optimize(bad, { scripts: false }).notes.join()).toContain('script')
  })
  it('clears out what drawing programs leave', () => {
    const source = `<?xml version="1.0"?><!DOCTYPE svg PUBLIC "x" "y" [<!ENTITY ns_ai "http://ns.adobe.com/AI/">]>
      <svg xmlns="http://www.w3.org/2000/svg" xmlns:i="&ns_ai;" xmlns:sodipodi="http://s" version="1.1" id="Layer_1" xml:space="preserve" width="10" height="10" viewBox="0 0 10 10">
      <metadata><i:x/></metadata><sodipodi:namedview i:a="1"/><rect i:a="b" width="5"/></svg>`
    expect(optimizeSvg(source, { ...usual, scale: true }).text).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" id="Layer_1" viewBox="0 0 10 10"><rect width="5"/></svg>',
    )
  })
  it('keeps titles unless told otherwise, and what names them', () => {
    expect(body('<title id="t">A</title><g aria-labelledby="t"><rect/></g>')).toContain(
      '<title id="t">A</title>',
    )
    expect(body('<title>A</title><rect/>', { titles: false })).toBe('<rect/>')
  })
  it('keeps more digits where the drawing is tiny', () => {
    const made = optimizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M.123456 0h1"/></svg>',
      usual,
    ).text
    expect(made).toContain('M.123456 0')
  })
  it('says what is wrong with a file', () => {
    expect(() => optimizeSvg('<html></html>', usual)).toThrow(/not an SVG/)
    expect(() => optimizeSvg('<svg><g></svg>', usual)).toThrow(/still open/)
    const bomb = '<!DOCTYPE svg [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><svg>&b;</svg>'
    expect(() => optimizeSvg(bomb, usual)).toThrow(/names inside names/)
    expect(() =>
      optimizeSvg(`<svg>${'<g>'.repeat(2000)}${'</g>'.repeat(2000)}</svg>`, usual),
    ).toThrow(/too deep/)
  })
  it('warns of what comes from elsewhere', () => {
    expect(optimize('<image href="https://a.org/x.png"/>').notes.join()).toContain('another site')
    expect(optimize('<a href="https://a.org"><rect/></a>').notes).toEqual([])
  })
  it('does the same twice', () => {
    const once = optimize(
      '<g fill="red"><path d="M1.23456 2 L5 5 5 9z"/><g><circle r="3.99999"/></g></g>',
    ).text
    expect(optimizeSvg(once, usual).text).toBe(once)
  })
  it('takes out what only a page would run', () => {
    const page = 'xmlns="http://www.w3.org/1999/xhtml"'
    for (const bad of [
      `<iframe ${page} src="javascript:x"/>`,
      `<form ${page} action="javascript:x"/>`,
      '<SCRIPT>x</SCRIPT>',
      '<ANIMATE attributeName="href" to="javascript:x"/>',
      '<a href="#q"><animate attributeName=" href " values="#q;javascript:x"/></a>',
      '<a href="java&amp;Tab;script&amp;colon;x"/>',
      '<a HREF="javascript:x"/>',
      '<title><style><![CDATA[</style><img src="x" onerror="x"/>]]></style></title>',
      '<rect ONCLICK="x()"/>',
    ]) {
      expect(body(bad), bad).not.toMatch(/script|onerror|onclick|iframe|form|:x/i)
    }
  })
  it('never gives back a script because the file did not get smaller', async () => {
    const quotes = `<g font-family='"Arial"'><text>x</text></g>`.repeat(12)
    const file = new File(
      [`<svg xmlns="http://www.w3.org/2000/svg" onload="x()">${quotes}</svg>`],
      'a.svg',
    )
    const made = await jobs.svg({
      file,
      options: { digits: 3, scripts: true, titles: true, scale: false },
    })
    expect(made.after).not.toContain('onload')
  })
  it('leaves what it is not sure of', () => {
    for (const same of [
      '<symbol id="icon"><path fill="#000" d="M0 0h9"/></symbol>',
      '<g><animateTransform attributeName="transform" type="rotate" to="360"/><rect/></g>',
      '<marker id="m" overflow="visible"/><path marker-end="url(#m)"/>',
      '<rect transform="translate(30px, 40px)"/>',
      '<rect fill="ff0000"/>',
      '<path d="M0 0L10,,H90"/>',
      '<path stroke-dasharray="15px 5px"/>',
    ]) {
      expect(body(same)).toBe(same)
    }
    expect(body('<text style="font-family:&quot;Open Sans&quot;;fill:red">x</text>')).toBe(
      `<text style='font-family:"Open Sans";fill:red'>x</text>`,
    )
    expect(body('<image transform="scale(0.000244141)"/>')).toContain('.000244141')
  })
  it('keeps a circle that is drawn as one arc', () => {
    const made = body('<path d="M50 10A40 40 0 1 1 49.9999 10z"/>')
    expect(made).toMatch(/49\.9999|-\.0001/)
  })
  it('reads files that call SVG something else', () => {
    expect(
      optimizeSvg(
        '<n:svg xmlns:n="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/1999/xlink"><n:use x:href="#a"/><n:rect id="a"/></n:svg>',
        usual,
      ).text,
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#a"/><rect id="a"/></svg>',
    )
  })
  it('keeps points that carry arrowheads, and places that CSS counts', () => {
    expect(body('<path marker-mid="url(#m)" d="M0 0L5 5L5.00001 5L9 0"/>')).toContain('h0')
    expect(
      body('<style>rect:nth-child(3){fill:red}</style><desc>x</desc><rect/>', { titles: false }),
    ).toBe('<style>rect:nth-child(3){fill:red}</style><metadata/><rect/>')
  })
  it('keeps what draw.io, icon fonts and CSS need', () => {
    for (const same of [
      '<image xlink:href="data:image/svg+xml;base64,PHN2Zy8+"/>',
      '<switch><g requiredFeatures="x"/><a><text>x</text></a></switch>',
      '<font><glyph unicode="a" d="M0 0h9"/></font>',
      '<style>[id^="icon-"]{fill:red}</style><rect id="icon-1"/>',
      '<rect fill="URL(#q)"/><linearGradient id="q"/>',
      '<rect fill="hsl(120, 100, 25)"/>',
      '<path pathLength="1" stroke-dasharray=".06251 .06251"/>',
    ]) {
      expect(body(same)).toBe(same)
    }
    expect(body('<rect fill-opacity=".14" stroke-width=".04"/>', { digits: 0 })).toBe(
      '<rect fill-opacity=".14" stroke-width=".04"/>',
    )
    expect(body('<use xlink:href="data:image/svg+xml,x#a"/>')).toBe('<use/>')
    const box = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 24"/>'
    expect(optimizeSvg(box, usual).text).toBe(box)
  })
  it('says what a page inside is when it stays', () => {
    const page = (p: string) =>
      `<foreignObject><${p}div xmlns${p && ':h'}="http://www.w3.org/1999/xhtml"><${p}b>x</${p}b></${p}div></foreignObject>`
    for (const p of ['', 'h:']) expect(body(page(p), { scripts: false })).toBe(page(''))
  })
  it('counts what is in a file', () => {
    const facts = svgFacts(
      '<svg><style>.a{fill:#f00}</style><path d="M0 0h1v1z" fill="red"/><rect style="stroke:blue"/><image/><text font-family="Arial, sans">x</text></svg>',
    )
    expect(facts).toEqual({
      shapes: 2,
      points: 4,
      colours: ['#ff0000', '#0000ff'],
      pictures: 1,
      texts: 1,
      fonts: ['Arial'],
      moves: false,
    })
  })
})

describe('lacking', () => {
  it('knows letters, and fonts that keep their signs aside', () => {
    expect(lacking({ characters: [65, 66] }, 'AB cc')).toEqual(['c'])
    expect(lacking({ characters: [0xf041, 0xf042] }, 'ABc')).toEqual(['c'])
    expect(lacking({ characters: [65] }, 'A❤\ufe0f\u200d')).toEqual(['❤'])
    expect(lacking({ characters: [65, 0xf042] }, 'AB')).toEqual(['B'])
  })
})

describe('mockups', () => {
  it('keep the bar of a narrow picture inside it', () => {
    const own = { dark: false, address: '', room: 5, shadow: 0, round: 0 }
    for (const [w, h] of [
      [300, 2400],
      [200, 6000],
      [1200, 800],
    ]) {
      const { unit, body } = planMockup(w, h, { ...own, frame: 'browser' })
      expect(body.width).toBeGreaterThan(280 * unit)
    }
  })
})

describe('readFont', () => {
  const files = new URL(
    '../../../../node_modules/@fontsource/ibm-plex-mono/files/',
    import.meta.url,
  )
  const bytes = (name: string) => {
    const file = readFileSync(new URL(name, files))
    return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  }
  it('reads a WOFF', async () => {
    const font = await readFont(bytes('ibm-plex-mono-latin-700-italic.woff'))
    expect(font).toMatchObject({
      kind: 'WOFF',
      weight: 700,
      italic: true,
      fixedWidth: true,
      fonts: 1,
    })
    expect(font.family).toContain('IBM Plex Mono')
    expect(font.characters).toContain(65)
    expect(scriptsOf(font.characters)).toContain('Latin')
    expect(weightName(font.weight)).toBe('Bold')
  })
  it('says so when it cannot', async () => {
    await expect(readFont(bytes('ibm-plex-mono-latin-400-normal.woff2'))).rejects.toThrow(/WOFF2/)
    await expect(readFont(new Uint8Array(100).buffer)).rejects.toThrow(/damaged/)
    await expect(
      readFont(bytes('ibm-plex-mono-latin-400-normal.woff').slice(0, 900)),
    ).rejects.toThrow()
    await expect(readFont(new ArrayBuffer(3))).rejects.toThrow(/damaged/)
  })
})
