import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { DownloadSimpleIcon, PlayIcon, StopIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { saveFile } from '@/lib/download'
import { formatDuration } from '@/lib/format'
import { encodeWav } from '@/ops/audio/wav'
import {
  fromMorse,
  isMorse,
  MOST_SECONDS,
  morseSound,
  secondsOf,
  toMorse,
} from '@/ops/text/make/morse'
import { meta } from './meta'

/** Plays the code, and stops when the code changes or the page is left. */
function usePlayer(code: string) {
  const [playing, setPlaying] = useState(false)
  const context = useRef<AudioContext>(undefined)
  const stop = () => {
    void context.current?.close()
    context.current = undefined
    setPlaying(false)
  }
  useEffect(() => stop, [code])

  const play = (pace: number, tone: number) => {
    stop()
    const { channels, sampleRate } = morseSound(code, { pace, tone })
    const own = new AudioContext()
    context.current = own
    const buffer = own.createBuffer(1, channels[0].length, sampleRate)
    buffer.copyToChannel(channels[0] as Float32Array<ArrayBuffer>, 0)
    const source = own.createBufferSource()
    source.buffer = buffer
    source.connect(own.destination)
    source.onended = () => {
      if (context.current === own) stop()
    }
    source.start()
    setPlaying(true)
  }
  return { playing, play, stop }
}

export default function MorseCodeTool() {
  const [way, setWay] = useState<'code' | 'text'>('code')
  const [text, setText] = useState('SOS')
  const [pace, setPace] = useState(15)
  const [tone, setTone] = useState(600)
  const settled = useDeferredValue(text)
  const back = way === 'text'
  const made = useMemo(() => (back ? fromMorse : toMorse)(settled), [back, settled])
  const code = back ? toMorse(made.text).text : made.text
  const seconds = useMemo(() => secondsOf(code, pace), [code, pace])
  const player = usePlayer(code)
  const long = seconds > MOST_SECONDS
  const { unknown } = made
  const some = unknown.slice(0, 8).join(' ') + (unknown.length > 8 ? ' …' : '')

  const change = (set: (value: number) => void) => (value: number[]) => {
    if (player.playing) player.stop()
    set(value[0])
  }

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Turn">
            <Segmented
              label="Turn"
              value={way}
              onChange={(next) => {
                // what came out goes in, so that the two ways can be tried on one text
                if (made.text && !unknown.length) setText(made.text)
                setWay(next)
              }}
              options={[
                { value: 'code', label: 'Text → Morse' },
                { value: 'text', label: 'Morse → text' },
              ]}
            />
          </Field>
          <SourceBox
            label={back ? 'Morse code' : 'Text'}
            value={text}
            onChange={setText}
            rows={5}
            most={1}
            prose
            placeholder={back ? '... --- ...' : 'SOS'}
          />
          {!back && isMorse(settled) && settled.trim().length > 3 && (
            <p role="status" className="font-sans text-[12px] text-egress">
              This looks like Morse code already.{' '}
              <button type="button" onClick={() => setWay('text')} className="underline">
                Turn it into text
              </button>
            </p>
          )}
          <Field label="Speed" aside={`${pace} words a minute`}>
            <Slider
              min={5}
              max={40}
              step={1}
              value={[pace]}
              onValueChange={change(setPace)}
              aria-label="Speed"
            />
          </Field>
          <Field label="Pitch" aside={`${tone} Hz`}>
            <Slider
              min={300}
              max={1200}
              step={10}
              value={[tone]}
              onValueChange={change(setTone)}
              aria-label="Pitch"
            />
          </Field>
        </>
      }
      footnote="Made in this tab"
    >
      {!settled.trim() ? (
        <Hint>{back ? 'Type dots and dashes, with / between words.' : 'Type some text.'}</Hint>
      ) : (
        <>
          {made.text.trim() ? (
            <LiveText
              text={made.text}
              label={back ? 'the text' : 'the Morse code'}
              name={back ? 'text.txt' : 'morse.txt'}
              prose
            />
          ) : (
            <Hint>None of it can be written in Morse code.</Hint>
          )}
          {unknown.length > 0 && (
            <Notes
              notes={[
                back
                  ? `Not a letter in Morse code, shown as \uFFFD: ${some}`
                  : `Left out, as Morse code has no sign for it: ${some}`,
              ]}
            />
          )}
          {code.trim() && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => (player.playing ? player.stop() : player.play(pace, tone))}
                disabled={long}
                className="tracking-[0.1em]"
              >
                {player.playing ? (
                  <StopIcon data-icon="inline-start" />
                ) : (
                  <PlayIcon data-icon="inline-start" />
                )}
                {player.playing ? 'STOP' : 'PLAY'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={long}
                onClick={() =>
                  saveFile(
                    new Blob([encodeWav(morseSound(code, { pace, tone }))], { type: 'audio/wav' }),
                    'morse.wav',
                  )
                }
                className="tracking-[0.1em]"
              >
                <DownloadSimpleIcon data-icon="inline-start" />
                SAVE AS WAV
              </Button>
              <span className="readout text-[10px] text-faint normal-case">
                {long ? 'Too long to play: over ten minutes' : formatDuration(seconds)}
              </span>
            </div>
          )}
        </>
      )}
    </LiveLayout>
  )
}
