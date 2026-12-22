import { useEffect, useMemo, useState } from 'react'
import type { Raster } from '@/ops/image/engine/pixels'
import { decodeImage, encodeImage, type Decoded } from '@/ops/image/engine/raster'
import { applySteps, type Step } from '@/ops/image/engine/steps'

/** Previews are worked on a copy no bigger than this on its longer side. */
export const PREVIEW_SIDE = 800

export interface RasterPreview {
  /** the scaled-down original, for tools that draw over it or pick colours */
  source: Decoded | null
  /** the scaled-down result as an object URL, ready for an <img> */
  url: string | null
  result: Raster | null
  busy: boolean
  error: string | null
}

interface Rendered {
  source: Decoded
  key: string
  url: string
  result: Raster
}

/**
 * Live preview for the editing tools: decodes the file once at preview size,
 * then re-runs the steps (on the main thread, the copy is small) a moment
 * after the settings stop changing. Steps use the same units as the real run,
 * so what you see is what you get, only smaller.
 */
export function useRasterPreview(
  file: File | undefined,
  steps: Step[],
  delay = 120,
): RasterPreview {
  const key = useMemo(() => JSON.stringify(steps), [steps])
  const [decoded, setDecoded] = useState<{ file: File; value?: Decoded; error?: string } | null>(
    null,
  )
  const [rendered, setRendered] = useState<Rendered | null>(null)
  const [failed, setFailed] = useState<{ key: string; error: string } | null>(null)

  useEffect(() => {
    if (!file) return
    let live = true
    decodeImage(file, PREVIEW_SIDE)
      .then((value) => live && setDecoded({ file, value }))
      .catch(
        (e: unknown) =>
          live && setDecoded({ file, error: e instanceof Error ? e.message : String(e) }),
      )
    return () => {
      live = false
    }
  }, [file])

  const source = decoded && decoded.file === file ? (decoded.value ?? null) : null

  useEffect(() => {
    if (!source) return
    let live = true
    const timer = setTimeout(async () => {
      try {
        const result = applySteps(source.raster, JSON.parse(key) as Step[])
        const blob = await encodeImage(result, 'image/png')
        if (!live) return
        setRendered({ source, key, url: URL.createObjectURL(blob), result })
      } catch (e) {
        if (live) setFailed({ key, error: e instanceof Error ? e.message : String(e) })
      }
    }, delay)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [source, key, delay])

  // a URL is freed only once the next one has been rendered in its place (or
  // on unmount), so an <img> never loses its picture while it is still loading
  const renderedUrl = rendered?.url
  useEffect(
    () => () => {
      if (renderedUrl) URL.revokeObjectURL(renderedUrl)
    },
    [renderedUrl],
  )

  const shown = rendered && rendered.source === source ? rendered : null
  const decodeError = decoded && decoded.file === file ? (decoded.error ?? null) : null
  return {
    source,
    url: shown?.url ?? null,
    result: shown?.result ?? null,
    busy: !!source && shown?.key !== key && failed?.key !== key,
    error: decodeError ?? (failed?.key === key ? failed.error : null),
  }
}
