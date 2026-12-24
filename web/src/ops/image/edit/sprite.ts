import type { OutputFile, Progress } from '../../types'
import { baseName } from '../../names'
import { createCanvas, toBlob, type Context } from '../engine/pipeline'
import { decodeImage, rasterToCanvas } from '../engine/raster'
import { canvasProblem, fitInside, type Placement, type Size } from './combine'

// ---------------------------------------------------------------- sprites

/** Said in place of the advice for stitched pictures, which has settings that are not here. */
export const TOO_LARGE =
  'The sheet would be larger than a browser can draw. Take Packed, or fewer or smaller pictures.'

export type SpriteLayout = 'packed' | 'row' | 'column'

export interface SpritePlan extends Size {
  places: Placement[]
}

/**
 * Where each picture goes. Packed ones stand on shelves, the tallest first,
 * in a sheet about as wide as it is high.
 */
export function planSprites(sizes: Size[], layout: SpriteLayout, gap: number): SpritePlan {
  if (!sizes.length) return { width: 0, height: 0, places: [] }
  const places: Placement[] = []
  if (layout !== 'packed') {
    let at = 0
    sizes.forEach((size, i) => {
      places[i] = { ...size, x: layout === 'row' ? at : 0, y: layout === 'row' ? 0 : at }
      at += (layout === 'row' ? size.width : size.height) + gap
    })
  } else {
    const area = sizes.reduce((sum, { width, height }) => sum + (width + gap) * (height + gap), 0)
    const wide = Math.max(Math.ceil(Math.sqrt(area)), ...sizes.map(({ width }) => width))
    const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].height - sizes[a].height || a - b)
    let [x, y, shelf] = [0, 0, 0]
    for (const i of order) {
      const size = sizes[i]
      if (x && x + size.width > wide) {
        ;[x, y, shelf] = [0, y + shelf + gap, 0]
      }
      places[i] = { ...size, x, y }
      x += size.width + gap
      shelf = Math.max(shelf, size.height)
    }
  }
  return {
    width: Math.max(...places.map((p) => p.x + p.width)),
    height: Math.max(...places.map((p) => p.y + p.height)),
    places,
  }
}

/** A class each, made of the file's name; two of the same get a number. */
const cleanClass = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
export const classLead = (lead: string) => cleanClass(lead) || 'icon'

export function classNames(files: string[], lead: string): string[] {
  const taken = new Set<string>()
  const start = classLead(lead)
  return files.map((file) => {
    const own = `${start}-${cleanClass(baseName(file)) || 'picture'}`
    let name = own
    for (let i = 2; taken.has(name); i++) name = `${own}-${i}`
    taken.add(name)
    return name
  })
}

const px = (value: number) => (value ? `${Number(value.toFixed(2))}px` : '0')

/** `density` 2 is for pictures twice as large as they are shown, which look sharp on phones. */
export function spriteCss(
  plan: SpritePlan,
  names: string[],
  picture: string,
  density: number,
): string {
  if (!names.length) return ''
  // a digit cannot begin a class in CSS and is written as its code
  const selectors = names.map(
    (name) => `.${/^\d/.test(name) ? `\\3${name[0]} ${name.slice(1)}` : name}`,
  )
  const shared = `${selectors.join(',\n')} {\n  display: inline-block;\n  background-image: url('${picture}');\n  background-repeat: no-repeat;\n${
    density > 1
      ? `  background-size: ${px(plan.width / density)} ${px(plan.height / density)};\n`
      : ''
  }}\n`
  const each = plan.places.map(
    (p, i) =>
      `\n${selectors[i]} {\n  width: ${px(p.width / density)};\n  height: ${px(p.height / density)};\n  background-position: ${px(-p.x / density)} ${px(-p.y / density)};\n}\n`,
  )
  return shared + each.join('')
}

/** As most game tools read it. */
export const spriteJson = (plan: SpritePlan, names: string[], picture: string) =>
  `${JSON.stringify(
    {
      frames: Object.fromEntries(
        plan.places.map((p, i) => [
          names[i],
          { frame: { x: p.x, y: p.y, w: p.width, h: p.height } },
        ]),
      ),
      meta: { image: picture, size: { w: plan.width, h: plan.height }, scale: '1' },
    },
    null,
    2,
  )}\n`

