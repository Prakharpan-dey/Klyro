import { useEffect, useState } from 'react'
import { decodeAudio } from '@/ops/audio/decode'
import type { Pcm } from '@/ops/audio/types'

export interface DecodedState {
  pcm?: Pcm
  error?: string
  loading: boolean
}

/** The staged file, decoded once and shared with the run that follows. */
export function useDecodedAudio(file: File | undefined): DecodedState {
  const [state, setState] = useState<{ for?: File; pcm?: Pcm; error?: string }>({})

  useEffect(() => {
    if (!file) return
    let cancelled = false
    decodeAudio(file)
      .then((pcm) => !cancelled && setState({ for: file, pcm }))
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({
            for: file,
            error: err instanceof Error ? err.message : 'This file could not be read as audio',
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [file])

  const current = state.for === file ? state : {}
  return {
    pcm: current.pcm,
    error: current.error,
    loading: Boolean(file) && !current.pcm && !current.error,
  }
}
