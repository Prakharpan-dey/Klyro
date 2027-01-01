import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useFileJob } from '@/hooks/useFileJob'
import { peaks } from '@/ops/audio/edit'
import { spectrumImage, waveformImage } from '@/ops/audio/ops'
import {
  bucketsFor,
  fitPeaks,
  waveformSvg,
  type WaveformImage,
  type WaveStyle,
} from '@/ops/audio/waveform'
import { Choices } from '@/components/tool/Choices'
import { SelectBox } from '@/components/tool/SelectBox'
import { SliderField } from '@/components/tool/SliderField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { usePreview } from '@/hooks/useJobPreview'
import { useRasterUrl } from '@/hooks/useRasterUrl'
import { useStaleReset } from '@/hooks/useStaleReset'
import {
  drawSpectrum,
  LOWEST,
  topOf,
  type SpectrumColours,
  type SpectrumImage,
} from '@/ops/audio/spectrum'
import { durationOf, formatStamp } from '@/ops/audio/types'
import { AudioPreview } from '../_shared/AudioPreview'
import { useDecodedAudio } from '../_shared/useDecodedAudio'
import { meta } from './meta'

const clampSize = (value: string, fallback: number) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 16 ? Math.min(n, 8000) : fallback
}

function ColorField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  return (
    <Field label={label} htmlFor={id} aside={value}>
      <input
        id={id}
        type="color"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full cursor-pointer border border-input bg-transparent disabled:opacity-40"
      />
    </Field>
  )
}

