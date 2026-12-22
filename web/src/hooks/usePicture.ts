import { useEffect, useState } from 'react'
import { preparePicture, type PreparedPicture } from '@/ops/pdf/stamps/background'

export interface LoadedPicture extends PreparedPicture {
  /** the file the person picked */
  source: File
  url: string
}

interface Loaded {
  source: File
  picture?: LoadedPicture
  error?: string
}

/** A chosen picture made ready for a PDF, with an address to show it from. */
export function usePicture(source: File | undefined, maxSide: number, png = false) {
  const [loaded, setLoaded] = useState<Loaded>()

  useEffect(() => {
    if (!source) return
    let live = true
    let url: string | undefined
    preparePicture(source, { maxSide, png })
      .then((ready) => {
        if (!live) return
        url = URL.createObjectURL(ready.blob)
        setLoaded({ source, picture: { ...ready, source, url } })
      })
      .catch((e: unknown) => {
        if (live) setLoaded({ source, error: e instanceof Error ? e.message : String(e) })
      })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [source, maxSide, png])

  const current = source && loaded?.source === source ? loaded : undefined
  return {
    picture: current?.picture,
    error: current?.error,
    busy: Boolean(source) && !current,
  }
}
