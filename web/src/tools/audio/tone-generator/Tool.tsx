import { useEffect, useMemo, useRef, useState } from 'react'
import { PlayIcon, StopIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SliderField } from '@/components/tool/SliderField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { Button } from '@/components/ui/button'
import { useFileJob } from '@/hooks/useFileJob'
import { saveFile } from '@/lib/download'
import { numberIn } from '@/lib/numberIn'
import { saveTake } from '@/ops/audio/ops'
import {
  HIGHEST_TONE,
  keysSeconds,
  LOWEST_TONE,
  makeTone,
  nearestNote,
  readHertz,
  readKeys,
  type Noise,
  type Shape,
  type ToneSettings,
} from '@/ops/audio/tones'
import type { Pcm } from '@/ops/audio/types'
import { meta } from './meta'

const KINDS = [
  { value: 'tone', label: 'Tone' },
  { value: 'sweep', label: 'Sweep' },
  { value: 'noise', label: 'Noise' },
  { value: 'keys', label: 'Phone keys' },
] as const
const SHAPES: { value: Shape; label: string }[] = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'square', label: 'Square' },
  { value: 'saw', label: 'Saw' },
]
const MOST_SECONDS = 300
const MOST_KEYS = 200

/** 0 to 1000 on the slider, spread so that each octave takes the same way. */
const toSlider = (hz: number) => Math.round((Math.log(hz / 20) / Math.log(1000)) * 1000)
const fromSlider = (at: number) => Math.round(20 * 1000 ** (at / 1000))

/** Noise never meets itself where it starts over, so the end is led into the start. */
function blendLoop({ channels, sampleRate }: Pcm, start: number, end: number, over: number) {
  const n = Math.round(over * sampleRate)
  const [from, to] = [start, end].map((at) => Math.round(at * sampleRate) - n)
  for (const channel of channels) {
    for (let i = 0; i < n; i++) {
      const turn = (Math.PI / 2) * (i / n)
      channel[to + i] = channel[to + i] * Math.cos(turn) + channel[from + i] * Math.sin(turn)
    }
  }
}

/** Notes have fractions: middle C is 261.63. */
function HertzField({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <TextField id={id} label={label} value={value} onChange={onChange} />
      {readHertz(value) === undefined && (
        <p role="alert" className="font-sans text-[12px] text-destructive">
          From {LOWEST_TONE} to {HIGHEST_TONE.toLocaleString('en')}, such as 261.63
        </p>
      )}
    </div>
  )
}

interface Playing {
  context: AudioContext
  /** the one that says when it has ended */
  source?: AudioScheduledSourceNode
}

/** A steady tone from the browser itself, which never has to start over. */
function steadyTone(
  context: AudioContext,
  { shape, left, right }: { shape: Shape; left: number; right: number },
  level: number,
) {
  const both = context.createChannelMerger(2)
  const gain = new GainNode(context, { gain: 0 })
  // begun at once it would click
  gain.gain.linearRampToValueAtTime(10 ** (level / 20), context.currentTime + 0.02)
  both.connect(gain).connect(context.destination)
  for (const [ear, frequency] of [left, right].entries()) {
    const tone = new OscillatorNode(context, {
      type: shape === 'saw' ? 'sawtooth' : shape,
      frequency,
    })
    tone.connect(both, 0, ear)
    tone.start()
  }
}

