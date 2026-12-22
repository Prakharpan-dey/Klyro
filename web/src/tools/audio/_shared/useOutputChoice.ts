import { useEffect, useState } from 'react'
import { supportedFormats, type AudioFormat } from '@/ops/audio/encode'
import type { EncodeChoice, OutputChoice } from '@/ops/audio/ops'

/** Format and bitrate for a run; formats this browser cannot write are left out. */
export function useOutputChoice(initial: OutputChoice = 'same') {
  const [format, setFormat] = useState<OutputChoice>(initial)
  const [kbps, setKbps] = useState(192)
  const [available, setAvailable] = useState<AudioFormat[]>(['mp3', 'wav'])

  useEffect(() => {
    let cancelled = false
    supportedFormats().then((found) => !cancelled && setAvailable(found))
    return () => {
      cancelled = true
    }
  }, [])

  const choice: EncodeChoice = { format, kbps }
  return { choice, format, setFormat, kbps, setKbps, available }
}