export default function AudioWaveformTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const state = useDecodedAudio(file)

  const [show, setShow] = useState<'wave' | 'spectrum'>('wave')
  const [log, setLog] = useState(true)
  const [top, setTop] = useState('0')
  const [range, setRange] = useState(80)
  const [colours, setColours] = useState<SpectrumColours>('fire')
  const [style, setStyle] = useState<WaveStyle>('bars')
  const [format, setFormat] = useState<'png' | 'svg'>('png')
  const [width, setWidth] = useState('1200')
  const [height, setHeight] = useState('300')
  const [color, setColor] = useState('#4db8ff')
  const [background, setBackground] = useState('#04070d')
  const [transparent, setTransparent] = useState(false)
  const [bar, setBar] = useState(4)
  const [gap, setGap] = useState(2)

  const image = useMemo<WaveformImage>(
    () => ({
      width: clampSize(width, 1200),
      height: clampSize(height, 300),
      style,
      color,
      background: transparent ? null : background,
      bar,
      gap,
    }),
    [width, height, style, color, background, transparent, bar, gap],
  )

  // the preview is the SVG the run would write, so what you see is what you save
  const svg = useMemo(
    () =>
      state.pcm ? waveformSvg(fitPeaks(peaks(state.pcm, bucketsFor(image))), image) : undefined,
    [state.pcm, image],
  )
  const url = useMemo(
    () => (svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : undefined),
    [svg],
  )
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  const waves = show === 'wave'
  const spectrum = useMemo<SpectrumImage>(
    () => ({ width: image.width, height: image.height, log, top: Number(top), range, colours }),
    [image.width, image.height, log, top, range, colours],
  )
  // the preview is drawn smaller, as a large one takes a while
  const wanted = useMemo(() => {
    if (waves || !state.pcm) return undefined
    const scale = Math.min(1, 900 / Math.max(spectrum.width, spectrum.height))
    return {
      pcm: state.pcm,
      image: {
        ...spectrum,
        width: Math.max(1, Math.round(spectrum.width * scale)),
        height: Math.max(1, Math.round(spectrum.height * scale)),
      },
    }
  }, [waves, state.pcm, spectrum])
  const drawn = usePreview((each, signal) => drawSpectrum(each.pcm, each.image, { signal }), wanted)
  const spectrumUrl = useRasterUrl(waves ? undefined : drawn.value)
  const shown = waves ? url : spectrumUrl
  const highest = state.pcm ? topOf(state.pcm, spectrum) : 0
  const kind = waves ? format : 'png'
  useStaleReset(job, [show, image, spectrum, format])

  const run = () =>
    job.run((progress, signal) =>
      waves
        ? waveformImage(file, image, format, progress)
        : spectrumImage(file, spectrum, progress, signal),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel={`SAVE ${kind.toUpperCase()}`}
      cancellable={!waves}
      onRun={run}
      canRun={Boolean(state.pcm)}
      intakeHint="One sound file: MP3, WAV, M4A, OGG or FLAC."
      footnote={`${image.width}×${image.height} px · ${kind.toUpperCase()}`}
      outputLabel="E · Output"
      workbench={
        <>
          <AudioPreview file={file} state={state} />
          <Panel label="D · Picture" tone="deep">
            <div
              className="mt-3.5 flex min-h-24 items-center justify-center border border-line-soft p-3"
              // a checkerboard, so a transparent background reads as one
              style={{
                backgroundImage: 'repeating-conic-gradient(var(--well) 0 25%, var(--panel) 0 50%)',
                backgroundSize: '16px 16px',
              }}
            >
              {shown ? (
                <img
                  src={shown}
                  alt={
                    waves
                      ? 'Waveform picture as it will be saved'
                      : 'Frequencies over time, low ones at the bottom'
                  }
                  className="max-h-[360px] max-w-full"
                />
              ) : (
                <p className="font-sans text-[12.5px] text-faint">
                  The picture appears here once a file is read.
                </p>
              )}
            </div>
            {!waves && shown && (
              <p className="mt-2 font-sans text-[12px] text-faint">
                From left to right it is {formatStamp(durationOf(state.pcm!))} of time, from the
                bottom to the top {log ? LOWEST : 0} to {Math.round(highest).toLocaleString('en')}{' '}
                Hz{log && ', with the same height for each octave'}.
              </p>
            )}
          </Panel>
        </>
      }
      settings={
        <>
          <Field label="Picture of">
            <Segmented
              label="Picture of"
              value={show}
              onChange={setShow}
              options={[
                { value: 'wave', label: 'Loudness' },
                { value: 'spectrum', label: 'Frequencies' },
              ]}
            />
          </Field>
          {!waves && (
            <>
              <Choices
                label="Colours"
                one
                options={[
                  { value: 'fire', label: 'Fire' },
                  { value: 'ice', label: 'Ice' },
                  { value: 'grey', label: 'Grey' },
                  { value: 'print', label: 'For paper' },
                ]}
                picked={[colours]}
                onChange={([next]) => setColours(next)}
              />
              <Field label="Up to" htmlFor="wave-top">
                <SelectBox
                  id="wave-top"
                  value={top}
                  onChange={setTop}
                  options={[
                    { value: '0', label: 'All there is' },
                    { value: '4000', label: '4,000 Hz, for speech' },
                    { value: '8000', label: '8,000 Hz' },
                    { value: '16000', label: '16,000 Hz' },
                  ]}
                />
              </Field>
              <SliderField
                label="Quiet sounds down to"
                value={range}
                onChange={setRange}
                min={30}
                max={120}
                step={5}
                shown={`${range} dB below the loudest`}
              />
              <SwitchRow
                id="wave-log"
                label="Same height for each octave"
                checked={log}
                onChange={setLog}
              />
            </>
          )}
          {waves && (
            <>
              <Field label="Style">
                <Segmented
                  label="Waveform style"
                  value={style}
                  onChange={setStyle}
                  options={[
                    { value: 'bars', label: 'Bars' },
                    { value: 'line', label: 'Line' },
                  ]}
                />
              </Field>
              {style === 'bars' && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Bar" aside={`${bar} px`}>
                    <Slider
                      min={1}
                      max={20}
                      step={1}
                      value={[bar]}
                      onValueChange={([v]) => setBar(v)}
                      aria-label="Bar width"
                    />
                  </Field>
                  <Field label="Gap" aside={`${gap} px`}>
                    <Slider
                      min={0}
                      max={12}
                      step={1}
                      value={[gap]}
                      onValueChange={([v]) => setGap(v)}
                      aria-label="Gap between bars"
                    />
                  </Field>
                </div>
              )}
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Width" htmlFor="wave-w" aside="px">
              <Input
                id="wave-w"
                type="number"
                min={16}
                max={8000}
                value={width}
                onChange={(e) => setWidth(e.target.value)}
                className="h-9 text-sm"
              />
            </Field>
            <Field label="Height" htmlFor="wave-h" aside="px">
              <Input
                id="wave-h"
                type="number"
                min={16}
                max={8000}
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                className="h-9 text-sm"
              />
            </Field>
          </div>
          {(Number(width) !== image.width || Number(height) !== image.height) && (
            <p role="status" className="-mt-2 font-sans text-[12px] text-egress">
              From 16 to 8,000 pixels each. {image.width} × {image.height} is used.
            </p>
          )}
          {waves && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <ColorField id="wave-color" label="Wave" value={color} onChange={setColor} />
                <ColorField
                  id="wave-bg"
                  label="Background"
                  value={background}
                  onChange={setBackground}
                  disabled={transparent}
                />
              </div>
              <label className="flex items-center justify-between gap-3 font-sans text-[12.5px] text-soft">
                Transparent background
                <Switch checked={transparent} onCheckedChange={setTransparent} />
              </label>
              <Field label="File">
                <Segmented
                  label="Image format"
                  value={format}
                  onChange={setFormat}
                  options={[
                    { value: 'png', label: 'PNG' },
                    { value: 'svg', label: 'SVG' },
                  ]}
                />
                <p className="font-sans text-[12.5px] leading-relaxed text-faint">
                  {format === 'svg'
                    ? 'Sharp at any size; for websites and print'
                    : 'A plain picture that opens anywhere'}
                </p>
              </Field>
            </>
          )}
        </>
      }
    />
  )
}
