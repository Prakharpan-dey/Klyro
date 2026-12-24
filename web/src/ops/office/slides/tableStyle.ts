import { all, find, readTree, yes, type Node } from './xml'

/** How a table is coloured: a file names a style, and holds what that is unless it is one of Office's own. */

/** "Medium Style 2", in black and in the six colours of a theme; what Office takes by itself. */
const MEDIUM: Record<string, string> = {
  '{073A0DAA-6AF3-43AB-8588-CEC1D06C72B9}': 'dk1',
  '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}': 'accent1',
  '{21E4AEA4-8DFA-4A89-87EB-49C32662AFE0}': 'accent2',
  '{F5AB1C69-6EDB-4FF4-983F-18BD219EF322}': 'accent3',
  '{00A15C55-8517-42AA-B614-E9B94910E393}': 'accent4',
  '{7DF18680-E054-41AD-8BC1-D1AEF772440D}': 'accent5',
  '{93296810-A885-4BE3-A3E7-6D5BEEA58F35}': 'accent6',
}
const GRID = '{5940675A-B579-460E-94D1-54222C63F5DA}'
const PLAIN = '{2D5ABB26-0587-4C30-8999-92F81FD0307C}'

const line = (side: string, colour: string, width = 12_700) =>
  `<${side}><ln w="${width}"><solidFill><schemeClr val="${colour}"/></solidFill></ln></${side}>`
const SIDES = ['left', 'right', 'top', 'bottom', 'insideH', 'insideV']

function medium(colour: string): Node {
  const fill = (change = '') =>
    `<fill><solidFill><schemeClr val="${colour}">${change}</schemeClr></solidFill></fill>`
  const strong = (name: string, extra = '') =>
    `<${name}><tcTxStyle b="on"><schemeClr val="lt1"/></tcTxStyle><tcStyle><tcBdr>${extra}</tcBdr>${fill()}</tcStyle></${name}>`
  return readTree(
    `<tblStyle><wholeTbl><tcTxStyle><schemeClr val="dk1"/></tcTxStyle><tcStyle><tcBdr>${SIDES.map((side) => line(side, 'lt1')).join('')}</tcBdr>${fill('<tint val="20000"/>')}</tcStyle></wholeTbl><band1H><tcStyle><tcBdr/>${fill('<tint val="40000"/>')}</tcStyle></band1H><band1V><tcStyle><tcBdr/>${fill('<tint val="40000"/>')}</tcStyle></band1V>${strong('lastCol')}${strong('firstCol')}${strong('lastRow', line('top', 'lt1', 38_100))}${strong('firstRow', line('bottom', 'lt1', 38_100))}</tblStyle>`,
  )
}

/** Nothing for a style that the file names and does not describe. */
export function tableStyle(id: string | undefined, listed: Node | undefined): Node | undefined {
  const own = all(listed, 'tblStyle').find(({ attrs }) => attrs.styleId === id)
  if (own) return own
  if (!id || id === PLAIN) return readTree('<tblStyle/>')
  if (id === GRID)
    return readTree(
      `<tblStyle><wholeTbl><tcTxStyle><schemeClr val="tx1"/></tcTxStyle><tcStyle><tcBdr>${SIDES.map((side) => line(side, 'tx1')).join('')}</tcBdr></tcStyle></wholeTbl></tblStyle>`,
    )
  return MEDIUM[id] ? medium(MEDIUM[id]) : undefined
}

export interface CellStyle {
  /** a fill as shapes have them */
  fill?: Node
  /** a fill the theme describes */
  fillRef?: Node
  bold?: boolean
  /** holds a colour */
  text?: Node
  /** left, right, top, bottom */
  lines: Partial<Record<'lnL' | 'lnR' | 'lnT' | 'lnB', Node>>
}

export function cellStyle(
  style: Node,
  flags: Record<string, string>,
  at: {
    row: number
    column: number
    rows: number
    columns: number
    rowSpan: number
    columnSpan: number
  },
): CellStyle {
  const { row, column, rows, columns } = at
  const [head, foot, lead, tail] = [
    row === 0 && yes(flags.firstRow),
    row + at.rowSpan >= rows && row > 0 && yes(flags.lastRow),
    column === 0 && yes(flags.firstCol),
    column + at.columnSpan >= columns && yes(flags.lastCol),
  ]
  const [y, x] = [row - Number(yes(flags.firstRow)), column - Number(yes(flags.firstCol))]
  // the later ones win
  const parts: [string, boolean][] = [
    ['wholeTbl', true],
    ['band1V', yes(flags.bandCol) && !head && !foot && x >= 0 && x % 2 === 0],
    ['band2V', yes(flags.bandCol) && !head && !foot && x % 2 === 1],
    ['band1H', yes(flags.bandRow) && !head && !foot && y % 2 === 0],
    ['band2H', yes(flags.bandRow) && !head && !foot && y % 2 === 1],
    ['lastCol', tail],
    ['firstCol', lead],
    ['lastRow', foot],
    ['firstRow', head],
    ['seCell', foot && tail],
    ['swCell', foot && lead],
    ['neCell', head && tail],
    ['nwCell', head && lead],
  ]
  const out: CellStyle = { lines: {} }
  for (const [name, here] of parts) {
    const part = here ? find(style, name) : undefined
    if (!part) continue
    const words = find(part, 'tcTxStyle')
    if (words?.attrs.b) out.bold = words.attrs.b === 'on'
    const colour = words?.children.find((each) => each.name.endsWith('Clr'))
    if (colour) out.text = { name: '', attrs: {}, text: '', children: [colour] }
    const look = find(part, 'tcStyle')
    const fill = find(look, 'fill')?.children[0]
    if (fill) [out.fill, out.fillRef] = [fill, undefined]
    else if (find(look, 'fillRef')) [out.fill, out.fillRef] = [undefined, find(look, 'fillRef')]
    const lying = /Row$|H$/.test(name)
    const upright = /Col$|V$/.test(name)
    const edges: [keyof CellStyle['lines'], boolean, string, string][] = [
      ['lnL', upright || column === 0, 'left', 'insideV'],
      ['lnR', upright || column + at.columnSpan >= columns, 'right', 'insideV'],
      ['lnT', lying || row === 0, 'top', 'insideH'],
      ['lnB', lying || row + at.rowSpan >= rows, 'bottom', 'insideH'],
    ]
    for (const [side, edge, outer, inner] of edges) {
      const own = find(look, 'tcBdr', edge ? outer : inner)
      const drawn = find(own, 'ln') ?? find(own, 'lnRef')
      if (drawn) out.lines[side] = drawn
    }
  }
  return out
}
