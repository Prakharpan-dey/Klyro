import { useEffect, useMemo, useRef } from 'react'
import { Panel, ReadoutRow } from '@/components/console/Panel'
import { formatDuration } from '@/lib/format'
import type { VideoState } from '@/hooks/useVideoProbe'

/**
 * The staged video, playing from memory. The object URL is created and revoked
 * here so a 200 MB clip is not held after you move on.
 */

interface VideoWorkbenchProps {
  file: File | undefined
  state: VideoState
  /** called as the preview plays, so a trim tool can follow along */
  onTime?: (seconds: number) => void
  videoRef?: React.RefObject<HTMLVideoElement | null>
  /** what to say before anything is staged */
  emptyHint?: string
  children?: React.ReactNode
}

export function VideoWorkbench({
  file,
  state,
  onTime,
  videoRef,
  emptyHint = 'Drop a video to see it here. It plays from this tab; nothing is uploaded.',
  children,
}: VideoWorkbenchProps) {
  const own = useRef<HTMLVideoElement>(null)
  const element = videoRef ?? own
  const url = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file])

  // a clip can be hundreds of megabytes, so the handle goes as soon as it
  // changes. The revoke waits a tick: a remount that comes straight back with
  // the same URL (StrictMode does exactly that) cancels it instead of leaving
  // the <video> pointing at nothing.
  const revoking = useRef<{ url: string; timer: number }>(undefined)
  useEffect(() => {
    const pending = revoking.current
    if (pending && pending.url === url) clearTimeout(pending.timer)
    return () => {
      if (!url) return
      revoking.current = { url, timer: window.setTimeout(() => URL.revokeObjectURL(url), 0) }
    }
  }, [url])

  const probe = state.probe
  // an audio file, or a video with no picture: judged on the sound instead
  const soundOnly = probe ? !probe.videoCodec && probe.hasAudio : file?.type.startsWith('audio/')
  const readable = probe && (soundOnly ? probe.canDecodeAudio : probe.canDecodeVideo)

  return (
    <Panel
      label="C · Preview"
      tone="deep"
      meta={
        state.error ? (
          <span className="text-destructive">{state.error}</span>
        ) : probe ? (
          <span className={readable ? 'text-local' : 'text-egress'}>
            {readable ? 'Readable here' : 'This browser cannot decode it'}
          </span>
        ) : (
          <span className="text-dim">{file ? 'Reading…' : 'Nothing staged'}</span>
        )
      }
    >
      <div className="mt-3.5 grid grid-cols-1 items-start gap-3.5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="border border-line-soft bg-well p-2">
          {url && soundOnly ? (
            <audio
              src={url}
              controls
              preload="metadata"
              onTimeUpdate={(e) => onTime?.(e.currentTarget.currentTime)}
              className="w-full"
            />
          ) : url ? (
            <video
              ref={element}
              src={url}
              controls
              playsInline
              preload="metadata"
              onTimeUpdate={(e) => onTime?.(e.currentTarget.currentTime)}
              className="max-h-[340px] w-full bg-black"
            />
          ) : (
            <p className="p-6 text-center font-sans text-[12.5px] text-faint">{emptyHint}</p>
          )}
        </div>

        <div className="readout text-faint">
          {probe && (
            <>
              <ReadoutRow label="Length" value={formatDuration(probe.durationSec)} />
              {!soundOnly && (
                <ReadoutRow
                  label="Size"
                  value={probe.width && probe.height ? `${probe.width}×${probe.height}` : 'unknown'}
                />
              )}
              <ReadoutRow label="Video" value={probe.videoCodec ?? 'none'} />
              <ReadoutRow label="Audio" value={probe.audioCodec ?? 'none'} />
            </>
          )}
          {children}
        </div>
      </div>
    </Panel>
  )
}