async function draw(ctx: Context, file: File, place: Placement, whole: boolean) {
  // as large as it is drawn and no larger, so that fifty photos fit into memory one by one
  const { raster } = await decodeImage(
    file,
    whole ? undefined : Math.max(1, Math.ceil(Math.max(place.width, place.height))),
  )
  ctx.drawImage(rasterToCanvas(raster), place.x, place.y, place.width, place.height)
}

export async function makeSprites(
  files: File[],
  plan: SpritePlan,
  names: string[],
  density: number,
  progress?: Progress,
): Promise<OutputFile[]> {
  const problem = canvasProblem(plan)
  if (problem) throw new Error(TOO_LARGE)
  const canvas = createCanvas(plan.width, plan.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Context
  for (const [i, file] of files.entries()) {
    progress?.(i, files.length, file.name)
    await draw(ctx, file, plan.places[i], true)
  }
  const sheet = await toBlob(canvas, 'image/png')
  const size = files.reduce((sum, file) => sum + file.size, 0)
  const from = { sourceName: `${files.length} pictures`, sourceSize: size }
  progress?.(files.length, files.length, 'Done')
  return [
    {
      file: new File([sheet], 'sprites.png', { type: 'image/png' }),
      ...from,
      width: plan.width,
      height: plan.height,
    },
    {
      file: new File([spriteCss(plan, names, 'sprites.png', density)], 'sprites.css', {
        type: 'text/css',
      }),
      ...from,
      note: 'For a web page',
    },
    {
      file: new File([spriteJson(plan, names, 'sprites.png')], 'sprites.json', {
        type: 'application/json',
      }),
      ...from,
      note: 'For a game or an app',
    },
  ]
}

// ---------------------------------------------------------- contact sheets

export type SheetPaper = 'a4' | 'letter'

export interface SheetOptions {
  columns: number
  names: boolean
  paper: SheetPaper
  landscape: boolean
  title: string
}

export interface SheetCell {
  /** the box the picture is fitted into */
  box: { x: number; y: number; width: number; height: number }
  /** the middle of the first line under it */
  text: { x: number; y: number }
}

export interface SheetPlan extends Size {
  /** height of the letters */
  letter: number
  margin: number
  /** cells of each page, in the order of the pictures */
  pages: SheetCell[][]
}

/** Millimetres. */
const PAPER: Record<SheetPaper, [number, number]> = { a4: [210, 297], letter: [215.9, 279.4] }
/** Dots to a millimetre, at 200 to the inch: sharp enough for small pictures. */
export const DOTS = 200 / 25.4

export function planSheet(count: number, options: SheetOptions): SheetPlan {
  const [short, long] = PAPER[options.paper].map((mm) => Math.round(mm * DOTS))
  const [width, height] = options.landscape ? [long, short] : [short, long]
  const margin = Math.round(10 * DOTS)
  const gap = Math.round(4 * DOTS)
  const inner = width - margin * 2
  const side = (inner - gap * (options.columns - 1)) / options.columns
  const letter = Math.round(Math.min(3, Math.max(1.8, side / DOTS / 14)) * DOTS)
  const caption = options.names ? letter * 1.9 : 0
  const top = margin + (options.title.trim() ? 9 * DOTS : 0)
  // photos are wider than they are high, so the cells are a little flatter than a square
  // and never higher than the page, which matters for one in a row
  const tall = Math.min(side * 0.8, height - top - margin - caption)
  const rows = Math.max(1, Math.floor((height - top - margin + gap) / (tall + caption + gap)))
  const each = rows * options.columns
  const pages: SheetCell[][] = []
  for (let i = 0; i < count; i++) {
    const on = i % each
    if (!on) pages.push([])
    const x = margin + (on % options.columns) * (side + gap)
    const y = top + Math.floor(on / options.columns) * (tall + caption + gap)
    pages.at(-1)!.push({
      box: { x, y, width: side, height: tall },
      text: { x: x + side / 2, y: y + tall + letter * 1.2 },
    })
  }
  return { width, height, letter, margin, pages }
}

/** Shortened in the middle, as the end of a file's name is what tells it from others. */
export function fitText(text: string, fits: (text: string) => boolean): string {
  if (fits(text)) return text
  const signs = Array.from(text)
  for (let keep = signs.length - 1; keep > 1; keep--) {
    const front = Math.ceil(keep / 2)
    const made = `${signs.slice(0, front).join('')}…${signs.slice(signs.length - (keep - front)).join('')}`
    if (fits(made)) return made
  }
  return '…'
}

export async function drawSheetPage(
  ctx: Context,
  files: File[],
  plan: SheetPlan,
  page: number,
  options: SheetOptions,
  onEach?: (i: number) => void,
): Promise<string[]> {
  const { width, height, letter, margin, pages } = plan
  const failed: string[] = []
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#1a1c20'
  ctx.textBaseline = 'middle'
  if (options.title.trim()) {
    ctx.font = `600 ${Math.round(5 * DOTS)}px system-ui, sans-serif`
    const wide = width - margin * 2
    ctx.fillText(
      fitText(options.title.trim(), (t) => ctx.measureText(t).width <= wide),
      margin,
      margin + 2.5 * DOTS,
    )
  }
  const before = pages.slice(0, page).reduce((sum, cells) => sum + cells.length, 0)
  for (const [i, { box, text }] of pages[page].entries()) {
    const file = files[before + i]
    onEach?.(before + i)
    try {
      const { raster } = await decodeImage(file, Math.ceil(Math.max(box.width, box.height)))
      const place = fitInside(raster, box)
      ctx.drawImage(
        rasterToCanvas(raster),
        box.x + place.x,
        box.y + place.y,
        place.width,
        place.height,
      )
    } catch {
      failed.push(file.name)
      ctx.strokeStyle = '#c4c7ce'
      ctx.strokeRect(box.x, box.y, box.width, box.height)
    }
    if (options.names) {
      ctx.font = `${letter}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.fillStyle = '#3a3d45'
      ctx.fillText(
        fitText(file.name, (t) => ctx.measureText(t).width <= box.width),
        text.x,
        text.y,
      )
      ctx.textAlign = 'left'
      ctx.fillStyle = '#1a1c20'
    }
  }
  return failed
}

export async function makeSheets(
  files: File[],
  options: SheetOptions,
  as: 'pdf' | 'jpg',
  progress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile[]> {
  const plan = planSheet(files.length, options)
  const failed: string[] = []
  const made: Blob[] = []
  for (let page = 0; page < plan.pages.length; page++) {
    signal?.throwIfAborted()
    const canvas = createCanvas(plan.width, plan.height)
    failed.push(
      ...(await drawSheetPage(
        canvas.getContext('2d', { willReadFrequently: true }) as Context,
        files,
        plan,
        page,
        options,
        (i) => progress?.(i, files.length, files[i].name),
      )),
    )
    made.push(await toBlob(canvas, 'image/jpeg', 0.9))
  }
  progress?.(files.length, files.length, 'Done')
  const from = {
    sourceName: `${files.length} pictures`,
    sourceSize: files.reduce((sum, file) => sum + file.size, 0),
    warning: failed.length
      ? `Could not be read as a picture: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? ` and ${failed.length - 5} more` : ''}.`
      : undefined,
  }
  if (as === 'jpg') {
    return made.map((blob, i) => ({
      file: new File([blob], made.length > 1 ? `contact-sheet-${i + 1}.jpg` : 'contact-sheet.jpg', {
        type: 'image/jpeg',
      }),
      ...from,
      width: plan.width,
      height: plan.height,
    }))
  }
  const { pdfLib, savePdf } = await import('../../pdf/core/load')
  const { PDFDocument } = await pdfLib()
  const doc = await PDFDocument.create()
  const points = (dots: number) => (dots / 200) * 72
  for (const blob of made) {
    const sheet = doc.addPage([points(plan.width), points(plan.height)])
    const picture = await doc.embedJpg(await blob.arrayBuffer())
    sheet.drawImage(picture, { x: 0, y: 0, width: sheet.getWidth(), height: sheet.getHeight() })
  }
  return [
    {
      file: await savePdf(doc, 'contact-sheet.pdf'),
      ...from,
      note: `${made.length} page${made.length === 1 ? '' : 's'}`,
    },
  ]
}
