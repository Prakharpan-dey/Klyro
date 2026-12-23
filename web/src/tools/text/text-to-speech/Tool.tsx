import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { PlayIcon, StopIcon } from '@phosphor-icons/react'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { VoiceFields } from '@/components/tool/VoiceFields'
import { Button } from '@/components/ui/button'
import { useSpeech } from '@/hooks/useSpeech'
import { speechParts } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { meta } from './meta'

/** Pieces shown; reading goes on past them. */
const SHOWN = 1000

export default function TextToSpeechTool() {
  const [text, setText] = useState('')
  const [reached, setReachedIn] = useState({ text: '', part: 0 })
  const settled = useDeferredValue(text)
  const parts = useMemo(() => speechParts(settled), [settled])
  const speech = useSpeech(settled.slice(0, 2000))
  const { at, stop } = speech
  const speaking = at !== undefined
  // how far it got belongs to the text it was reading
  const setReached = (part: number) => setReachedIn({ text: settled, part })
  const kept = reached.text === settled ? reached.part : 0
  const current = Math.min(at ?? kept, Math.max(0, parts.length - 1))
  const box = useRef<HTMLDivElement>(null)

  // what is being read is no longer what is there
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => stop(), [settled])
  // keeps the words being read in sight, without moving the page itself
  useEffect(() => {
    const mark = box.current?.querySelector<HTMLElement>('[data-now]')
    if (at === undefined || !mark || !box.current) return
    const { offsetTop, offsetHeight } = mark
    const { scrollTop, clientHeight } = box.current
    if (offsetTop < scrollTop || offsetTop + offsetHeight > scrollTop + clientHeight) {
      box.current.scrollTop = offsetTop - clientHeight / 3
    }
  }, [at])

  const play = (from: number) => {
    setReached(from)
    speech.read(parts, from)
  }

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <SourceBox
            label="Text"
            value={text}
            onChange={setText}
            rows={10}
            most={2}
            prose
            placeholder="Type or paste what you want to hear, or open a file"
          />
          <VoiceFields speech={speech} />
        </>
      }
      resultMeta={
        speaking ? (
          <span className="text-primary">
            {(current + 1).toLocaleString('en')} of {parts.length.toLocaleString('en')}
          </span>
        ) : undefined
      }
      footnote="Read by a voice on this device · online voices are never used"
    >
      {!parts.length ? (
        <Hint>Type some text, then press play.</Hint>
      ) : (
        <>
          <div className="mt-3.5 flex gap-2">
            <Button
              onClick={() => play(current)}
              disabled={!speech.voice || speaking}
              className="tracking-[0.1em]"
            >
              <PlayIcon data-icon="inline-start" />
              {current && !speaking ? 'GO ON' : 'PLAY'}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setReached(current)
                stop()
              }}
              disabled={!speaking}
              className="tracking-[0.1em]"
            >
              <StopIcon data-icon="inline-start" />
              STOP
            </Button>
            {current > 0 && !speaking && (
              <Button variant="ghost" onClick={() => setReached(0)} className="tracking-[0.1em]">
                FROM THE START
              </Button>
            )}
          </div>
          <div
            ref={box}
            role="region"
            aria-label="The text, by sentence"
            className="relative mt-3.5 max-h-[420px] overflow-auto border border-line-soft p-2"
          >
            {parts.slice(0, SHOWN).map((part, i) => (
              <button
                key={i}
                type="button"
                disabled={!speech.voice}
                data-now={i === at || undefined}
                aria-current={i === at || undefined}
                onClick={() => play(i)}
                className={cn(
                  'block w-full px-2 py-1 text-left font-sans text-[13px] leading-relaxed outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  i === at
                    ? 'bg-primary/20 text-foreground'
                    : 'text-soft enabled:hover:bg-line-soft/40',
                )}
              >
                {part}
              </button>
            ))}
          </div>
          <p className="mt-2 font-sans text-[12px] text-faint">
            Click a sentence to read on from there.
            {parts.length > SHOWN &&
              ` The first ${SHOWN.toLocaleString('en')} of ${parts.length.toLocaleString('en')} are shown; all are read.`}
          </p>
        </>
      )}
    </LiveLayout>
  )
}