export default function ToneGeneratorTool() {
  const [kind, setKind] = useState<(typeof KINDS)[number]['value']>('tone')
  const [shape, setShape] = useState<Shape>('sine')
  const [left, setLeft] = useState('440')
  const [ears, setEars] = useState(false)
  const [right, setRight] = useState('444')
  const [from, setFrom] = useState('20')
  const [to, setTo] = useState('20000')
  const [even, setEven] = useState(true)
  const [noise, setNoise] = useState<Noise>('white')
  const [keys, setKeys] = useState('12345')
  const [seconds, setSeconds] = useState('10')
  const [level, setLevel] = useState(-20)
  const [on, setOn] = useState(false)
  const [silent, setSilent] = useState(false)
  const playing = useRef<Playing>(undefined)
  const job = useFileJob()

  const length = numberIn(seconds, 1, MOST_SECONDS)
  const dialled = readKeys(keys)
  const settings = useMemo<ToneSettings | undefined>(() => {
    if (kind === 'noise') return { kind, noise }
    if (kind === 'keys') {
      const list = readKeys(keys)
      return list.length && list.length <= MOST_KEYS
        ? { kind, keys, each: 0.12, gap: 0.08 }
        : undefined
    }
    const [a, b] =
      kind === 'tone'
        ? [readHertz(left), ears ? readHertz(right) : readHertz(left)]
        : [readHertz(from), readHertz(to)]
    if (a === undefined || b === undefined) return undefined
    return kind === 'tone'
      ? { kind, shape, left: a, right: b }
      : { kind, shape, from: a, to: b, even }
  }, [kind, noise, keys, left, right, ears, from, to, shape, even])
  const ready = settings && (kind === 'keys' || length !== undefined)

  const stop = () => {
    const now = playing.current
    playing.current = undefined
    if (now) {
      if (now.source) now.source.onended = null
      void now.context.close()
    }
    setOn(false)
  }
  // a tone must not go on after its page is gone
  useEffect(() => () => void playing.current?.context.close(), [])

  const play = async () => {
    stop()
    if (!ready) return
    const context = new AudioContext()
    if (settings.kind === 'tone') {
      steadyTone(context, settings, level)
      playing.current = { context }
      setOn(true)
      await context.resume()
      setSilent(context.state !== 'running')
      return
    }
    // noise goes on until it is stopped; the others have an end
    const endless = kind === 'noise'
    // ends of a tone are soft, which would be heard each time it starts over, so they are left out
    const pcm = makeTone(settings, endless ? 21 : (length ?? 10), level)
    if (kind === 'noise') blendLoop(pcm, 0.5, 20.5, 0.4)
    const buffer = context.createBuffer(pcm.channels.length, pcm.channels[0].length, pcm.sampleRate)
    pcm.channels.forEach((channel, i) =>
      buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, i),
    )
    const source = new AudioBufferSourceNode(context, { buffer, loop: endless })
    if (endless) {
      source.loopStart = 0.5
      source.loopEnd = 20.5
    }
    source.connect(context.destination)
    source.onended = stop
    source.start()
    playing.current = { context, source }
    setOn(true)
    setSilent(false)
    await context.resume()
    if (context.state !== 'running') setSilent(true)
  }
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      // what is heard always belongs to what is shown
      stop()
      set(value)
    }

  const name =
    settings?.kind === 'tone'
      ? `tone-${settings.left}hz`
      : settings?.kind === 'sweep'
        ? `sweep-${settings.from}-${settings.to}hz`
        : settings?.kind === 'noise'
          ? `${settings.noise}-noise`
          : 'phone-keys'
  const save = (format: 'wav' | 'mp3') =>
    job.run(async (progress, signal) => {
      progress(0, 1, 'Making the sound')
      await new Promise((done) => setTimeout(done, 20))
      const made = await saveTake(
        makeTone(settings!, length ?? 10, level),
        name,
        { format, kbps: 192 },
        progress,
        signal,
      )
      saveFile(made[0].file, made[0].file.name)
      return made
    })

  const frequency = (id: string, label: string, value: string, set: (value: string) => void) => {
    const read = readHertz(value)
    return (
      <div className="flex flex-col gap-3">
        <HertzField id={id} label={`${label}, in Hz`} value={value} onChange={change(set)} />
        <SliderField
          label={read ? `Near ${nearestNote(read)}` : label}
          value={toSlider(Math.max(20, read ?? 440))}
          onChange={(at) => change(set)(String(fromSlider(at)))}
          max={1000}
          shown={read ? `${read.toLocaleString('en')} Hz` : '—'}
        />
      </div>
    )
  }

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Make">
            <Segmented label="Make" value={kind} onChange={change(setKind)} options={[...KINDS]} />
          </Field>
          {(kind === 'tone' || kind === 'sweep') && (
            <Field label="Wave">
              <Segmented label="Wave" value={shape} onChange={change(setShape)} options={SHAPES} />
            </Field>
          )}
          {kind === 'tone' && (
            <>
              {frequency('tg-left', ears ? 'Left ear' : 'Frequency', left, setLeft)}
              <SwitchRow
                id="tg-ears"
                label="Another tone in the right ear"
                checked={ears}
                onChange={change(setEars)}
              />
              {ears && frequency('tg-right', 'Right ear', right, setRight)}
            </>
          )}
          {kind === 'sweep' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <HertzField
                  id="tg-from"
                  label="From, in Hz"
                  value={from}
                  onChange={change(setFrom)}
                />
                <HertzField id="tg-to" label="To, in Hz" value={to} onChange={change(setTo)} />
              </div>
              <SwitchRow
                id="tg-even"
                label="Same time for each octave"
                checked={even}
                onChange={change(setEven)}
              />
            </>
          )}
          {kind === 'noise' && (
            <Field label="Colour of the noise">
              <Segmented
                label="Colour of the noise"
                value={noise}
                onChange={change(setNoise)}
                options={[
                  { value: 'white', label: 'White' },
                  { value: 'pink', label: 'Pink' },
                  { value: 'brown', label: 'Brown' },
                ]}
              />
              <p className="font-sans text-[12px] text-faint">
                {noise === 'white'
                  ? 'All frequencies alike, like a radio between stations'
                  : noise === 'pink'
                    ? 'Softer at the top, like steady rain'
                    : 'Deep, like a waterfall far away'}
              </p>
            </Field>
          )}
          {kind === 'keys' && (
            <TextField
              id="tg-keys"
              label="Keys"
              value={keys}
              onChange={change(setKeys)}
              placeholder="0 to 9, * # and A to D; a comma is a pause"
            />
          )}
          <SliderField
            label="Loudness"
            value={level}
            onChange={change(setLevel)}
            min={-60}
            max={0}
            shown={level ? `${level} dB` : 'As loud as it gets'}
          />
          {kind !== 'keys' && (
            <NumberField
              id="tg-seconds"
              label={kind === 'sweep' ? 'Seconds' : 'Seconds in the saved file'}
              value={seconds}
              onChange={change(setSeconds)}
              low={1}
              high={MOST_SECONDS}
            />
          )}
        </>
      }
      footnote="Made in this tab"
      resultLabel="B · Listen and save"
      resultMeta={on ? <span className="text-primary">Playing</span> : undefined}
    >
      <div className="mt-3.5 flex flex-col items-center gap-4 border border-dashed border-line-soft bg-well px-4 py-8">
        <Button
          onClick={on ? stop : () => void play()}
          disabled={!ready}
          variant={on ? 'destructive' : 'default'}
          className="h-auto px-8 py-3 text-[12px] font-semibold tracking-[0.09em]"
        >
          {on ? (
            <StopIcon data-icon="inline-start" weight="fill" />
          ) : (
            <PlayIcon data-icon="inline-start" weight="fill" />
          )}
          {on ? 'STOP' : 'PLAY'}
        </Button>
        <p className="max-w-sm text-center font-sans text-[12px] leading-relaxed text-faint">
          Turn your speakers down first. Very high and very low tones can be loud without seeming
          so.
        </p>
      </div>
      {silent && (
        <Problem>The browser does not let this page play sound. Press play once more.</Problem>
      )}
      {kind === 'keys' && !settings && (
        <Hint>
          {dialled.length > MOST_KEYS
            ? `Up to ${MOST_KEYS} keys at once.`
            : 'Type some keys of a telephone.'}
        </Hint>
      )}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        {(['wav', 'mp3'] as const).map((format) => (
          <Button
            key={format}
            variant="outline"
            size="sm"
            busy={job.status === 'running'}
            disabled={!ready}
            onClick={() => void save(format)}
            className="tracking-[0.1em]"
          >
            SAVE {format.toUpperCase()}
          </Button>
        ))}
        {settings?.kind === 'keys' && (
          <span className="font-sans text-[12px] text-faint">
            {keysSeconds(settings).toFixed(1)} seconds
          </span>
        )}
      </div>
      {job.status === 'error' && <Problem>{job.error}</Problem>}
      {kind === 'tone' && ears && (
        <Hint>
          With headphones, two tones that are only a few hertz apart seem to beat. Through speakers
          they mix in the room instead.
        </Hint>
      )}
      {(kind === 'tone' || kind === 'sweep') && (
        <Hint>
          Few speakers play below 60 Hz, and most adults do not hear above 15,000 Hz. MP3 leaves out
          the highest frequencies, so save as WAV for testing.
        </Hint>
      )}
    </LiveLayout>
  )
}
