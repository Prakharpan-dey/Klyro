import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { MicrophoneIcon, StopIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Panel, ReadoutRow } from '@/components/console/Panel'
import { ResultList } from '@/components/tool/ResultList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { useFileJob } from '@/lib/useFileJob'
import { useToolSeo } from '@/lib/useToolSeo'
import { decodeAudio } from '@/ops/audio/decode'
import { slice } from '@/ops/audio/edit'
import { saveTake } from '@/ops/audio/ops'
import { meterFraction, micErrorMessage, pickRecordingType, rmsDb } from '@/ops/audio/recorder'
import { durationOf, formatStamp, type Pcm } from '@/ops/audio/types'
import { cn } from '@/lib/utils'
import { OutputFields } from '../audio-trim/OutputFields'
import { useOutputChoice } from '../audio-trim/useOutputChoice'
import { Waveform } from '../audio-trim/Waveform'
import { meta } from './meta'

/**
 * Records from the microphone, then hands the take to the same trim handles
 * and encoders as the file tools. The microphone is opened when you press
 * record and released the moment you stop, or leave the page.
 */

type Status = 'idle' | 'asking' | 'recording' | 'reading' | 'ready' | 'error'

/** A take this long is about 1 GB decoded; the recorder stops itself there. */
const MAX_TAKE_SECONDS = 60 * 60

interface Live {
  stream: MediaStream
  recorder: MediaRecorder
  context: AudioContext
  frame: number
  timer: ReturnType<typeof setInterval>
}

