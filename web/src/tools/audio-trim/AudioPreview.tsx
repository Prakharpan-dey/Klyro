import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Panel, ReadoutRow } from '@/components/console/Panel'
import { peakOf, gainToDb } from '@/ops/audio/edit'
import { durationOf, formatStamp } from '@/ops/audio/types'
import { cn } from '@/lib/utils'
import type { DecodedState } from './useDecodedAudio'
import { Waveform } from './Waveform'

/**
 * The staged sound: a player, its waveform and the numbers that matter. The
 * object URL lives only as long as the file is staged.
 */

interface AudioPreviewProps {
  file: File | undefined
  state: DecodedState
  /** every staged file, when the tool takes several; a row of chips picks one */
  files?: File[]
  onPick?: (index: number) => void
  label?: string
  emptyHint?: string
  /** passed through to the waveform: handles, shading, marks */
  wave?: Omit<ComponentProps<typeof Waveform>, 'pcm' | 'playhead' | 'onSeek'>
  audioRef?: React.RefObject<HTMLAudioElement | null>
  /** extra readout rows or notes under the numbers */
  children?: ReactNode
}

export function AudioPreview({
  file,
  state,
  files,
  onPick,
  label = 'C · Preview',
  emptyHint = 'Drop a sound file to hear it here. It plays from this tab; nothing is uploaded.',
  wave,
  audioRef,
  children,
}: AudioPreviewProps) {
  const own = useRef<HTMLAudioElement>(null)
  const player = audioRef ?? own
  // an empty file has nothing to play, and the player would log a failed read
  const url = useMemo(() => (file?.size ? URL.createObjectURL(file) : undefined), [file])
  const [time, setTime] = useState<{ for?: File; t: number }>({ t: 0 })

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  const pcm = state.pcm
  const peak = useMemo(() => (pcm ? peakOf(pcm) : 0), [pcm])

  return (
    <Panel
      label={label}
      tone="deep"
      meta={
        state.error ? (
          <span className="text-destructive">Unreadable</span>
        ) : pcm ? (
          <span className="text-local">Readable here</span>
        ) : (
          <span className="text-dim">{file ? 'Reading…' : 'Nothing staged'}</span>
        )
      }
    >
      {files && files.length > 1 && (
        <div className="mt-3.5 flex flex-wrap gap-1.5" role="group" aria-label="File to preview">
          {files.map((f, i) => (
            <button
              key={`${f.name}-${i}`}
              type="button"
              onClick={() => onPick?.(i)}
              aria-pressed={f === file}
              className={cn(
                'max-w-[220px] truncate border px-2 py-1 readout text-[10px]',
                f === file
                  ? 'border-primary text-foreground'
                  : 'border-line-soft text-dim hover:text-foreground',
              )}
            >
              {String(i + 1).padStart(2, '0')} · {f.name}
            </button>
          ))}
        </div>
      )}
      <div className="mt-3.5 grid grid-cols-1 items-start gap-3.5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2 border border-line-soft bg-well p-2">
          {url ? (
            <>
              <Waveform
                {...wave}
                pcm={pcm}
                playhead={time.for === file ? time.t : 0}
                onSeek={(t) => {
                  if (player.current) player.current.currentTime = t
                  setTime({ for: file, t })
                }}
              />
              <audio
                ref={player}
                src={url}
                controls
                preload="metadata"
                onTimeUpdate={(e) => setTime({ for: file, t: e.currentTarget.currentTime })}
                className="w-full"
              />
            </>
          ) : (
            <p className="p-6 text-center font-sans text-[12.5px] text-faint">{emptyHint}</p>
          )}
          {state.error && <p className="px-1 text-sm text-destructive">{state.error}</p>}
        </div>

        <div className="readout text-faint">
          {pcm && (
            <>
              <ReadoutRow label="Length" value={formatStamp(durationOf(pcm))} />
              <ReadoutRow label="Rate" value={`${(pcm.sampleRate / 1000).toFixed(1)} kHz`} />
              <ReadoutRow
                label="Channels"
                value={
                  pcm.channels.length === 1
                    ? 'mono'
                    : pcm.channels.length === 2
                      ? 'stereo'
                      : pcm.channels.length
                }
              />
              <ReadoutRow
                label="Peak"
                value={peak ? `${gainToDb(peak).toFixed(1)} dBFS` : 'silent'}
              />
            </>
          )}
          {children}
        </div>
      </div>
    </Panel>
  )
}
