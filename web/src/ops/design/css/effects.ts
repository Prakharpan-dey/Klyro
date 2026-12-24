import { seeded } from '../../data/random'
import { mix, readColour, hexOf, rgbToOklch } from '../colour/space'
import { contrast } from '../colour/contrast'

/** CSS for shadows, corners, glass and buttons. */

export interface Shadow {
  x: number
  y: number
  blur: number
  /** larger or smaller than the box; text has none */
  spread: number
  colour: string
  /** percent */
  strength: number
  inside: boolean
}

const n = (value: number) => String(Number(value.toFixed(2)))
const px = (value: number) => (value ? `${n(value)}px` : '0')

export function withAlpha(hex: string, percent: number): string {
  const [r, g, b] = readColour(hex)!.rgb
  return `rgb(${r} ${g} ${b} / ${n(percent)}%)`
}

export const shadowValue = (shadows: Shadow[], text = false): string =>
  shadows
    .map(({ x, y, blur, spread, colour, strength, inside }) =>
      [
        !text && inside ? 'inset' : '',
        px(x),
        px(y),
        px(blur),
        text || !spread ? '' : px(spread),
        withAlpha(colour, strength),
      ]
        .filter(Boolean)
        .join(' '),
    )
    .join(',\n    ') || 'none'

export const shadowCss = (shadows: Shadow[], text = false) =>
  `${text ? 'text-shadow' : 'box-shadow'}: ${shadowValue(shadows, text)};\n`

const layer = (y: number, blur: number, spread: number, strength: number, x = 0): Shadow => ({
  x,
  y,
  blur,
  spread,
  colour: '#000000',
  strength,
  inside: false,
})

export const SHADOW_IDEAS: { name: string; shadows: Shadow[] }[] = [
  { name: 'Soft', shadows: [layer(1, 3, 0, 10), layer(8, 24, 0, 12)] },
  { name: 'Lifted', shadows: [layer(2, 4, -2, 20), layer(20, 40, -12, 35)] },
  {
    name: 'Smooth',
    shadows: [
      layer(1, 1, 0, 6),
      layer(2, 2, 0, 6),
      layer(4, 4, 0, 6),
      layer(8, 8, 0, 6),
      layer(16, 16, 0, 6),
    ],
  },
  { name: 'Hard', shadows: [layer(6, 0, 0, 100, 6)] },
  { name: 'Outline', shadows: [layer(0, 0, 2, 100)] },
  { name: 'Pressed in', shadows: [{ ...layer(2, 6, 0, 30), inside: true }] },
]

export type Corners = [topLeft: number, topRight: number, bottomRight: number, bottomLeft: number]

export function radiusCss(corners: Corners, unit: 'px' | '%'): string {
  const [a, b, c, d] = corners.map((v) => (v ? `${n(v)}${unit}` : '0'))
  const value =
    a === c && b === d
      ? a === b
        ? a
        : `${a} ${b}`
      : b === d
        ? `${a} ${b} ${c}`
        : `${a} ${b} ${c} ${d}`
  return `border-radius: ${value};\n`
}

/** A soft, uneven shape. The same number gives the same one; `wild` goes from 0 to 100. */
export function blobRadius(seed: number, wild: number): string {
  const next = seeded(seed)
  const side = () => Math.round(50 + (next() - 0.5) * wild * 0.9)
  const [a, b, c, d] = [side(), side(), side(), side()]
  // both ends of a side add up to all of it, so that there is no straight piece
  return `${a}% ${100 - a}% ${100 - b}% ${b}% / ${c}% ${d}% ${100 - d}% ${100 - c}%`
}

export interface Glass {
  colour: string
  /** percent that is not see-through */
  cover: number
  blur: number
  /** percent; above 100 the colours behind it glow */
  saturation: number
  radius: number
  edge: boolean
}

export function glassCss({ colour, cover, blur, saturation, radius, edge }: Glass): string {
  const filter = `blur(${n(blur)}px)${saturation === 100 ? '' : ` saturate(${n(saturation)}%)`}`
  return [
    `background: ${withAlpha(colour, cover)};`,
    // Safari before version 18 only knows it with its own prefix
    `-webkit-backdrop-filter: ${filter};`,
    `backdrop-filter: ${filter};`,
    ...(edge ? [`border: 1px solid ${withAlpha(colour, Math.min(100, cover + 20))};`] : []),
    ...(radius ? [`border-radius: ${n(radius)}px;`] : []),
    '',
  ].join('\n')
}

export interface ButtonStyle {
  back: string
  text: string
  size: number
  padX: number
  padY: number
  radius: number
  look: 'filled' | 'outline' | 'soft'
  bold: boolean
}

/** The colours it takes on in its different states. */
export function buttonColours({ back, text, look }: ButtonStyle) {
  const own = readColour(back)!.rgb
  // light buttons get darker under the pointer, and very dark ones lighter
  const end = rgbToOklch(own).l < 0.35 ? readColour('#ffffff')!.rgb : readColour('#000000')!.rgb
  const step = (share: number) => hexOf(mix(own, end, share))
  const pale = (share: number) => hexOf(mix(own, [255, 255, 255], share))
  if (look === 'filled')
    return { back, ink: text, hover: step(0.12), press: step(0.22), edge: undefined }
  if (look === 'soft')
    return { back: pale(0.85), ink: back, hover: pale(0.75), press: pale(0.65), edge: undefined }
  return { back: 'transparent', ink: back, hover: pale(0.9), press: pale(0.8), edge: back }
}

export function buttonCss(style: ButtonStyle): string {
  const { size, padX, padY, radius, bold } = style
  const { back, ink, hover, press, edge } = buttonColours(style)
  return `.button {
  display: inline-block;
  padding: ${px(padY)} ${px(padX)};
  border: ${edge ? `2px solid ${edge}` : '0'};
  border-radius: ${px(radius)};
  background: ${back};
  color: ${ink};
  font: ${bold ? 600 : 400} ${Number((size / 16).toFixed(4))}rem / 1.25 system-ui, sans-serif;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.15s;
}
.button:hover:not(:disabled) {
  background: ${hover};
}
.button:active:not(:disabled) {
  background: ${press};
}
.button:focus-visible {
  outline: 3px solid ${style.back};
  outline-offset: 2px;
}
.button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
`
}

/** The lowest contrast its words have in any state, on white where it is see-through. */
export function buttonContrast(style: ButtonStyle): number {
  const { back, ink, hover, press } = buttonColours(style)
  const behind = [back === 'transparent' ? '#ffffff' : back, hover, press]
  return Math.min(...behind.map((each) => contrast(readColour(ink)!.rgb, readColour(each)!.rgb)))
}
