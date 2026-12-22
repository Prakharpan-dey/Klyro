import { useEffect, useState } from 'react'
import type { Raster } from '@/ops/image/engine/pixels'
import { encodeImage } from '@/ops/image/engine/raster'

/** A raster as an object URL, freed when the raster changes or the view goes. */
export function useRasterUrl(raster: Raster | null | undefined): string | null {
  const [shown, setShown] = useState<{ for: Raster; url: string } | null>(null)

  useEffect(() => {
    if (!raster) return
    let live = true
    let url: string | undefined
    encodeImage(raster, 'image/png')
      .then((blob) => {
        if (!live) return
        url = URL.createObjectURL(blob)
        setShown({ for: raster, url })
      })
      .catch(() => undefined)
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [raster])

  return shown && shown.for === raster ? shown.url : null
}
