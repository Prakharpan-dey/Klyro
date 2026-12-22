import { useEffect, useRef, useState } from 'react'
import { decodeImage, encodeImage } from '@/ops/image/engine/raster'

export interface Thumbnail {
  /** a small PNG of the picture, upright, ready for an <img> (HEIC included) */
  url: string
  /** the picture's own size, before scaling down */
  width: number
  height: number
}

export type ThumbnailEntry = Thumbnail | { error: string }

export function isThumbnail(entry: ThumbnailEntry | undefined): entry is Thumbnail {
  return !!entry && 'url' in entry
}

/**
 * Small upright copies of each picture plus its real size, decoded once per
 * file. Stitch uses them for the layout preview and its sizes, GIF Maker to
 * play the animation before it is written, Compare and Grid Split to show it.
 */
export function useThumbnails(files: File[], side = 320): Map<File, ThumbnailEntry> {
  const [thumbs, setThumbs] = useState(() => new Map<File, ThumbnailEntry>())
  // which files are being read, and every preview URL still alive
  const started = useRef(new Set<File>())
  const urls = useRef(new Map<File, string>())

  useEffect(() => {
    const wanted = new Set(files)
    for (const file of files) {
      if (started.current.has(file)) continue
      started.current.add(file)
      decodeImage(file, side)
        .then(async ({ raster, sourceWidth, sourceHeight }) => {
          const blob = await encodeImage(raster, 'image/png')
          if (!started.current.has(file)) return
          const url = URL.createObjectURL(blob)
          const old = urls.current.get(file)
          if (old) URL.revokeObjectURL(old)
          urls.current.set(file, url)
          setThumbs((prev) =>
            new Map(prev).set(file, { url, width: sourceWidth, height: sourceHeight }),
          )
        })
        .catch(() => {
          if (!started.current.has(file)) return
          setThumbs((prev) =>
            new Map(prev).set(file, { error: `${file.name} could not be read as a picture.` }),
          )
        })
    }
    // files that left the list give their previews back
    const gone = [...started.current].filter((f) => !wanted.has(f))
    if (!gone.length) return
    for (const file of gone) {
      started.current.delete(file)
      const url = urls.current.get(file)
      if (url) URL.revokeObjectURL(url)
      urls.current.delete(file)
    }
    setThumbs((prev) => {
      const next = new Map(prev)
      for (const file of gone) next.delete(file)
      return next
    })
  }, [files, side])

  useEffect(() => {
    const live = urls.current
    const pending = started.current
    return () => {
      for (const url of live.values()) URL.revokeObjectURL(url)
      live.clear()
      pending.clear()
    }
  }, [])

  return thumbs
}
