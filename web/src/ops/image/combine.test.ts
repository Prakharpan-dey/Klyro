import { describe, expect, it } from 'vitest'
import {
  canvasProblem,
  fitInside,
  gridTiles,
  percentChanged,
  planStitch,
  splitEdges,
  tileName,
  type StitchOptions,
} from './combine'

const base: StitchOptions = { layout: 'row', columns: 2, gap: 0, align: 'start', match: false }

describe('stitch layout', () => {
  const sizes = [
    { width: 100, height: 50 },
    { width: 40, height: 80 },
    { width: 60, height: 60 },
  ]

  it('lays a row side by side with gaps, aligned on the cross axis', () => {
    const plan = planStitch(sizes, { ...base, gap: 10, align: 'center' })
    expect(plan.width).toBe(100 + 40 + 60 + 20)
    expect(plan.height).toBe(80)
    expect(plan.placements.map((p) => [p.x, p.y])).toEqual([
      [0, 15],
      [110, 0],
      [160, 10],
    ])
    const end = planStitch(sizes, { ...base, align: 'end' })
    expect(end.placements.map((p) => p.y)).toEqual([30, 0, 20])
  })

  it('matches every picture to the first one’s height in a row', () => {
    const plan = planStitch(sizes, { ...base, match: true })
    expect(plan.placements.map((p) => [p.width, p.height])).toEqual([
      [100, 50],
      [25, 50],
      [50, 50],
    ])
    expect(plan).toMatchObject({ width: 175, height: 50 })
  })

  it('stacks a column and matches widths', () => {
    const plan = planStitch(sizes, { ...base, layout: 'column', gap: 4, align: 'end' })
    expect(plan).toMatchObject({ width: 100, height: 50 + 80 + 60 + 8 })
    expect(plan.placements.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [60, 54],
      [40, 138],
    ])
    const matched = planStitch(sizes, { ...base, layout: 'column', match: true })
    expect(matched.placements.map((p) => [p.width, p.height])).toEqual([
      [100, 50],
      [100, 200],
      [100, 100],
    ])
    expect(matched).toMatchObject({ width: 100, height: 350 })
  })

  it('builds a grid from the widest in each column and tallest in each row', () => {
    const four = [...sizes, { width: 20, height: 20 }]
    const plan = planStitch(four, { ...base, layout: 'grid', columns: 2, gap: 2 })
    // columns 100 and 40 wide, rows 80 and 60 tall
    expect(plan).toMatchObject({ width: 142, height: 142 })
    expect(plan.placements.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [102, 0],
      [0, 82],
      [102, 82],
    ])
  })

  it('fits every grid picture into the first one’s cell when matching', () => {
    const plan = planStitch(sizes, {
      ...base,
      layout: 'grid',
      columns: 3,
      match: true,
      align: 'center',
    })
    expect(plan).toMatchObject({ width: 300, height: 50 })
    expect(plan.placements[1]).toEqual({ x: 100 + 37, y: 0, width: 25, height: 50 })
    expect(plan.placements[2]).toEqual({ x: 200 + 25, y: 0, width: 50, height: 50 })
  })

  it('handles no pictures and more columns than pictures', () => {
    expect(planStitch([], base)).toEqual({ width: 0, height: 0, placements: [] })
    expect(planStitch(sizes, { ...base, layout: 'grid', columns: 9 }).width).toBe(200)
  })

  it('fits inside a box keeping the shape', () => {
    expect(fitInside({ width: 200, height: 100 }, { width: 100, height: 100 })).toEqual({
      x: 0,
      y: 25,
      width: 100,
      height: 50,
    })
    expect(fitInside({ width: 200, height: 100 }, { width: 100, height: 100 }, 'end').y).toBe(50)
  })

  it('names the canvas limit when the result is too big', () => {
    expect(canvasProblem({ width: 16384, height: 16384 })).toBeNull()
    expect(canvasProblem({ width: 16385, height: 10 })).toMatch(/16384 px a side/)
    expect(canvasProblem({ width: 4000, height: 3000 })).toBeNull()
  })
})

describe('grid split', () => {
  it('covers the picture exactly, spreading the leftover pixels', () => {
    for (const [total, parts] of [
      [100, 3],
      [7, 3],
      [1001, 10],
      [5, 5],
      [3, 1],
    ]) {
      const edges = splitEdges(total, parts)
      expect(edges[0]).toBe(0)
      expect(edges.at(-1)).toBe(total)
      const widths = edges.slice(1).map((e, i) => e - edges[i])
      expect(widths).toHaveLength(parts)
      expect(widths.reduce((a, b) => a + b, 0)).toBe(total)
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
    }
  })

  it('tiles every pixel once, in reading order', () => {
    const size = { width: 101, height: 52 }
    const tiles = gridTiles(size, 3, 4)
    expect(tiles).toHaveLength(12)
    expect(tiles[0]).toMatchObject({ row: 1, col: 1, x: 0, y: 0 })
    expect(tiles[11]).toMatchObject({ row: 3, col: 4 })
    const seen = new Uint8Array(size.width * size.height)
    for (const t of tiles)
      for (let y = t.y; y < t.y + t.height; y++)
        for (let x = t.x; x < t.x + t.width; x++) seen[y * size.width + x]++
    expect(seen.every((n) => n === 1)).toBe(true)
  })

  it('names tiles by row and column', () => {
    expect(tileName('holiday', 2, 3, 'jpg')).toBe('holiday-r2c3.jpg')
  })
})

describe('compare readout', () => {
  it('says 0% only when nothing changed', () => {
    expect(percentChanged(0, 1000)).toBe('0%')
    expect(percentChanged(0, 0)).toBe('0%')
    expect(percentChanged(1, 1_000_000)).toBe('<0.01%')
    expect(percentChanged(5, 100)).toBe('5.00%')
    expect(percentChanged(255, 1000)).toBe('25.5%')
    expect(percentChanged(1000, 1000)).toBe('100%')
  })
})
