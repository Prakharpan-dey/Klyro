import { isCutShort, isHeic } from '@/ops/image/formats/heic'

export type FileKind = 'image' | 'pdf' | 'video' | 'other'

export interface FileMeta {
  kind: FileKind
  mime: string
  size: number
  width?: number
  height?: number
  pages?: number
  hasExif?: boolean
  /** the file ends early, so part of the picture is missing */
  cutShort?: boolean
  encrypted?: boolean
  durationSec?: number
  hasAudio?: boolean
  videoCodec?: string
}

const EXIF_MARKER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00] // "Exif\0\0"

export function kindOf(file: File): FileKind {
  // Windows hands HEIC over with an empty mime type
  if (file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name)) return 'image'
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) return 'pdf'
  // Windows hands .mkv and sometimes .mov over with an empty mime type
  if (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv)$/i.test(file.name)) return 'video'
  return 'other'
}

/**
 * The extension to fall back on when a mime type is missing or wrong.
 *
 * Document formats are where this bites: Windows reports .epub and .rtf with an
 * empty type often enough that matching on mime alone silently rejects the file
 * the user just dropped, with no way for them to tell why.
 */
const EXTENSIONS: Record<string, RegExp> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': /\.docx$/i,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': /\.pptx$/i,
  'application/vnd.oasis.opendocument.text': /\.odt$/i,
  'application/vnd.oasis.opendocument.spreadsheet': /\.ods$/i,
  'application/epub+zip': /\.epub$/i,
  'application/zip': /\.zip$/i,
  'application/rtf': /\.rtf$/i,
  'text/html': /\.x?html?$/i,
  'text/csv': /\.csv$/i,
  'text/tab-separated-values': /\.(tsv|tab)$/i,
  'text/plain': /\.txt$/i,
  'application/json': /\.json$/i,
  // no system agrees on a type for these
  'text/markdown': /\.(md|markdown|mdown|mkd)$/i,
  'image/heic': /\.heic$/i,
  'image/heif': /\.heif$/i,
  'image/svg+xml': /\.svg$/i,
  // some systems and some drag sources label these application/octet-stream;
  // the decoders sniff the bytes, so the name is enough to let them in
  'image/jpeg': /\.(jpe?g|jfif)$/i,
  'image/png': /\.png$/i,
  'image/webp': /\.webp$/i,
  'image/bmp': /\.bmp$/i,
  'image/avif': /\.avif$/i,
  'image/gif': /\.gif$/i,
  'image/x-icon': /\.ico$/i,
  'video/mp4': /\.mp4$/i,
  'video/webm': /\.webm$/i,
  'video/quicktime': /\.mov$/i,
  'video/x-matroska': /\.mkv$/i,
  'video/x-m4v': /\.m4v$/i,
  // Windows often reports these with an empty or odd type
  'audio/mpeg': /\.mp3$/i,
  'audio/mp4': /\.m4a$/i,
  'audio/wav': /\.wav$/i,
  'audio/ogg': /\.(ogg|oga|opus)$/i,
  'audio/flac': /\.flac$/i,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': /\.xlsx$/i,
}

export function matchesAccept(file: File, accept: string[]): boolean {
  return accept.some((a) => {
    if (a === '*/*') return true
    // an extension on its own, for files no system has a type for
    if (a.startsWith('.')) return file.name.toLowerCase().endsWith(a)
    if (a.endsWith('/*')) return file.type.startsWith(a.slice(0, -1))
    // some systems hand over PDFs with an empty mime type
    if (a === 'application/pdf') return kindOf(file) === 'pdf'
    if (a.startsWith('video/') && !file.type) return kindOf(file) === 'video'
    if (file.type === a) return true
    return EXTENSIONS[a]?.test(file.name) ?? false
  })
}

async function hasExifBlock(file: File): Promise<boolean> {
  const bytes = new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer())
  outer: for (let i = 0; i <= bytes.length - EXIF_MARKER.length; i++) {
    for (let j = 0; j < EXIF_MARKER.length; j++) {
      if (bytes[i + j] !== EXIF_MARKER[j]) continue outer
    }
    return true
  }
  return false
}

export async function readMeta(file: File): Promise<FileMeta> {
  const meta: FileMeta = { kind: kindOf(file), mime: file.type, size: file.size }
  if (meta.kind === 'image') {
    try {
      const bitmap = await createImageBitmap(file)
      meta.width = bitmap.width
      meta.height = bitmap.height
      bitmap.close()
    } catch {
      // not decodable in this browser (e.g. HEIC); keep what we have
    }
    meta.hasExif = await hasExifBlock(file).catch(() => false)
    if (isHeic(file)) meta.cutShort = await isCutShort(file).catch(() => false)
  } else if (meta.kind === 'video') {
    try {
      // dynamic, so the video engine stays out of the bundle until it is needed
      const { probeVideo } = await import('@/ops/video/probe')
      const probe = await probeVideo(file)
      meta.durationSec = probe.durationSec
      meta.width = probe.width
      meta.height = probe.height
      meta.hasAudio = probe.hasAudio
      meta.videoCodec = probe.videoCodec
    } catch {
      // unreadable container; the tool will say so when it runs
    }
  } else if (
    /^audio\//.test(file.type) ||
    /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i.test(file.name)
  ) {
    // sound files get their length shown in the intake row, like a clip does
    try {
      const { probeVideo } = await import('@/ops/video/probe')
      meta.durationSec = (await probeVideo(file)).durationSec
    } catch {
      // unreadable; the tool says so when it decodes
    }
  } else if (meta.kind === 'pdf') {
    try {
      const { loadPdf } = await import('@/ops/pdf/core/load')
      meta.pages = (await loadPdf(file)).getPageCount()
    } catch (err) {
      meta.encrypted = err instanceof Error && /password/i.test(err.message)
    }
  }
  return meta
}
