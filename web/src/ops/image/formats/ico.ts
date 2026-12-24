/**
 * Favicon files: an ICO container written by hand, plus the web manifest and
 * the <link> tags that go with a favicon set.
 *
 * ICO layout (all little-endian):
 *   ICONDIR       6 bytes: reserved 0, type 1 (icon), image count
 *   ICONDIRENTRY 16 bytes each: width, height (0 means 256), colour count 0,
 *                 reserved 0, planes 1, bits per pixel 32, payload length,
 *                 payload offset from the start of the file
 *   payloads      PNG files, stored whole; every browser and Windows since
 *                 Vista reads PNG inside ICO
 */

export interface IcoImage {
  /** square side in pixels, 1–256 */
  size: number
  /** a complete PNG file */
  png: Uint8Array
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export function isPng(bytes: Uint8Array): boolean {
  return PNG_SIGNATURE.every((b, i) => bytes[i] === b)
}

export function writeIco(images: IcoImage[]): Uint8Array {
  if (!images.length) throw new Error('An icon needs at least one image')
  if (images.length > 0xffff) throw new Error('Too many images for one icon')
  const header = 6 + 16 * images.length
  const total = images.reduce((n, img) => n + img.png.length, header)
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)

  view.setUint16(0, 0, true)
  view.setUint16(2, 1, true)
  view.setUint16(4, images.length, true)

  let offset = header
  images.forEach((img, i) => {
    if (!Number.isInteger(img.size) || img.size < 1 || img.size > 256) {
      throw new Error(`An icon image must be 1 to 256 pixels, not ${img.size}`)
    }
    if (!isPng(img.png)) throw new Error(`The ${img.size} px image is not a PNG`)
    const entry = 6 + 16 * i
    const side = img.size === 256 ? 0 : img.size
    out[entry] = side
    out[entry + 1] = side
    out[entry + 2] = 0 // no palette
    out[entry + 3] = 0
    view.setUint16(entry + 4, 1, true) // colour planes
    view.setUint16(entry + 6, 32, true) // bits per pixel
    view.setUint32(entry + 8, img.png.length, true)
    view.setUint32(entry + 12, offset, true)
    out.set(img.png, offset)
    offset += img.png.length
  })
  return out
}

/* ----------------------------------------------------------- squaring */

export type SquareMode = 'crop' | 'pad'

export interface Placement {
  /** part of the source to take */
  sx: number
  sy: number
  sw: number
  sh: number
  /** where it lands in a square of side `side` */
  dx: number
  dy: number
  dw: number
  dh: number
}

/**
 * Crop takes the centred square out of the picture; pad fits the whole
 * picture inside the square and leaves bands on the short sides.
 */
export function squarePlacement(
  width: number,
  height: number,
  side: number,
  mode: SquareMode,
): Placement {
  if (mode === 'crop') {
    const s = Math.min(width, height)
    return {
      sx: (width - s) / 2,
      sy: (height - s) / 2,
      sw: s,
      sh: s,
      dx: 0,
      dy: 0,
      dw: side,
      dh: side,
    }
  }
  const scale = side / Math.max(width, height)
  const dw = width * scale
  const dh = height * scale
  return { sx: 0, sy: 0, sw: width, sh: height, dx: (side - dw) / 2, dy: (side - dh) / 2, dw, dh }
}

/* ----------------------------------------------------------- the set */

export interface FaviconPng {
  name: string
  size: number
}

/** Every PNG the set holds, smallest first. The ICO is built from 16, 32 and 48. */
export const FAVICON_PNGS: FaviconPng[] = [
  { name: 'favicon-16.png', size: 16 },
  { name: 'favicon-32.png', size: 32 },
  { name: 'apple-touch-icon.png', size: 180 },
  { name: 'icon-192.png', size: 192 },
  { name: 'icon-512.png', size: 512 },
]

export const ICO_SIZES = [16, 32, 48]

/**
 * What the two app shops want. Xcode has made every iPhone size out of the one
 * large picture since version 14; Android still takes one for each screen.
 */
export const APP_ICONS: {
  name: string
  size: number
  /** see-through parts are refused */ solid: boolean
}[] = [
  { name: 'ios/AppIcon-1024.png', size: 1024, solid: true },
  { name: 'android/mipmap-mdpi/ic_launcher.png', size: 48, solid: false },
  { name: 'android/mipmap-hdpi/ic_launcher.png', size: 72, solid: false },
  { name: 'android/mipmap-xhdpi/ic_launcher.png', size: 96, solid: false },
  { name: 'android/mipmap-xxhdpi/ic_launcher.png', size: 144, solid: false },
  { name: 'android/mipmap-xxxhdpi/ic_launcher.png', size: 192, solid: false },
  { name: 'android/play-store-512.png', size: 512, solid: false },
]

export interface ManifestInput {
  name: string
  shortName: string
  themeColor: string
  backgroundColor: string
}

/** Home screens cut labels at about 12 characters, so stop at a whole word before that. */
function shorten(name: string): string {
  if (name.length <= 12) return name
  let out = ''
  for (const word of name.split(/\s+/)) {
    const next = out ? `${out} ${word}` : word
    if (next.length > 12) break
    out = next
  }
  return out || name.slice(0, 12)
}

export function webManifest(input: ManifestInput): string {
  const name = input.name.trim() || 'My site'
  const shortName = input.shortName.trim() || shorten(name)
  return (
    JSON.stringify(
      {
        name,
        short_name: shortName,
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
        theme_color: input.themeColor,
        background_color: input.backgroundColor,
        display: 'standalone',
      },
      null,
      2,
    ) + '\n'
  )
}

/** The tags for the page's <head>, assuming the files sit at the site root. */
export function linkSnippet(themeColor: string): string {
  return [
    '<link rel="icon" href="/favicon.ico" sizes="32x32">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
    `<meta name="theme-color" content="${themeColor}">`,
  ].join('\n')
}
