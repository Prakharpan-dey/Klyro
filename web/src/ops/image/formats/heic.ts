/**
 * HEIC, the format every iPhone has saved photos in since 2017.
 *
 * Safari decodes it; Chrome and Firefox do not, so on most desktops every image
 * tool used to turn an iPhone photo away. This hands the rest of the pipeline
 * something it can read: the file untouched where the browser copes, otherwise
 * a PNG decoded by libheif compiled to WebAssembly.
 *
 * The decoder is about 2 MB and is fetched from this origin only when a HEIC
 * file actually arrives — its WebAssembly is embedded in the module itself, so
 * there is no second request and nothing for the content security policy to
 * block. libheif applies the photo's own rotation while decoding, so the PNG is
 * already the right way up and nothing downstream turns it again.
 */

export class HeicError extends Error {
  constructor() {
    super(
      'This HEIC photo could not be read. It may be damaged, or a format variant the decoder does not support.',
    )
  }
}

const HEIC_TYPE = /^image\/hei[cf](-sequence)?$/i
const HEIC_NAME = /\.hei[cf]$/i

export function isHeic(blob: Blob & { name?: string }): boolean {
  return HEIC_TYPE.test(blob.type) || HEIC_NAME.test(blob.name ?? '')
}

/** The parts of a HEIC file that matter here; anything else ends the walk. */
const KNOWN_BOXES = new Set(['ftyp', 'meta', 'mdat', 'moov', 'free', 'skip', 'uuid'])

/**
 * Whether the file ends before it says it should, as an unfinished download
 * does. The decoder does not mind: it fills what is missing with a flat colour
 * and reports success, so this is the only way to tell.
 *
 * A HEIC file is a row of boxes, each starting with its own length. Phones are
 * known to add bytes of their own after the last one, so a box with a name
 * that is not known is where the photo ends, not a sign of damage.
 */
export async function isCutShort(file: Blob): Promise<boolean> {
  let at = 0
  while (at + 8 <= file.size) {
    const header = new DataView(await file.slice(at, at + 16).arrayBuffer())
    const name = String.fromCharCode(...[4, 5, 6, 7].map((i) => header.getUint8(i)))
    if (!KNOWN_BOXES.has(name)) return false

    let length = header.getUint32(0)
    // 0 means "up to the end of the file", which says nothing about its length
    if (length === 0) return false
    // 1 means the real length did not fit and follows as a 64-bit number
    if (length === 1) {
      if (header.byteLength < 16) return true
      length = Number(header.getBigUint64(8))
    }
    if (length < 8) return false
    at += length
  }
  return at > file.size
}

interface HeifImage {
  get_width(): number
  get_height(): number
  is_primary(): boolean
  display(target: ImageData, done: (result: ImageData | null) => void): void
  free(): void
}

interface Libheif {
  HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] }
}

let loading: Promise<Libheif> | null = null

function libheif(): Promise<Libheif> {
  loading ??= import('libheif-js/libheif-wasm/libheif-bundle.mjs').then(
    async (module) => (await module.default()) as Libheif,
  )
  return loading
}

async function nativelyDecodable(blob: Blob): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(blob)
    bitmap.close()
    return true
  } catch {
    return false
  }
}

async function encodePng(pixels: ImageData): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(pixels.width, pixels.height)
    canvas.getContext('2d')!.putImageData(pixels, 0, 0)
    return canvas.convertToBlob({ type: 'image/png' })
  }
  const canvas = document.createElement('canvas')
  canvas.width = pixels.width
  canvas.height = pixels.height
  canvas.getContext('2d')!.putImageData(pixels, 0, 0)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new HeicError())), 'image/png'),
  )
}

/** The blob itself when the browser can read it; otherwise a decoded PNG. */
export async function toDecodable(blob: Blob & { name?: string }): Promise<Blob> {
  if (!isHeic(blob)) return blob
  // Safari reads HEIC itself, and then nothing extra needs to load
  if (await nativelyDecodable(blob)) return blob

  const { HeifDecoder } = await libheif()
  const images = new HeifDecoder().decode(new Uint8Array(await blob.arrayBuffer()))
  // a burst or a Live Photo holds several images; the primary is the photo
  const image = images.find((candidate) => candidate.is_primary()) ?? images[0]
  if (!image) throw new HeicError()

  try {
    const pixels = new ImageData(image.get_width(), image.get_height())
    await new Promise<void>((resolve, reject) =>
      image.display(pixels, (result) => (result ? resolve() : reject(new HeicError()))),
    )
    return await encodePng(pixels)
  } finally {
    for (const each of images) each.free()
  }
}