export default function VoiceRecorderTool() {
  const about = useToolSeo(meta.slug)?.about
  const job = useFileJob()
  const output = useOutputChoice('wav')
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState<string>()
  const [level, setLevel] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [take, setTake] = useState<{ blob: Blob; pcm: Pcm }>()
  const [range, setRange] = useState<[number, number]>([0, 0])
  const [name, setName] = useState('voice-note')
  const live = useRef<Live | null>(null)
  const player = useRef<HTMLAudioElement>(null)

  /** Closes the microphone and the meter; safe to call twice. */
  const release = useCallback(() => {
    const current = live.current
    if (!current) return
    live.current = null
    cancelAnimationFrame(current.frame)
    clearInterval(current.timer)
    for (const track of current.stream.getTracks()) track.stop()
    void current.context.close().catch(() => {})
  }, [])

  // leaving the page mid-take must not leave the microphone light on
  useEffect(
    () => () => {
      const current = live.current
      if (current && current.recorder.state !== 'inactive') {
        current.recorder.onstop = null
        current.recorder.stop()
      }
      release()
    },
    [release],
  )

  const stop = useCallback(() => {
    const current = live.current
    if (current && current.recorder.state !== 'inactive') current.recorder.stop()
  }, [])

  const record = async () => {
    setError(undefined)
    job.reset()
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatus('error')
      setError(micErrorMessage(Object.assign(new Error('unsupported'), { name: 'Unsupported' })))
      return
    }
    setStatus('asking')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      })
    } catch (err) {
      setStatus('error')
      setError(micErrorMessage(err))
      return
    }

    const type = pickRecordingType((t) => MediaRecorder.isTypeSupported(t))
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }

    const context = new AudioContext()
    const analyser = context.createAnalyser()
    analyser.fftSize = 2048
    context.createMediaStreamSource(stream).connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    const started = performance.now()

    const meter = () => {
      analyser.getFloatTimeDomainData(samples)
      setLevel(meterFraction(rmsDb(samples)))
      if (live.current) live.current.frame = requestAnimationFrame(meter)
    }

    recorder.onstop = async () => {
      release()
      setLevel(0)
      setStatus('reading')
      const blob = new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' })
      const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
      try {
        if (!blob.size) throw new Error('The microphone sent no sound. Check it is not muted.')
        const pcm = await decodeAudio(new File([blob], `take.${ext}`, { type: blob.type }))
        setTake({ blob, pcm })
        setRange([0, durationOf(pcm)])
        setStatus('ready')
      } catch (err) {
        setStatus('error')
        setError(err instanceof Error ? err.message : 'The recording could not be read back.')
      }
    }

    live.current = {
      stream,
      recorder,
      context,
      frame: requestAnimationFrame(meter),
      timer: setInterval(() => {
        const seconds = (performance.now() - started) / 1000
        setElapsed(seconds)
        if (seconds >= MAX_TAKE_SECONDS) stop()
      }, 100),
    }
    setTake(undefined)
    setElapsed(0)
    recorder.start(1000)
    setStatus('recording')
  }

  const url = useMemo(() => (take ? URL.createObjectURL(take.blob) : undefined), [take])
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  const duration = take ? durationOf(take.pcm) : 0
  const [start, end] = range
  const trimmed = duration > 0 && (start > 0.05 || end < duration - 0.05)
  const format = output.format === 'same' ? 'wav' : output.format
  const fileName = name.trim().replace(/\.(wav|mp3)$/i, '') || 'voice-note'

  const save = () => {
    if (!take) return
    const pcm = trimmed ? slice(take.pcm, start, end) : take.pcm
    void job.run((progress, signal) =>
      saveTake(pcm, fileName, { format, kbps: output.kbps }, progress, signal),
    )
  }

  const recording = status === 'recording'
  const busy = status === 'asking' || status === 'reading'

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2 border-l border-line pl-5">
        <Link to="/console" className="readout text-[10px] text-dim hover:text-foreground">
          ← All tools
        </Link>
        <span className="bg-primary px-[7px] py-1 text-[10px] leading-none font-semibold text-primary-foreground">
          {meta.code}
        </span>
        <h1 className="font-sans text-[26px] leading-tight font-medium tracking-[-0.025em] text-foreground">
          {meta.title}
        </h1>
        <p className="w-full font-sans text-sm text-soft">{meta.summary}</p>
      </div>

      <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel
          label="A · Microphone"
          className="flex flex-col self-stretch"
          meta={
            recording ? (
              <span className="text-destructive">● Recording</span>
            ) : status === 'asking' ? (
              <span className="text-primary">Waiting for permission</span>
            ) : status === 'error' ? (
              <span className="text-destructive">Not recording</span>
            ) : (
              <span className="text-dim">Closed</span>
            )
          }
        >
          <div className="mt-3.5 flex flex-1 flex-col items-center justify-center gap-4 border border-dashed border-line-soft bg-well px-4 py-8">
            <div
              className={cn(
                'font-mono text-[40px] leading-none tabular-nums',
                recording ? 'text-foreground' : 'text-dim',
              )}
              aria-live="off"
            >
              {formatStamp(recording ? elapsed : duration)}
            </div>
            <div className="w-full max-w-sm">
              <div
                className="h-2 w-full bg-line-soft"
                role="meter"
                aria-label="Input level"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(level * 100)}
              >
                <div
                  className={cn(
                    'h-full transition-[width] duration-75',
                    level > 0.92 ? 'bg-destructive' : level > 0.75 ? 'bg-egress' : 'bg-local',
                  )}
                  style={{ width: `${level * 100}%` }}
                />
              </div>
              <div className="mt-1 flex justify-between readout text-[9px] text-faint">
                <span>−60 dB</span>
                <span>0 dB</span>
              </div>
            </div>
            {recording ? (
              <Button
                onClick={stop}
                variant="destructive"
                className="h-auto px-6 py-3 text-[11.5px] font-semibold tracking-[0.12em]"
              >
                <StopIcon data-icon="inline-start" weight="fill" />
                STOP
              </Button>
            ) : (
              <Button
                onClick={() => void record()}
                disabled={busy || job.status === 'running'}
                className="h-auto px-6 py-3 text-[11.5px] font-semibold tracking-[0.12em]"
              >
                <MicrophoneIcon data-icon="inline-start" weight="fill" />
                {status === 'asking'
                  ? 'ASKING…'
                  : status === 'reading'
                    ? 'READING…'
                    : take
                      ? 'RECORD AGAIN'
                      : 'RECORD'}
              </Button>
            )}
            {error && (
              <p role="alert" className="max-w-sm text-center text-sm text-destructive">
                {error}
              </p>
            )}
            <p className="max-w-sm text-center font-sans text-[12px] leading-relaxed text-faint">
              {recording
                ? 'Keep the bar out of the red: that is where the sound distorts.'
                : 'Your browser asks before the microphone opens. It closes as soon as you stop.'}
            </p>
          </div>
        </Panel>

        <Panel label="B · Settings" className="flex flex-col gap-5 self-stretch">
          <div className="flex flex-col gap-5">
            <Field label="File name" htmlFor="take-name" aside={`.${format}`}>
              <Input
                id="take-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 text-sm"
              />
            </Field>
            <OutputFields output={output} allowSame={false} only={['wav', 'mp3']} />
          </div>
          {about && (
            <p className="max-w-[62ch] font-sans text-[12.5px] leading-relaxed text-faint">
              {about}
            </p>
          )}
          <div className="mt-auto flex flex-col gap-3">
            <div className="readout text-[10px] leading-relaxed text-local">
              {take
                ? trimmed
                  ? `Saving ${formatStamp(end - start)}, from ${formatStamp(start)} to ${formatStamp(end)}`
                  : `Saving the whole take, ${formatStamp(duration)}`
                : 'Record something first'}
            </div>
            <Button
              onClick={save}
              disabled={!take || recording || job.status === 'running' || end - start < 0.1}
              className="h-auto py-3 text-[11.5px] font-semibold tracking-[0.12em]"
            >
              {job.status === 'running' ? 'RUNNING…' : 'SAVE'}
            </Button>
          </div>
        </Panel>
      </div>

      <Panel
        label="C · Take"
        tone="deep"
        meta={
          take ? (
            <span className="text-local">{formatStamp(duration)} recorded</span>
          ) : (
            <span className="text-dim">Nothing yet</span>
          )
        }
      >
        {take && url ? (
          <div className="mt-3.5 grid grid-cols-1 items-start gap-3.5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-2 border border-line-soft bg-well p-2">
              <Waveform
                pcm={take.pcm}
                height={120}
                selection={range}
                onSelectionChange={setRange}
              />
              <audio ref={player} src={url} controls preload="metadata" className="w-full" />
            </div>
            <div className="readout text-faint">
              <ReadoutRow label="Length" value={formatStamp(duration)} />
              <ReadoutRow label="Rate" value={`${(take.pcm.sampleRate / 1000).toFixed(1)} kHz`} />
              <ReadoutRow label="Keep" value={`${formatStamp(start)} – ${formatStamp(end)}`} />
              <p className="mt-3 font-sans text-[12.5px] leading-relaxed text-soft normal-case">
                Drag the handles to trim the start and end before saving.
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-3.5 font-sans text-[12.5px] text-faint">
            The take appears here when you stop, ready to play back and trim.
          </p>
        )}
      </Panel>

      <Panel
        label="D · Output"
        tone="deep"
        meta={
          job.status === 'done' ? (
            <span className="text-local">Done · local</span>
          ) : job.status === 'running' ? (
            <span className="text-primary">Running</span>
          ) : job.status === 'error' ? (
            <span className="text-destructive">Error</span>
          ) : (
            <span className="text-dim">Idle</span>
          )
        }
      >
        {job.status === 'running' && (
          <Progress
            value={job.total ? Math.min(100, (job.done / job.total) * 100) : 0}
            className="mt-4 h-1.5 bg-line-soft"
          />
        )}
        {job.status === 'error' && <p className="mt-3 text-sm text-destructive">{job.error}</p>}
        {job.status === 'idle' && (
          <p className="mt-3.5 font-sans text-[12.5px] text-faint">
            The saved file appears here. Nothing leaves this tab until you press save on it.
          </p>
        )}
        {job.status === 'done' && (
          <ResultList
            results={job.results}
            zipName="klyro-voice-recorder.zip"
            compareSizes={false}
          />
        )}
      </Panel>
    </div>
  )
}
