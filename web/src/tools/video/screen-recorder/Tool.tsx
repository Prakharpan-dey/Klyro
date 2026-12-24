import { useCallback, useEffect, useRef, useState } from 'react'
import { CameraIcon, PauseIcon, RecordIcon, StopIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem } from '@/components/tool/LiveText'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { Button } from '@/components/ui/button'
import { captureFor } from '@/lib/capture'
import { saveFile } from '@/lib/download'
import { formatBytes, formatDuration } from '@/lib/format'
import {
  finishRecording,
  pickVideoType,
  recordingName,
  recordProblem,
  type RecordFrom,
} from '@/ops/video/record'
import { safeName } from '@/ops/files/rename'
import { meta } from './meta'
import { changeTake, dropTake, keepTake, useTakes, type Take } from './takes'

type Status = 'idle' | 'asking' | 'ready' | 'recording' | 'paused' | 'finishing' | 'done'

interface Live {
  /** everything that has to be let go */
  streams: MediaStream[]
  context?: AudioContext
  /** what is shown and recorded */
  shown: MediaStream
  recorder?: MediaRecorder
}

/** One recording or photo, to look at, name and save. */
function TakeCard({
  take,
  onChange,
  onDrop,
}: {
  take: Take
  onChange: (value: Partial<Take>) => void
  onDrop: () => void
}) {
  const file = `${safeName(take.name || 'recording')}.${take.ending}`
  return (
    <div className="mt-5 border-t border-line-soft pt-4">
      {take.photo ? (
        <img
          src={take.url}
          alt="The photo that was taken"
          className="max-h-[420px] max-w-full border border-line-soft"
        />
      ) : (
        <video
          src={take.url}
          controls
          playsInline
          aria-label={take.name}
          className="max-h-[420px] w-full border border-line-soft bg-black"
        />
      )}
      <div className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <TextField
          id={`sr-name-${take.id}`}
          label="File name"
          value={take.name}
          onChange={(name) => onChange({ name })}
          aside={[
            `.${take.ending}`,
            take.seconds && formatDuration(take.seconds),
            formatBytes(take.blob.size),
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <Button
          onClick={() => {
            saveFile(take.blob, file)
            onChange({ saved: true })
          }}
          className="h-10 tracking-[0.12em]"
        >
          SAVE
        </Button>
        <Button variant="outline" onClick={onDrop} className="h-10 tracking-[0.12em]">
          THROW AWAY
        </Button>
      </div>
      {take.ending === 'webm' && (
        <Hint>
          This browser records as WebM, which some programs do not open. Convert Video turns it into
          MP4.
        </Hint>
      )}
    </div>
  )
}

const unsupported = () => Object.assign(new Error('unsupported'), { name: 'Unsupported' })
/** Browsers hand over what they have this often, so a crash loses little. */
const EVERY_MS = 1000
/** From here on it can be too much for the memory of a tab. */
const MANY_BYTES = 1.5 * 1024 ** 3

export default function ScreenRecorderTool() {
  const [from, setFrom] = useState<RecordFrom>('screen')
  const [mic, setMic] = useState(true)
  const [sound, setSound] = useState(true)
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [camera, setCamera] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState<string>()
  const [notes, setNotes] = useState<string[]>([])
  const [elapsed, setElapsed] = useState(0)
  const [size, setSize] = useState(0)
  const takes = useTakes()
  const [asks] = useState(() => ({
    screen: captureFor((wanted) => navigator.mediaDevices.getDisplayMedia(wanted)),
    camera: captureFor((wanted) => navigator.mediaDevices.getUserMedia(wanted)),
    mic: captureFor((wanted) => navigator.mediaDevices.getUserMedia(wanted)),
  }))
  const live = useRef<Live>(undefined)
  const video = useRef<HTMLVideoElement>(null)
  const [view, setView] = useState<MediaStream>()

  /** Lets the camera, the microphone and the screen go. Safe to call twice. */
  const release = useCallback(() => {
    const now = live.current
    live.current = undefined
    setView(undefined)
    if (!now) return
    for (const stream of now.streams) for (const track of stream.getTracks()) track.stop()
    void now.context?.close().catch(() => {})
  }, [])

  // leaving the page must not leave a light on
  useEffect(
    () => () => {
      for (const each of Object.values(asks)) each.leave()
      const now = live.current
      // a recording ends here and is kept with the others
      if (now?.recorder && now.recorder.state !== 'inactive') now.recorder.stop()
      release()
    },
    [asks, release],
  )
  useEffect(() => {
    if (video.current) video.current.srcObject = view ?? null
  }, [view])
  // what is being recorded would be lost with the tab; what is finished warns by itself
  const unsaved = status === 'recording' || status === 'paused' || status === 'finishing'
  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [unsaved])

  const stop = useCallback(() => {
    const now = live.current
    if (now?.recorder && now.recorder.state !== 'inactive') now.recorder.stop()
    else {
      release()
      setStatus('idle')
    }
  }, [release])

  const refuse = (err: unknown) => {
    release()
    setStatus('idle')
    setError(recordProblem(err, from))
  }

  /** Opens what is wanted. Nothing when the page is gone or something else was asked for since. */
  const open = async (): Promise<Live | undefined> => {
    release()
    setError(undefined)
    setNotes([])
    setStatus('asking')
    const devices = navigator.mediaDevices
    if (!devices || typeof MediaRecorder === 'undefined') throw unsupported()
    const said: string[] = []
    let main: MediaStream | undefined
    if (from === 'screen') {
      if (!devices.getDisplayMedia) throw unsupported()
      main = await asks.screen.open({ video: { frameRate: { ideal: 30 } }, audio: sound })
      if (main && sound && !main.getAudioTracks().length) {
        said.push(
          'The sound of the computer is not in it. Chrome and Edge offer it when you share a tab, and on Windows with the whole screen.',
        )
      }
    } else {
      main = await asks.camera.open({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          ...(camera ? { deviceId: { exact: camera } } : { facingMode: 'user' }),
        },
        audio: mic ? { echoCancellation: true, noiseSuppression: true } : false,
      })
    }
    if (!main) return undefined
    const streams = [main]
    live.current = { streams, shown: main }
    const [track] = main.getVideoTracks()
    // the bar of the browser has a stop button of its own, and it can be pressed at any time
    let ended = track?.readyState === 'ended'
    track?.addEventListener('ended', () => {
      ended = true
      if (live.current?.streams === streams) stop()
    })
    let context: AudioContext | undefined
    let shown = main
    if (from === 'screen' && mic) {
      try {
        const voice = await asks.mic.open({
          audio: { echoCancellation: true, noiseSuppression: true },
        })
        if (!voice) return undefined
        streams.push(voice)
        // one track holds one sound, so the voice and the computer are mixed
        context = new AudioContext()
        const both = context.createMediaStreamDestination()
        for (const each of streams) {
          if (each.getAudioTracks().length) context.createMediaStreamSource(each).connect(both)
        }
        shown = new MediaStream([...main.getVideoTracks(), ...both.stream.getAudioTracks()])
      } catch {
        said.push('The microphone could not be opened, so your voice is not in it.')
      }
    }
    if (ended) {
      for (const each of streams) for (const one of each.getTracks()) one.stop()
      void context?.close()
      throw Object.assign(new Error('ended'), { name: 'Ended' })
    }
    const made: Live = { streams, context, shown }
    live.current = made
    setNotes(said)
    setView(shown)
    if (from === 'camera') {
      // the names of cameras are only told once one of them may be used
      const all = await devices.enumerateDevices().catch(() => [])
      setCameras(all.filter(({ kind }) => kind === 'videoinput'))
    }
    return made
  }

  const record = async () => {
    try {
      const now = status === 'ready' ? live.current : await open()
      if (!now) return
      const type = pickVideoType((each) => MediaRecorder.isTypeSupported(each))
      const track = now.shown.getVideoTracks()[0]?.getSettings()
      const pixels = (track?.width ?? 1280) * (track?.height ?? 720)
      const recorder = new MediaRecorder(now.shown, {
        ...(type && { mimeType: type }),
        // text on a screen has to stay readable, and what does not move costs next to nothing
        videoBitsPerSecond: Math.round(Math.min(16e6, Math.max(2.5e6, pixels * 4))),
      })
      const pieces: Blob[] = []
      let bytes = 0
      recorder.ondataavailable = ({ data }) => {
        if (!data.size) return
        pieces.push(data)
        bytes += data.size
        setSize(bytes)
      }
      recorder.onerror = () => stop()
      recorder.onstop = async () => {
        release()
        setStatus('finishing')
        const whole = new Blob(pieces, { type: recorder.mimeType || type || 'video/webm' })
        if (!whole.size) {
          setStatus('idle')
          setError('Nothing was recorded. Try again and let it run for a moment.')
          return
        }
        const made = await finishRecording(whole)
        keepTake({ ...made, name: recordingName(from, new Date()) })
        setStatus('done')
      }
      live.current = { ...now, recorder }
      setElapsed(0)
      setSize(0)
      recorder.start(EVERY_MS)
      setStatus('recording')
    } catch (err) {
      refuse(err)
    }
  }
  const pause = () => {
    const recorder = live.current?.recorder
    if (!recorder) return
    if (recorder.state === 'recording') {
      recorder.pause()
      setStatus('paused')
    } else {
      recorder.resume()
      setStatus('recording')
    }
  }
  useEffect(() => {
    if (status !== 'recording') return
    const began = performance.now() - elapsed * 1000
    const timer = setInterval(() => setElapsed((performance.now() - began) / 1000), 250)
    return () => clearInterval(timer)
    // where it goes on from is read once, when recording starts or goes on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const look = async () => {
    try {
      if (await open()) setStatus('ready')
    } catch (err) {
      refuse(err)
    }
  }
  const photo = () => {
    const shown = video.current
    if (!shown?.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = shown.videoWidth
    canvas.height = shown.videoHeight
    canvas.getContext('2d')!.drawImage(shown, 0, 0)
    // at once, where a blob would come only when the browser has nothing else to do
    const data = canvas.toDataURL('image/jpeg', 0.95)
    const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), (c) => c.charCodeAt(0))
    const blob = new Blob([bytes], { type: 'image/jpeg' })
    keepTake({
      blob,
      ending: 'jpg',
      photo: true,
      name: recordingName('camera', new Date()).replace('camera', 'photo'),
    })
  }
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      if (status === 'ready') {
        release()
        setStatus('idle')
      }
      setError(undefined)
      set(value)
    }

  const running = status === 'recording' || status === 'paused'
  const busy = status === 'asking' || status === 'finishing'

  return (
    <LiveLayout
      meta={meta}
      settings={
        <fieldset disabled={running || busy} className="flex flex-col gap-5 disabled:opacity-60">
          <Field label="Record">
            <Segmented
              label="Record"
              value={from}
              onChange={change(setFrom)}
              options={[
                { value: 'screen', label: 'The screen' },
                { value: 'camera', label: 'The camera' },
              ]}
            />
          </Field>
          {from === 'camera' && cameras.length > 1 && (
            <Field label="Camera" htmlFor="sr-camera">
              <SelectBox
                id="sr-camera"
                value={camera}
                onChange={change(setCamera)}
                options={[
                  { value: '', label: 'The usual one' },
                  ...cameras.map(({ deviceId, label }, i) => ({
                    value: deviceId,
                    label: label || `Camera ${i + 1}`,
                  })),
                ]}
              />
            </Field>
          )}
          <SwitchRow id="sr-mic" label="Microphone" checked={mic} onChange={change(setMic)} />
          {from === 'screen' && (
            <SwitchRow
              id="sr-sound"
              label="Sound of the computer"
              checked={sound}
              onChange={change(setSound)}
            />
          )}
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            {from === 'screen'
              ? 'Your browser then asks what to show: the whole screen, one window or one tab. Close what others should not see first, messages too.'
              : 'Your browser asks before the camera opens. Look at the picture first, then record or take a photo. You see yourself as in a mirror; what is saved is the right way round.'}
          </p>
        </fieldset>
      }
      footnote="Recorded in this tab. Nothing is uploaded."
      resultLabel="B · Recording"
      resultMeta={
        status === 'recording' ? (
          <span className="text-destructive">● Recording</span>
        ) : status === 'paused' ? (
          <span className="text-egress">Paused</span>
        ) : status === 'asking' ? (
          <span className="text-primary">Waiting for permission</span>
        ) : status === 'ready' ? (
          <span className="text-local">The camera is on</span>
        ) : undefined
      }
    >
      {error && <Problem>{error}</Problem>}
      <Notes
        notes={[
          ...notes,
          ...(running && size > MANY_BYTES
            ? [
                'This is getting large for a browser tab. Stop and save it, then go on with a new one.',
              ]
            : []),
        ]}
      />
      {/* its own voice would come out of the speakers and into the microphone again */}
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        aria-label="What is being recorded"
        className={`mt-3.5 max-h-[420px] w-full border border-line-soft bg-black ${view ? '' : 'hidden'}`}
        // people know their own face from the mirror; the recording is not turned
        style={{ transform: from === 'camera' ? 'scaleX(-1)' : undefined }}
      />
      {running && (
        <p role="timer" className="mt-3 font-display text-3xl text-foreground tabular-nums">
          {formatDuration(Math.floor(elapsed))}{' '}
          <span className="font-sans text-[13px] text-dim">{formatBytes(size)}</span>
        </p>
      )}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        {running ? (
          <>
            <Button variant="destructive" onClick={stop} className="tracking-[0.12em]">
              <StopIcon data-icon="inline-start" weight="fill" />
              STOP
            </Button>
            <Button variant="outline" onClick={pause} className="tracking-[0.12em]">
              {status === 'paused' ? (
                <RecordIcon data-icon="inline-start" weight="fill" />
              ) : (
                <PauseIcon data-icon="inline-start" weight="fill" />
              )}
              {status === 'paused' ? 'GO ON' : 'PAUSE'}
            </Button>
          </>
        ) : (
          <>
            {from === 'camera' && status !== 'ready' && (
              <Button onClick={() => void look()} disabled={busy} className="tracking-[0.12em]">
                <CameraIcon data-icon="inline-start" />
                {status === 'asking' ? 'ASKING…' : 'TURN THE CAMERA ON'}
              </Button>
            )}
            {(from === 'screen' || status === 'ready') && (
              <Button onClick={() => void record()} disabled={busy} className="tracking-[0.12em]">
                <RecordIcon data-icon="inline-start" weight="fill" />
                {status === 'asking' ? 'ASKING…' : takes.length ? 'RECORD AGAIN' : 'RECORD'}
              </Button>
            )}
            {status === 'ready' && (
              <>
                <Button variant="outline" onClick={photo} className="tracking-[0.12em]">
                  <CameraIcon data-icon="inline-start" />
                  TAKE A PHOTO
                </Button>
                <Button variant="outline" onClick={stop} className="tracking-[0.12em]">
                  TURN IT OFF
                </Button>
              </>
            )}
          </>
        )}
      </div>
      {status === 'finishing' && <Hint>Putting it together…</Hint>}
      {takes.map((take) => (
        <TakeCard
          key={take.id}
          take={take}
          onChange={(value) => changeTake(take.id, value)}
          onDrop={() => dropTake(take.id)}
        />
      ))}
      {takes.some((take) => !take.saved) && (
        <Hint>
          They stay here while this tab is open, also when you use another tool in between.
        </Hint>
      )}
      {!takes.length && !view && status === 'idle' && !error && (
        <Hint>The recording shows here when you stop, to watch before you save it.</Hint>
      )}
    </LiveLayout>
  )
}
