import { describe, expect, it } from 'vitest'
import { classNames, fitText, planSheet, planSprites, spriteCss, spriteJson } from './sprite'

const sizes = Array.from({ length: 40 }, (_, i) => ({
  width: 10 + ((i * 7) % 50),
  height: 8 + ((i * 13) % 60),
}))

describe('sprites', () => {
  it.each(['packed', 'row', 'column'] as const)('never overlap: %s', (layout) => {
    const plan = planSprites(sizes, layout, 3)
    plan.places.forEach((a, i) => {
      expect([a.width, a.height]).toEqual([sizes[i].width, sizes[i].height])
      expect(a.x + a.width).toBeLessThanOrEqual(plan.width)
      expect(a.y + a.height).toBeLessThanOrEqual(plan.height)
      plan.places.slice(i + 1).forEach((b) => {
        const apart =
          a.x + a.width + 3 <= b.x ||
          b.x + b.width + 3 <= a.x ||
          a.y + a.height + 3 <= b.y ||
          b.y + b.height + 3 <= a.y
        expect(apart).toBe(true)
      })
    })
  })
  it('packs without much waste', () => {
    const plan = planSprites(sizes, 'packed', 0)
    const used = sizes.reduce((sum, { width, height }) => sum + width * height, 0)
    expect(used / (plan.width * plan.height)).toBeGreaterThan(0.75)
    expect(plan.width / plan.height).toBeGreaterThan(0.6)
    expect(plan.width / plan.height).toBeLessThan(1.7)
  })
  it('names classes so that CSS takes them', () => {
    expect(
      classNames(['Arrow Left.png', 'arrow-left.svg', 'घर.png', '***.png'], 'My Icons'),
    ).toEqual(['my-icons-arrow-left', 'my-icons-arrow-left-2', 'my-icons-घर', 'my-icons-picture'])
  })
  it('writes places that point at the picture', () => {
    const plan = planSprites(
      [
        { width: 20, height: 10 },
        { width: 8, height: 8 },
      ],
      'row',
      2,
    )
    const css = spriteCss(plan, ['icon-a', 'icon-b'], 's.png', 2)
    // only these, and no other class of the page that happens to begin alike
    expect(css).toMatch(/^\.icon-a,\n\.icon-b \{/)
    expect(css).toContain('background-size: 15px 5px')
    expect(css).toContain(
      '.icon-b {\n  width: 4px;\n  height: 4px;\n  background-position: -11px 0;',
    )
    expect(JSON.parse(spriteJson(plan, ['a', 'b'], 's.png')).frames.b.frame).toEqual({
      x: 22,
      y: 0,
      w: 8,
      h: 8,
    })
  })
})

describe('contact sheets', () => {
  it('stay on the paper, whatever is asked for', () => {
    for (const columns of [1, 2, 4, 10])
      for (const landscape of [true, false])
        for (const names of [true, false]) {
          const plan = planSheet(75, { columns, landscape, names, paper: 'a4', title: 'x' })
          expect(plan.pages.flat()).toHaveLength(75)
          for (const { box, text } of plan.pages.flat()) {
            expect(box.x + box.width).toBeLessThanOrEqual(plan.width - plan.margin + 1)
            expect(names ? text.y + plan.letter : box.y + box.height).toBeLessThanOrEqual(
              plan.height - plan.margin / 2,
            )
          }
        }
  })
  it('shorten names in the middle', () => {
    expect(fitText('IMG_20261224_holiday_0042.jpg', (t) => t.length <= 13)).toBe('IMG_20…42.jpg')
    expect(fitText('a.jpg', () => true)).toBe('a.jpg')
  })
})
