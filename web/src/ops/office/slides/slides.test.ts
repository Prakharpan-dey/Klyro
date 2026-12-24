import { describe, expect, it } from 'vitest'
import { missingNote, slideList } from '../pptxToPdf'
import { colourIn, readColour, type Palette } from './colour'
import { customShape, presetShape, type Pen } from './shapes'
import { readBody } from './text'
import { cellStyle, tableStyle } from './tableStyle'
import { find, readTree } from './xml'

const palette: Palette = {
  theme: { accent1: '4F81BD', lt1: 'FFFFFF', dk1: '000000' },
  map: { bg1: 'lt1', tx1: 'dk1' },
}
const colour = (xml: string) => {
  const c = readColour(readTree(xml), palette)!
  return [c.r, c.g, c.b].map(Math.round)
}

describe('slides', () => {
  it('reads a tree without minding prefixes', () => {
    const tree = readTree(
      '<?xml version="1.0"?><p:a x="1 &amp; 2" r:id="r1" id="7"><!-- <b/> --><a:b/><a:b c=\'>\'>t &lt; u</a:b></p:a>',
    )
    expect(tree).toMatchObject({ name: 'a', attrs: { x: '1 & 2', 'r:id': 'r1', id: '7' } })
    expect(tree.children[1]).toMatchObject({ name: 'b', attrs: { c: '>' }, text: 't < u' })
    expect(find(tree, 'b', 'nothing')).toBeUndefined()
  })
  it('works out colours as Office does', () => {
    // from Office's own list of lighter and darker accents
    expect(
      colour(
        '<a:schemeClr val="accent1"><a:lumMod val="40000"/><a:lumOff val="60000"/></a:schemeClr>',
      ),
    ).toEqual([185, 205, 229])
    expect(colour('<a:schemeClr val="accent1"><a:lumMod val="75000"/></a:schemeClr>')).toEqual([
      55, 96, 146,
    ])
    expect(colour('<a:schemeClr val="bg1"/>')).toEqual([255, 255, 255])
    expect(colour('<a:sysClr val="windowText" lastClr="102030"/>')).toEqual([16, 32, 48])
    expect(
      colourIn(
        readTree(
          '<a:solidFill><a:srgbClr val="FF0000"><a:alpha val="50000"/></a:srgbClr></a:solidFill>',
        ),
        palette,
      )?.a,
    ).toBe(0.5)
  })

  const record = () => {
    const points: [number, number][] = []
    const add = (x: number, y: number) => void points.push([x, y])
    const pen: Pen = {
      moveTo: add,
      lineTo: add,
      bezierCurveTo: (_a, _b, _c, _d, x, y) => add(x, y),
      quadraticCurveTo: (_a, _b, x, y) => add(x, y),
      ellipse: (x, y, rx, ry, _t, from, to) => {
        add(x + rx * Math.cos(from), y + ry * Math.sin(from))
        add(x + rx * Math.cos(to), y + ry * Math.sin(to))
      },
      closePath: () => {},
    }
    return { pen, points }
  }
  it('keeps shapes inside of their box', () => {
    const names =
      'rect roundRect round1Rect round2SameRect snip1Rect ellipse donut frame triangle rtTriangle diamond parallelogram trapezoid pentagon hexagon octagon homePlate chevron plus star4 star5 star6 star8 rightArrow leftArrow upArrow downArrow leftRightArrow upDownArrow pie can line bentConnector3 leftBrace rightBracket flowChartTerminator cube bevel cloud flowChartMultidocument flowChartPredefinedProcess flowChartDelay flowChartDisplay flowChartOnlineStorage foldedCorner plaque teardrop halfFrame corner diagStripe lightningBolt sun moon smileyFace blockArc mathMinus mathMultiply mathDivide star12 heptagon decagon notchedRightArrow stripedRightArrow bentArrow uturnArrow bentUpArrow leftUpArrow quadArrow rightArrowCallout downArrowCallout curvedRightArrow curvedUpArrow ribbon bracketPair bracePair bentConnector5 curvedConnector3'.split(
        ' ',
      )
    for (const name of names)
      for (const [w, h] of [
        [200, 80],
        [30, 300],
      ]) {
        const { pen, points } = record()
        presetShape(name, w, h, {})!.draw(pen)
        expect(points.length, name).toBeGreaterThan(1)
        for (const [x, y] of points) {
          expect(x, name).toBeGreaterThanOrEqual(-0.03 * Math.max(w, h))
          expect(x, name).toBeLessThanOrEqual(w + 0.03 * Math.max(w, h))
          expect(y, name).toBeGreaterThanOrEqual(-0.03 * Math.max(w, h))
          expect(y, name).toBeLessThanOrEqual(h + 0.03 * Math.max(w, h))
        }
      }
    expect(presetShape('somethingNew', 10, 10, {})).toBeUndefined()
  })
  it('draws shapes made by hand, sums and all', () => {
    const { pen, points } = record()
    const shape = readTree(
      '<a:custGeom><a:gdLst><a:gd name="half" fmla="*/ w 1 2"/><a:gd name="more" fmla="+- half 10 0"/></a:gdLst><a:pathLst><a:path><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="more" y="h"/></a:lnTo><a:close/></a:path><a:path w="10" h="10"><a:moveTo><a:pt x="5" y="10"/></a:moveTo></a:path></a:pathLst></a:custGeom>',
    )
    customShape(shape, 100, 40).draw(pen)
    expect(points).toEqual([
      [0, 0],
      [60, 40],
      [50, 40],
    ])
  })
  it('hands settings down and counts lists', () => {
    const list = readTree(
      '<x><a:lvl1pPr marL="12700"><a:buAutoNum type="alphaLcPeriod"/><a:defRPr sz="2000" b="1"/></a:lvl1pPr></x>',
    )
    const body = readTree(
      '<p:txBody><a:bodyPr><a:normAutofit fontScale="50000"/></a:bodyPr><a:p><a:r><a:rPr b="0"/><a:t>one</a:t></a:r></a:p><a:p><a:fld type="slidenum"><a:t>9</a:t></a:fld></a:p><a:p><a:pPr><a:buNone/></a:pPr></a:p></p:txBody>',
    )
    const read = readBody(body, {
      palette,
      fonts: { major: 'A', minor: 'B' },
      lists: [list],
      boxes: [find(body, 'bodyPr')],
      field: (type) => (type === 'slidenum' ? '4' : undefined),
    })
    const [one, two, three] = read.paragraphs
    expect(one.runs[0]).toMatchObject({ text: 'one', look: { size: 10, bold: false, face: 'B' } })
    expect(one.look).toMatchObject({ left: 1, bullet: { text: 'a.' } })
    expect(two.runs[0]).toMatchObject({ text: '4', look: { bold: true } })
    expect(two.look.bullet?.text).toBe('b.')
    expect(three.look.bullet).toBeUndefined()
  })
  it('leaves alone what is not struck out, and counts in many ways', () => {
    const body = readTree(
      '<b><a:p><a:pPr><a:buAutoNum type="romanLcParenR" startAt="4"/></a:pPr><a:r><a:rPr strike="noStrike"/><a:t>x</a:t></a:r><a:r><a:rPr strike="sngStrike"/><a:t>y</a:t></a:r></a:p><a:p><a:pPr><a:buAutoNum type="circleNumDbPlain" startAt="3"/></a:pPr><a:r><a:t>z</a:t></a:r></a:p></b>',
    )
    const read = readBody(body, {
      palette,
      fonts: { major: 'A', minor: 'B' },
      lists: [],
      boxes: [],
      field: () => undefined,
    })
    expect(read.paragraphs[0].runs.map(({ look }) => look.strike)).toEqual([false, true])
    expect(read.paragraphs.map(({ look }) => look.bullet?.text)).toEqual(['iv)', '③'])
  })
  it('knows colours by their short names', () => {
    expect(colour('<a:prstClr val="dkBlue"/>')).toEqual([0, 0, 139])
    expect(colour('<a:prstClr val="tomato"/>')).toEqual([255, 99, 71])
  })
  it('styles tables by where a cell stands', () => {
    const style = tableStyle('{21E4AEA4-8DFA-4A89-87EB-49C32662AFE0}', undefined)!
    const at = (row: number, column = 1) =>
      cellStyle(
        style,
        { firstRow: '1', bandRow: '1', lastRow: '1' },
        { row, column, rows: 5, columns: 3, rowSpan: 1, columnSpan: 1 },
      )
    const tint = (row: number) => at(row).fill?.children[0].children[0]?.attrs.val
    expect([0, 1, 2, 3, 4].map(tint)).toEqual([undefined, '40000', '20000', '40000', undefined])
    expect([0, 1, 4].map((row) => at(row).bold)).toEqual([true, undefined, true])
    expect(at(0).lines.lnB?.attrs.w).toBe('38100')
    expect(tableStyle('{unknown}', undefined)).toBeUndefined()
  })
  it('names what is missing', () => {
    expect(slideList(new Set([3]))).toBe('slide 3')
    expect(slideList(new Set([7, 2, 3]))).toBe('slides 2, 3 and 7')
    expect(missingNote(new Map([['charts', new Set([1, 2])]]))).toBe(
      'Not drawn as in PowerPoint: charts on slides 1 and 2.',
    )
    expect(missingNote(new Map())).toBeUndefined()
  })
})
