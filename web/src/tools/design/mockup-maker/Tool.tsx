import { useEffect, useRef, useState } from 'react'
import { Dropzone } from '@/components/console/Dropzone'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { Choices } from '@/components/tool/Choices'
import { ColourInput } from '@/components/tool/EditPreview'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { baseName } from '@/ops/names'
import {
  drawMockup,
  FRAMES,
  MOST_SIDE,
  planMockup,
  type Frame,
  type MockupOptions,
} from '@/ops/design/files/mockup'
import { createCanvas, toBlob, type Context } from '@/ops/image/engine/pipeline'
import { toDecodable } from '@/ops/image/formats/heic'
import { IMAGE_ACCEPT } from '@/tools/types'
import { SavePicture } from '@/components/tool/SavePicture'
import { SliderField } from '@/components/tool/SliderField'
import { meta } from './meta'

const PREVIEW = 1100

const BACKS: { name: string; colours: [string, string] }[] = [
  { name: 'Sky', colours: ['#a8c8ff', '#e6d4ff'] },
  { name: 'Sunset', colours: ['#ff9a6b', '#e0479e'] },
  { name: 'Sea', colours: ['#19b89c', '#3b6ef6'] },
  { name: 'Night', colours: ['#1b2440', '#0b0f1c'] },
  { name: 'Paper', colours: ['#f3f4f7', '#f3f4f7'] },
]

interface Opened {
  file: File
  picture?: ImageBitmap
  problem?: string
}

export default function MockupMakerTool() {
  const [file, setFile] = useState<File>()
  const [opened, setOpened] = useState<Opened>()
  const [frame, setFrame] = useState<Frame>('browser')
  const [dark, setDark] = useState(false)
  const [address, setAddress] = useState('example.com')
  const [room, setRoom] = useState(9)
  const [shadow, setShadow] = useState(60)
  const [round, setRound] = useState(35)
  const [ground, setGround] = useState<'colour' | 'none'>('colour')
  const [colours, setColours] = useState<[string, string]>(BACKS[0].colours)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!file) return
    let live = true
    toDecodable(file)
      .then((blob) => createImageBitmap(blob, { imageOrientation: 'from-image' }))
      .then(
        (picture) => (live ? setOpened({ file, picture }) : picture.close()),
        () => live && setOpened({ file, problem: `${file.name} could not be read as a picture` }),
      )
    return () => {
      live = false
    }
  }, [file])

  const now = opened?.file === file ? opened : undefined
  const picture = now?.picture
  const options: MockupOptions = {
    frame,
    dark,
    address,
    room,
    shadow,
    round,
    back: ground === 'colour' ? colours : undefined,
  }
  const plan = picture && planMockup(picture.width, picture.height, options)
  const key = JSON.stringify(options)

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx || !picture || !canvas.current) return
    const own = JSON.parse(key) as MockupOptions
    const size = planMockup(picture.width, picture.height, own)
    const scale = Math.min(1, PREVIEW / Math.max(size.width, size.height))
    canvas.current.width = Math.max(1, Math.round(size.width * scale))
    canvas.current.height = Math.max(1, Math.round(size.height * scale))
    drawMockup(ctx, picture, size, own, scale)
  }, [picture, key])

  const shrink = plan ? Math.min(1, MOST_SIDE / Math.max(plan.width, plan.height)) : 1
  const size = plan && {
    width: Math.round(plan.width * shrink),
    height: Math.round(plan.height * shrink),
  }
  const make = () => {
    if (!picture || !plan || !size) throw new Error('Add a picture first')
    const full = createCanvas(size.width, size.height)
    const ctx = full.getContext('2d') as Context | null
    if (!ctx) throw new Error('This browser cannot draw a picture that large')
    drawMockup(ctx, picture, plan, options, shrink)
    return toBlob(full, 'image/png')
  }
  const bare = frame === 'browser' || frame === 'window' || frame === 'none'

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Dropzone
            accept={IMAGE_ACCEPT}
            multiple={false}
            onFiles={([next]) => setFile(next)}
            hint={
              file
                ? `${file.name} · drop another to change it`
                : 'A screenshot, as PNG, JPG or WebP'
            }
          />
          <Choices
            label="Put it in"
            one
            options={FRAMES}
            picked={[frame]}
            onChange={([next]) => setFrame(next)}
          />
          {frame === 'browser' && (
            <TextField
              id="mm-address"
              label="Address in the bar"
              value={address}
              onChange={setAddress}
            />
          )}
          {frame !== 'none' && (
            <SwitchRow id="mm-dark" label="Dark frame" checked={dark} onChange={setDark} />
          )}
          <Field label="Background">
            <Segmented
              label="Background"
              value={ground}
              onChange={setGround}
              options={[
                { value: 'colour', label: 'Colour' },
                { value: 'none', label: 'See-through' },
              ]}
            />
          </Field>
          {ground === 'colour' && (
            <>
              <div role="group" aria-label="Ready backgrounds" className="flex flex-wrap gap-2">
                {BACKS.map(({ name, colours: pair }) => (
                  <button
                    key={name}
                    type="button"
                    title={name}
                    aria-label={name}
                    aria-pressed={pair.join() === colours.join()}
                    onClick={() => setColours(pair)}
                    className="tap h-9 w-14 border border-line outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary"
                    style={{ background: `linear-gradient(135deg, ${pair[0]}, ${pair[1]})` }}
                  />
                ))}
              </div>
              <div className="flex gap-6">
                <ColourInput
                  value={colours[0]}
                  onChange={(next) => setColours([next, colours[1]])}
                  label="First colour"
                />
                <ColourInput
                  value={colours[1]}
                  onChange={(next) => setColours([colours[0], next])}
                  label="Second colour"
                />
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-x-5 gap-y-4">
            <SliderField label="Room around it" value={room} onChange={setRoom} max={30} unit="%" />
            <SliderField label="Shadow" value={shadow} onChange={setShadow} max={100} unit="%" />
            {bare && (
              <SliderField
                label="Round corners"
                value={round}
                onChange={setRound}
                max={100}
                unit="%"
              />
            )}
          </div>
        </>
      }
      resultMeta={
        size ? <span className="text-local">{`${size.width} × ${size.height} px`}</span> : undefined
      }
      footnote="Drawn in this tab"
    >
      {!file ? (
        <Hint>Add a screenshot, and it shows here in its frame.</Hint>
      ) : now?.problem ? (
        <Problem>{now.problem}</Problem>
      ) : (
        <>
          <div className="mt-3.5 flex justify-center border border-line-soft bg-[repeating-conic-gradient(var(--well)_0_25%,var(--panel)_0_50%)] bg-[length:16px_16px] p-3">
            <canvas
              ref={canvas}
              role="img"
              aria-label="The screenshot in its frame"
              className="block h-auto max-h-[70vh] w-auto max-w-full"
            />
          </div>
          {picture && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <SavePicture name={`${baseName(file.name)}-mockup.png`} make={make}>
                SAVE PNG
              </SavePicture>
              {shrink < 1 && (
                <span className="font-sans text-[12px] text-faint">
                  Made a little smaller, as browsers cannot draw larger pictures.
                </span>
              )}
            </div>
          )}
        </>
      )}
    </LiveLayout>
  )
}
