import { useEffect, useMemo, useRef, useState } from 'react'
import { createReader, deviceVoices, scriptLanguage } from '@/lib/speech'

const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : undefined)

/** Reading aloud with a voice on this device. `sample` helps to pick one that fits. */
export function useSpeech(sample: string) {
  const [all, setAll] = useState<SpeechSynthesisVoice[]>(() => synth()?.getVoices() ?? [])
  const [chosen, setChosen] = useState<string>()
  const [rate, setRateNow] = useState(1)
  const [at, setAt] = useState<number>()
  const [problem, setProblem] = useState<string>()
  const parts = useRef<string[]>([])
  const reader = useRef<ReturnType<typeof createReader<SpeechSynthesisUtterance>>>(undefined)

  useEffect(() => {
    const speech = synth()
    if (!speech) return
    // browsers fill the list a moment after the page asks for it
    const refresh = () => setAll(speech.getVoices())
    refresh()
    speech.addEventListener?.('voiceschanged', refresh)
    return () => speech.removeEventListener?.('voiceschanged', refresh)
  }, [])
  useEffect(() => () => reader.current?.stop(), [])

  const wanted = useMemo(() => scriptLanguage(sample), [sample])
  const voices = useMemo(() => deviceVoices(all, wanted ?? navigator.language), [all, wanted])
  // a voice picked by hand stays until it is gone
  const voice = voices.find((each) => each.voiceURI === chosen) ?? voices[0]
  const fits = !wanted || voice?.lang.toLowerCase().startsWith(wanted)

  const start = (from: number, how = { voice, rate }) => {
    const speech = synth()
    if (!speech || !how.voice) return
    reader.current ??= createReader(speech, (text) => new SpeechSynthesisUtterance(text))
    setProblem(undefined)
    reader.current.read(parts.current, from, how, {
      part: setAt,
      end: (wrong) => {
        setAt(undefined)
        setProblem(wrong)
      },
    })
  }

  return {
    supported: Boolean(synth()),
    voices,
    voice,
    /** the text is in a language that no voice here speaks */
    lacks: voice && !fits ? wanted : undefined,
    rate,
    /** the part being read; nothing while it is quiet */
    at,
    problem,
    read: (text: string[], from = 0) => {
      parts.current = text
      start(from)
    },
    stop: () => {
      reader.current?.stop()
      setAt(undefined)
    },
    setVoice: (uri: string) => {
      setChosen(uri)
      const next = voices.find((each) => each.voiceURI === uri)
      if (at !== undefined && next) start(at, { voice: next, rate })
    },
    setRate: (value: number) => {
      setRateNow(value)
      // the browser takes a new speed only with the next piece, so this one starts again
      if (at !== undefined && voice) start(at, { voice, rate: value })
    },
  }
}

export type Speech = ReturnType<typeof useSpeech>
