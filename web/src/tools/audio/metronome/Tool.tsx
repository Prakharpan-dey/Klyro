import { useCallback, useEffect, useRef, useState } from 'react'
import { HandTapIcon, MinusIcon, PlayIcon, PlusIcon, StopIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { SliderField } from '@/components/tool/SliderField'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  FASTEST,
  goOn,
  SLOWEST,
  tapSpeed,
  tempoName,
  ticksBetween,
  type BeatPlan,
  type BeatSound,
  type Given,
  type Tick,
} from '@/ops/audio/beat'
import { meta } from './meta'

const NEXT: Record<BeatSound, BeatSound> = { strong: 'plain', plain: 'off', off: 'strong' }
const SAYS: Record<BeatSound, string> = { strong: 'strong', plain: 'plain', off: 'silent' }
const HEIGHT: Record<BeatSound, string> = { strong: '100%', plain: '55%', off: '12%' }

/** Seconds that clicks are handed over ahead of time. */
const AHEAD = 0.15
/** Tabs in the background are only woken about once a second. */
const AHEAD_HIDDEN = 2.5

interface Running {
  context: AudioContext
  out: GainNode
  /** on the clock of the sound card, when this plan began */
  began: number
  /** seconds since then that have been handed over */
  given: number
  plan: BeatPlan
  /** beats that are handed over, the last ones heard among them */
  beats: Given[]
  shown: Given[]
  clicks: Map<OscillatorNode, number>
}

function click(running: Running, sound: Tick['sound'], at: number) {
  if (sound === 'off') return
  const { context, out, clicks } = running
  const tone = new OscillatorNode(context, {
    frequency: sound === 'strong' ? 1600 : sound === 'plain' ? 1000 : 750,
  })
  const loud = sound === 'strong' ? 1 : sound === 'plain' ? 0.6 : 0.25
  const shape = new GainNode(context, { gain: 0 })
  shape.gain.setValueAtTime(0, at)
  shape.gain.linearRampToValueAtTime(loud, at + 0.001)
  shape.gain.exponentialRampToValueAtTime(0.001, at + 0.05)
  tone.connect(shape).connect(out)
  tone.start(at)
  tone.stop(at + 0.06)
  clicks.set(tone, at)
  tone.onended = () => clicks.delete(tone)
}

