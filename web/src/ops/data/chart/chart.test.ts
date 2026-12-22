import { describe, expect, it } from 'vitest'
import { nameColumns } from '../table/header'
import { readTable } from '../table/read'
import { chartData, describeColumns, type ChartOptions } from './data'
import { drawChart, ticks } from './draw'

const chart = (text: string, options: Partial<ChartOptions> = {}) => {
  const table = nameColumns(readTable(text, ','), true)
  return chartData(table, describeColumns(table), { kind: 'bar', combine: 'sum', ...options })
}
const many = (n: number, row: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => row(i)).join('\n')

describe('chartData', () => {
  const sales = 'id,city,amount\n1,Pune,$10\n2,Goa,5\n3,Pune,2.5\n4,Goa,\n'

  it('chooses names and a real measure, not the ID', () => {
    expect(chart(sales)).toMatchObject({
      x: 'city',
      y: ['amount'],
      labels: ['Pune', 'Goa'],
      series: [{ name: 'amount', values: [12.5, 5] }],
      notes: [],
    })
  })

  it('averages only what is there, and counts rows', () => {
    expect(chart(sales, { combine: 'average' }).series[0].values).toEqual([6.25, 5])
    expect(chart(sales, { combine: 'count' }).series).toEqual([{ name: 'Rows', values: [2, 2] }])
    // counting needs no numbers at all
    expect(chart('a\nx\ny\nx\n', { combine: 'count' }).series[0].values).toEqual([2, 1])
    expect(() => chart('a\nx\ny\n')).toThrow('Pick a column of numbers')
  })

  it('puts dates in order and by distance', () => {
    const made = chart('day,n\n2026-01-10,3\n2026-01-01,1\n2026-01-02,2\n', { kind: 'line' })
    expect(made.labels).toEqual(['2026-01-01', '2026-01-02', '2026-01-10'])
    expect(made.positions!.map((p) => (p - made.positions![0]) / 86_400_000)).toEqual([0, 1, 9])
  })

  it('puts the small ones together, losing nothing from the sum', () => {
    const made = chart(`c,n\n${many(100, (i) => `c${i},${i + 1}`)}\n`)
    expect(made.labels).toHaveLength(40)
    expect(made.labels.at(-1)).toBe('Other')
    expect(made.series[0].values.reduce((a, b) => a! + b!, 0)).toBe(5050)
    expect(made.notes[0]).toContain('other 61')
    expect(chart(`c,n\n${many(9, (i) => `c${i},1`)}\n`, { kind: 'pie' }).labels).toHaveLength(6)
    // averages cannot be added up
    const average = chart(`c,n\n${many(100, (i) => `c${i},${i}`)}\n`, { combine: 'average' })
    expect(average.labels).not.toContain('Other')
    expect(average.notes[0]).toContain('61 more are not')
  })

  it('draws dots from numbers, and says what it left out', () => {
    const made = chart('a,b\n1,2\nx,3\n4,\n', { kind: 'scatter', x: 'a', y: ['b'] })
    expect(made.positions).toEqual([1, 4])
    expect(made.series[0].values).toEqual([2, null])
    expect(made.notes[0]).toContain('1 cell is not a number')
    expect(() => chart('a,b\nx,2\n', { kind: 'scatter', x: 'a', y: ['b'] })).toThrow(
      'holds no numbers',
    )
  })

  it('refuses a pie of amounts below zero, and more series than colours', () => {
    expect(() => chart('a,b\nx,-2\n', { kind: 'pie' })).toThrow('below zero')
    const wide = chart('x,a,b,c,d\n1,1,1,1,1\n', {
      kind: 'scatter',
      x: 'x',
      y: ['a', 'b', 'c', 'd'],
    })
    expect(wide.series).toHaveLength(3)
    expect(wide.notes[0]).toContain('Only a, b, c are drawn')
  })
})

describe('ticks', () => {
  it('covers the range in clean steps', () => {
    expect(ticks(0, 97, 5)).toEqual([0, 20, 40, 60, 80, 100])
    expect(ticks(-0.3, 0.4, 5)).toEqual([-0.4, -0.2, 0, 0.2, 0.4])
    expect(ticks(5, 5, 5)).toEqual([0, 5])
    expect(ticks(0, 0, 5)).toEqual([0, 1])
  })
})

describe('drawChart', () => {
  const draw = (text: string, options: Partial<ChartOptions> = {}, width = 960, title = '') =>
    drawChart(chart(text, options), { title, theme: 'light', width })

  it('never writes what is in the data as markup', () => {
    const { svg } = draw('c,n\n"<script>alert(1)</script>&""",1\nb,2\n', {}, 960, '<b>"x"</b>')
    expect(svg).not.toMatch(/<script|<b>/)
    expect(svg).toContain('&lt;b&gt;')
  })

  it('makes sound numbers for every kind, width and awkward table', () => {
    const tables = [
      'c,n\na,1\n',
      'c,n\na,0\nb,0\n',
      'c,n\na,-5\nb,3\nc,\n',
      'c,n,m,o\na,1e0,2,3\na,1,2,3\nb,5,,7\n',
      `day,n\n${many(300, (i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')},${i * 1e6}`)}\n`,
      `c,n\n${many(30, (i) => `a rather long name number ${i},${i / 7}`)}\n`,
    ]
    for (const text of tables) {
      for (const kind of ['bar', 'line', 'area', 'scatter', 'pie'] as const) {
        for (const width of [300, 700, 960]) {
          let drawing
          try {
            const y = text.startsWith('c,n,m') ? ['n', 'm', 'o'] : undefined
            drawing = draw(
              text,
              kind === 'scatter' ? { kind, x: 'n', y: ['n'] } : { kind, y },
              width,
            )
          } catch (err) {
            // some have nothing to show, and say why in words
            expect((err as Error).message).toMatch(/^[A-Z].{10,}/)
            continue
          }
          expect(drawing.svg, `${kind} at ${width}`).not.toMatch(/NaN|Infinity|undefined/)
          for (const { x, y } of drawing.hits) {
            expect(x).toBeGreaterThanOrEqual(0)
            expect(x).toBeLessThanOrEqual(width)
            expect(y).toBeLessThanOrEqual(drawing.height)
          }
        }
      }
    }
  })

  it('writes names in full when there is exactly room for them', () => {
    const rows = many(6, (i) => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'][i]},1,2,3`)
    const { svg } = draw(`m,a,b,c\n${rows}\n`, { y: ['a', 'b', 'c'] }, 340)
    expect(svg).toContain('>Jan<')
    expect(svg).not.toContain('…')
  })

  it('breaks a line where a value is missing', () => {
    const { svg } = draw(
      'd,n\n2026-01-01,1\n2026-01-02,2\n2026-01-03,\n2026-01-04,4\n2026-01-05,5\n',
      { kind: 'line' },
    )
    expect(svg.match(/stroke-width="2" stroke-linejoin/g)).toHaveLength(2)
  })
})
