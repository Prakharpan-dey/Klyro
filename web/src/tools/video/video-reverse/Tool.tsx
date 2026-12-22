import { Link } from 'react-router'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { useVideoProbe } from '@/components/tool/useVideoProbe'
import { VideoWorkbench } from '@/components/tool/VideoWorkbench'
import { useFileJob } from '@/lib/useFileJob'
import { MAX_REVERSE_SECONDS, reverseRefusal, reverseSize, reverseVideo } from '@/ops/video/extras'
import { meta } from './meta'

export default function ReverseVideoTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const state = useVideoProbe(file)
  const probe = state.probe

  const refusal = probe ? reverseRefusal(probe.durationSec) : undefined
  const size =
    probe?.width && probe.height
      ? reverseSize({ width: probe.width, height: probe.height })
      : undefined
  const blocked = state.capability && !state.capability.ok
  const soundLost = probe?.hasAudio && !probe.canDecodeAudio

  const run = () =>
    job.run(async (progress, signal) => [await reverseVideo(file, progress, signal)])

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      workbench={
        <VideoWorkbench file={file} state={state}>
          {refusal ? (
            <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-egress">
              {refusal}{' '}
              <Link to="/tools/video-trim" className="underline underline-offset-2">
                Open Trim Video
              </Link>
            </p>
          ) : (
            size &&
            probe?.canDecodeVideo && (
              <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-soft">
                Comes out at{' '}
                <span className="text-foreground">
                  {size.width}×{size.height}
                </span>
                {size.scaled ? ', brought down to 720p' : ''}
                {probe.hasAudio
                  ? soundLost
                    ? ', without sound: this browser cannot decode it.'
                    : ', with the sound reversed too.'
                  : ', silent like the original.'}
              </p>
            )
          )}
        </VideoWorkbench>
      }
      runLabel="REVERSE"
      onRun={run}
      canRun={Boolean(file && probe?.canDecodeVideo && !refusal && !blocked)}
      intakeHint={`One clip, up to ${MAX_REVERSE_SECONDS} seconds.`}
      footnote={`Up to ${MAX_REVERSE_SECONDS} seconds and 720p: every frame is decoded and held to turn it around`}
      settings={
        <>
          {blocked && (
            <p className="font-sans text-[12.5px] leading-relaxed text-egress">
              {state.capability?.reason}
            </p>
          )}
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            A video is stored as changes from one frame to the next, so it can only be decoded
            forwards. The clip is read in short stretches from the end, each turned around and
            written out, which takes a little longer than the clip lasts.
          </p>
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Longer than a minute? Cut out the part you want with Trim Video first, then bring it
            back here.
          </p>
        </>
      }
    />
  )
}
