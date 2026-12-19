import { useEffect, useState } from 'react'
import { thumbnails } from '@/ops/video/extras'

/** How many previews to decode; past this the plan is shown as a count. */
const SHOWN = 12

function label(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${(seconds - minutes * 60).toFixed(1).padStart(4, '0')}`
}

/**
 * Small previews of the frames that will be saved. Decoding them is not free,
 * so it waits for typing to settle and drops any work the next plan replaces.
 */
export function FrameStrip({ file, times }: { file: File; times: number[] }) {
  const shown = times.slice(0, SHOWN)
  const key = shown.join(',')
  const [thumbs, setThumbs] = useState<{
    key: string
    file: File
    items: { time: number; url: string }[]
  }>()

  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    let made: { url: string }[] = []
    const timer = setTimeout(() => {
      thumbnails(file, key.split(',').map(Number), 160, controller.signal)
        .then((items) => {
          made = items
          if (!controller.signal.aborted) setThumbs({ key, file, items })
          else items.forEach((item) => URL.revokeObjectURL(item.url))
        })
        .catch(() => undefined)
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
      made.forEach((item) => URL.revokeObjectURL(item.url))
    }
  }, [file, key])

  const current = thumbs?.key === key && thumbs.file === file ? thumbs.items : undefined
  if (!times.length) return null

  return (
    <div className="mt-3">
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {shown.map((time) => {
          const thumb = current?.find((item) => item.time === time)
          return (
            <figure key={time} className="border border-line-soft bg-well">
              {thumb ? (
                <img src={thumb.url} alt={`Frame at ${label(time)}`} className="block w-full" />
              ) : (
                <div className="aspect-video w-full animate-pulse bg-raised" />
              )}
              <figcaption className="readout px-1 py-0.5 text-[10px] text-faint">
                {label(time)}
              </figcaption>
            </figure>
          )
        })}
      </div>
      {times.length > SHOWN && (
        <p className="mt-1.5 readout text-[10px] text-faint">
          and {times.length - SHOWN} more after these
        </p>
      )}
    </div>
  )
}