export default function MetronomeTool() {
  const [bpm, setBpm] = useState(100)
  const [beats, setBeats] = useState<BeatSound[]>(['strong', 'plain', 'plain', 'plain'])
  const [parts, setParts] = useState(1)
  const [volume, setVolume] = useState(70)
  const [on, setOn] = useState(false)
  const [beat, setBeat] = useState(-1)
  const [silent, setSilent] = useState(false)
  const running = useRef<Running>(undefined)
  const taps = useRef<number[]>([])
  const starting = useRef(false)

  /** Hands over the clicks of the next moment. */
  const give = useCallback(() => {
    const now = running.current
    if (!now) return
    const until = now.context.currentTime - now.began + (document.hidden ? AHEAD_HIDDEN : AHEAD)
    if (until <= now.given) return
    for (const { at, beat: which, sound } of ticksBetween(now.plan, now.given, until)) {
      click(now, sound, now.began + at)
      if (sound === 'between') continue
      const beat = { at: now.began + at, beat: which }
      now.shown.push(beat)
      now.beats = [...now.beats.slice(-40), beat]
    }
    now.given = until
  }, [])

  const stop = useCallback(() => {
    void running.current?.context.close()
    running.current = undefined
    setOn(false)
    setBeat(-1)
  }, [])
  useEffect(() => () => void running.current?.context.close(), [])

  useEffect(() => {
    if (!on) return
    const timer = setInterval(give, 40)
    document.addEventListener('visibilitychange', give)
    let frame = requestAnimationFrame(function look() {
      const now = running.current
      if (now) {
        // what is seen goes with what is heard and not with what was handed over
        const time = now.context.currentTime - (now.context.outputLatency || 0)
        let latest: number | undefined
        while (now.shown.length && now.shown[0].at <= time) latest = now.shown.shift()!.beat
        if (latest !== undefined) setBeat(latest)
      }
      frame = requestAnimationFrame(look)
    })
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', give)
      cancelAnimationFrame(frame)
    }
  }, [on, give])

  // a change is heard at once: what was handed over and not yet played is taken back
  useEffect(() => {
    const now = running.current
    if (!now) return
    // what is about to sound stays; a beat taken back that late could not be given again
    const time = now.context.currentTime + 0.03
    for (const [tone, at] of now.clicks) {
      if (at < time) continue
      tone.disconnect()
      now.clicks.delete(tone)
    }
    now.shown = now.shown.filter(({ at }) => at < time)
    now.beats = now.beats.filter(({ at }) => at < time)
    now.plan = { bpm, beats, parts }
    const { began, from } = goOn(now.beats.at(-1), now.plan, time)
    now.began = began
    now.given = from
    give()
  }, [bpm, beats, parts, give])
  useEffect(() => {
    if (running.current) running.current.out.gain.value = (volume / 100) ** 2
  }, [volume])

  const start = async () => {
    if (starting.current || running.current) return
    starting.current = true
    const context = new AudioContext({ latencyHint: 'interactive' })
    const out = new GainNode(context, { gain: (volume / 100) ** 2 })
    out.connect(context.destination)
    await context.resume()
    setSilent(context.state !== 'running')
    running.current = {
      context,
      out,
      began: context.currentTime + 0.1,
      given: 0,
      plan: { bpm, beats, parts },
      beats: [],
      shown: [],
      clicks: new Map(),
    }
    starting.current = false
    setOn(true)
    give()
  }
  const tap = () => {
    taps.current = [...taps.current.slice(-12), performance.now()]
    const speed = tapSpeed(taps.current)
    if (speed) setBpm(speed)
  }
  const set = (value: number) => setBpm(Math.min(FASTEST, Math.max(SLOWEST, value)))

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <SliderField
            label="Beats a minute"
            value={bpm}
            onChange={setBpm}
            min={SLOWEST}
            max={FASTEST}
          />
          <SliderField
            label="Beats in a bar"
            value={beats.length}
            onChange={(count) =>
              setBeats(Array.from({ length: count }, (_, i) => beats[i] ?? 'plain'))
            }
            min={1}
            max={12}
          />
          <Field label="Split each beat into">
            <Segmented
              label="Split each beat into"
              value={String(parts)}
              onChange={(value) => setParts(Number(value))}
              options={[
                { value: '1', label: 'One' },
                { value: '2', label: 'Two' },
                { value: '3', label: 'Three' },
                { value: '4', label: 'Four' },
              ]}
            />
          </Field>
          <SliderField label="Loudness" value={volume} onChange={setVolume} max={100} unit="%" />
        </>
      }
      footnote="Made in this tab"
      resultLabel="B · The beat"
      resultMeta={<span className="text-dim">{tempoName(bpm)}</span>}
    >
      <div className="mt-3.5 flex flex-col items-center gap-5 border border-line-soft bg-well px-4 py-6">
        <div className="flex items-center gap-4">
          <Button
            variant="outline"
            size="icon"
            aria-label="One beat a minute slower"
            onClick={() => set(bpm - 1)}
          >
            <MinusIcon />
          </Button>
          <p className="w-32 text-center font-display text-6xl text-foreground tabular-nums">
            {bpm}
          </p>
          <Button
            variant="outline"
            size="icon"
            aria-label="One beat a minute faster"
            onClick={() => set(bpm + 1)}
          >
            <PlusIcon />
          </Button>
        </div>
        <div
          className="flex h-20 w-full max-w-md items-end gap-1.5"
          role="group"
          aria-label="The beats of a bar"
        >
          {beats.map((sound, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setBeats(beats.map((each, k) => (k === i ? NEXT[each] : each)))}
              aria-label={`Beat ${i + 1}, ${SAYS[sound]}. Press to change it`}
              className="flex h-full flex-1 items-end outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className={cn(
                  'block w-full border',
                  beat === i
                    ? 'border-foreground bg-foreground'
                    : sound === 'strong'
                      ? 'border-primary bg-primary/60'
                      : 'border-line-strong bg-primary/20',
                )}
                style={{ height: HEIGHT[sound] }}
              />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Button
            onClick={on ? stop : () => void start()}
            variant={on ? 'destructive' : 'default'}
            className="h-auto px-8 py-3 text-[11.5px] font-semibold tracking-[0.12em]"
          >
            {on ? (
              <StopIcon data-icon="inline-start" weight="fill" />
            ) : (
              <PlayIcon data-icon="inline-start" weight="fill" />
            )}
            {on ? 'STOP' : 'START'}
          </Button>
          <Button
            variant="outline"
            // at the moment the finger lands and not when it leaves
            onPointerDown={tap}
            onKeyDown={(event) => {
              if (event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return
              event.preventDefault()
              tap()
            }}
            className="h-auto touch-manipulation px-8 py-3 text-[11.5px] font-semibold tracking-[0.12em]"
          >
            <HandTapIcon data-icon="inline-start" />
            TAP
          </Button>
        </div>
      </div>
      {silent && (
        <Problem>The browser does not let this page play sound. Press start once more.</Problem>
      )}
      <Hint>
        Press a bar to make that beat strong, plain or silent. Tap a few times to set the speed of a
        song.
      </Hint>
    </LiveLayout>
  )
}
