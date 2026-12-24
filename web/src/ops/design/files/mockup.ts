import { createCanvas, type Context } from '../../image/engine/pipeline'

export type Frame = 'browser' | 'window' | 'phone' | 'tablet' | 'laptop' | 'none'

export const FRAMES: { value: Frame; label: string }[] = [
  { value: 'browser', label: 'Browser' },
  { value: 'window', label: 'Window' },
  { value: 'phone', label: 'Phone' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'laptop', label: 'Laptop' },
  { value: 'none', label: 'No frame' },
]

export interface MockupOptions {
  frame: Frame
  dark: boolean
  /** shown in the address bar */
  address: string
  /** room around it, in percent of its longer side */
  room: number
  /** percent */
  shadow: number
  /** two colours, slanted; the same twice is a plain one; none is see-through */
  back?: [string, string]
  /** how round the corners are where there is no device, 0 to 100 */
  round: number
}

export interface MockupPlan {
  width: number
  height: number
  /** where the picture goes */
  screen: { x: number; y: number; width: number; height: number; radius: number }
  /** the device or window */
  body: { x: number; y: number; width: number; height: number; radius: number }
  /** about a thousandth of the picture's longer side, so that frames grow with it */
  unit: number
}

/** Browsers refuse canvases much beyond this. */
export const MOST_SIDE = 8192

export function planMockup(width: number, height: number, options: MockupOptions): MockupPlan {
  const { frame, room, round } = options
  const long = Math.max(width, height)
  // a bar needs room for its dots, and one with an address for that too
  const least = frame === 'browser' ? 300 : frame === 'window' ? 120 : 0
  const unit = Math.min(long / 1000, least ? width / least : Infinity)
  // what the frame adds on each side
  const edge = {
    browser: [0, 58, 0, 0],
    window: [0, 40, 0, 0],
    phone: [22, 22, 22, 22],
    tablet: [38, 38, 38, 38],
    laptop: [24, 28, 24, 30],
    none: [0, 0, 0, 0],
  }[frame].map((v) => Math.round(v * unit))
  const body = { width: width + edge[0] + edge[2], height: height + edge[1] + edge[3] }
  const base = frame === 'laptop' ? Math.round(34 * unit) : 0
  const wide = frame === 'laptop' ? Math.round(body.width * 0.09) : 0
  const space = Math.round((Math.max(body.width + wide * 2, body.height + base) * room) / 100)
  const x = space + wide
  const y = space
  const radius =
    frame === 'phone'
      ? Math.min(78 * unit, Math.min(body.width, body.height) * 0.16)
      : frame === 'tablet'
        ? 48 * unit
        : frame === 'laptop'
          ? 24 * unit
          : (round / 100) * 40 * unit
  return {
    width: body.width + wide * 2 + space * 2,
    height: body.height + base + space * 2,
    unit,
    body: { x, y, ...body, radius },
    screen: {
      x: x + edge[0],
      y: y + edge[1],
      width,
      height,
      radius:
        frame === 'phone'
          ? Math.max(0, radius - 20 * unit)
          : frame === 'tablet'
            ? 14 * unit
            : frame === 'none'
              ? radius
              : 0,
    },
  }
}

