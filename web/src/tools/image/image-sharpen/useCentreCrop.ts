import { useEffect, useMemo, useState } from 'react'
import { centreRect } from '@/ops/image/engine/adjustOps'
import { cropRaster, type Raster } from '@/ops/image/engine/pixels'
import { decodeImage, encodeImage } from '@/ops/image/engine/raster'
import { applySteps, type Step } from '@/ops/image/engine/steps'

/** Side of the 1:1 view, in the picture's own pixels. */
export const CROP_SIDE = 320

interface Part {
  file: File
  raster: Raster
  /** whole picture's longer side over the crop's, so step lengths keep their meaning */
  scale: number
}

interface Shown {
  part: Part
  key: string
  before: string
  after: string
}

async function toUrl(r: Raster) {
  return URL.createObjectURL(await encodeImage(r, 'image/png'))
}

/**
 * The middle of the first picture at its real size, before and after the
 * steps. Sharpening is close to invisible on a shrunk preview, so this is
 * where its settings are judged. The full file is decoded once per file.
 */
export function useCentreCrop(file: File | undefined, steps: Step[], delay = 150) {
  const key = useMemo(() => JSON.stringify(steps), [steps])
  const [part, setPart] = useState<Part | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const [failed, setFailed] = useState<{ file: File; error: string } | null>(null)

  useEffect(() => {
    if (!file) return
    let live = true
    decodeImage(file)
      .then(({ raster }) => {
        if (!live) return
        const rect = centreRect(raster.width, raster.height, CROP_SIDE)
        const cut = cropRaster(raster, rect)
        const scale = Math.max(raster.width, raster.height) / Math.max(cut.width, cut.height)
        setPart({ file, raster: cut, scale })
      })
      .catch(
        (e: unknown) =>
          live && setFailed({ file, error: e instanceof Error ? e.message : String(e) }),
      )
    return () => {
      live = false
    }
  }, [file])

  const current = part && part.file === file ? part : null

  useEffect(() => {
    if (!current) return
    let live = true
    const made: string[] = []
    const timer = setTimeout(async () => {
      const after = applySteps(current.raster, JSON.parse(key) as Step[], current.scale)
      const urls = await Promise.all([toUrl(current.raster), toUrl(after)])
      if (!live) return urls.forEach((u) => URL.revokeObjectURL(u))
      made.push(...urls)
      setShown({ part: current, key, before: urls[0], after: urls[1] })
    }, delay)
    return () => {
      live = false
      clearTimeout(timer)
      // freed a moment later, so the next pair is up before these disappear
      setTimeout(() => made.forEach((u) => URL.revokeObjectURL(u)), 2000)
    }
  }, [current, key, delay])

  const ready = shown && shown.part === current ? shown : null
  return {
    before: ready?.before ?? null,
    after: ready?.after ?? null,
    width: current?.raster.width ?? 0,
    height: current?.raster.height ?? 0,
    busy: !!current && ready?.key !== key,
    error: failed && failed.file === file ? failed.error : null,
  }
}