/** Draws at `scale` of the plan's size, so that a preview costs little. */
export function drawMockup(
  ctx: Context,
  picture: CanvasImageSource,
  plan: MockupPlan,
  options: MockupOptions,
  scale = 1,
) {
  const { width, height, unit, body, screen } = plan
  const { frame, dark, shadow, back } = options
  ctx.save()
  ctx.scale(scale, scale)
  ctx.imageSmoothingQuality = 'high'
  if (back) {
    const slant = ctx.createLinearGradient(0, 0, width, height)
    slant.addColorStop(0, back[0])
    slant.addColorStop(1, back[1])
    ctx.fillStyle = slant
    ctx.fillRect(0, 0, width, height)
  }
  const box = (x: number, y: number, w: number, h: number, radius: number | number[]) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, radius)
  }
  const device = frame === 'phone' || frame === 'tablet' || frame === 'laptop'
  const bar = dark ? '#2b2c30' : '#e9eaee'
  const case_ = dark ? '#111214' : '#f4f4f6'

  if (shadow && frame === 'none') {
    // the picture itself throws it, as one that is see-through is no full rectangle
    const wide = Math.max(1, Math.round(screen.width * scale))
    const high = Math.max(1, Math.round(screen.height * scale))
    const cut = createCanvas(wide, high)
    const pen = cut.getContext('2d') as Context
    pen.imageSmoothingQuality = 'high'
    pen.beginPath()
    pen.roundRect(0, 0, wide, high, screen.radius * scale)
    pen.clip()
    pen.drawImage(picture, 0, 0, wide, high)
    ctx.save()
    ctx.shadowColor = `rgba(0, 0, 0, ${shadow / 200})`
    ctx.shadowBlur = 90 * unit * scale
    ctx.shadowOffsetY = 34 * unit * scale
    ctx.drawImage(cut, screen.x, screen.y, screen.width, screen.height)
    ctx.restore()
    ctx.restore()
    return
  }
  if (shadow) {
    ctx.save()
    ctx.shadowColor = `rgba(0, 0, 0, ${shadow / 200})`
    // the browser measures shadows in finished pixels and not in ours
    ctx.shadowBlur = 90 * unit * scale
    ctx.shadowOffsetY = 34 * unit * scale
    ctx.fillStyle = device ? case_ : bar
    box(body.x, body.y, body.width, body.height, body.radius)
    ctx.fill()
    ctx.restore()
  }
  if (frame !== 'none') {
    ctx.fillStyle = device ? case_ : bar
    box(
      body.x,
      body.y,
      body.width,
      body.height,
      frame === 'laptop' ? [body.radius, body.radius, 0, 0] : body.radius,
    )
    ctx.fill()
  }

  ctx.save()
  box(
    screen.x,
    screen.y,
    screen.width,
    screen.height,
    frame === 'browser' || frame === 'window' ? [0, 0, body.radius, body.radius] : screen.radius,
  )
  ctx.clip()
  // a picture that is see-through shows what a screen would
  if (frame !== 'none') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(screen.x, screen.y, screen.width, screen.height)
  }
  ctx.drawImage(picture, screen.x, screen.y, screen.width, screen.height)
  ctx.restore()

  if (frame === 'browser' || frame === 'window') {
    const high = screen.y - body.y
    const middle = body.y + high / 2
    ;['#ff5f57', '#febc2e', '#28c840'].forEach((colour, i) => {
      ctx.fillStyle = colour
      ctx.beginPath()
      ctx.arc(body.x + (26 + i * 22) * unit, middle, 7 * unit, 0, Math.PI * 2)
      ctx.fill()
    })
    if (frame === 'browser') {
      const left = body.x + 110 * unit
      const wide = Math.max(0, body.width - 220 * unit)
      if (wide > 60 * unit) {
        ctx.fillStyle = dark ? '#1b1c1f' : '#ffffff'
        box(left, middle - 17 * unit, wide, 34 * unit, 17 * unit)
        ctx.fill()
        ctx.save()
        box(left + 14 * unit, middle - 17 * unit, wide - 28 * unit, 34 * unit, 0)
        ctx.clip()
        ctx.fillStyle = dark ? '#c4c7ce' : '#4a4d55'
        ctx.font = `${17 * unit}px system-ui, sans-serif`
        ctx.textBaseline = 'middle'
        // one that is too long shows how it begins
        const long = ctx.measureText(options.address).width > wide - 28 * unit
        ctx.textAlign = long ? 'left' : 'center'
        ctx.fillText(options.address, long ? left + 14 * unit : left + wide / 2, middle + unit)
        ctx.restore()
      }
    }
  }
  if (device) {
    ctx.strokeStyle = dark ? '#3c3d42' : '#c9cad0'
    ctx.lineWidth = 2.5 * unit
    box(
      body.x,
      body.y,
      body.width,
      body.height,
      frame === 'laptop' ? [body.radius, body.radius, 0, 0] : body.radius,
    )
    ctx.stroke()
  }
  if (frame === 'phone' && screen.height > screen.width) {
    ctx.fillStyle = '#000000'
    const wide = screen.width * 0.29
    box(screen.x + (screen.width - wide) / 2, screen.y + 14 * unit, wide, 32 * unit, 16 * unit)
    ctx.fill()
  }
  if (frame === 'laptop') {
    const out =
      body.x -
      (plan.width - body.width) / 2 +
      Math.round((plan.width - body.width) / 2 - body.width * 0.09)
    const top = body.y + body.height
    ctx.fillStyle = dark ? '#3a3b40' : '#d6d7dc'
    box(out, top, body.width * 1.18, 34 * unit, [4 * unit, 4 * unit, 26 * unit, 26 * unit])
    ctx.fill()
    ctx.fillStyle = dark ? '#2a2b2f' : '#bfc0c6'
    box(body.x + body.width * 0.42, top, body.width * 0.16, 12 * unit, [0, 0, 10 * unit, 10 * unit])
    ctx.fill()
  }
  ctx.restore()
}
