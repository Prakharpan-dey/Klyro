import { useEffect, useMemo, useState } from 'react'
import { Dropzone } from '@/components/console/Dropzone'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { Choices } from '@/components/tool/Choices'
import { CopyButton } from '@/components/tool/CopyButton'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem, SaveText } from '@/components/tool/LiveText'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { attempt } from '@/lib/attempt'
import { cn } from '@/lib/utils'
import { pictureToText, type ArtSigns } from '@/ops/design/make/art'
import { createCanvas, type Context } from '@/ops/image/engine/pipeline'
import type { Raster } from '@/ops/image/engine/pixels'
import { decodeImage } from '@/ops/image/engine/raster'
import { IMAGE_ACCEPT } from '@/tools/types'
import { SliderField } from '@/components/tool/SliderField'
import { meta } from './meta'

const FONTS = {
  sans: { label: 'Plain', css: '700 160px Arial, "Nirmala UI", system-ui, sans-serif' },
  serif: { label: 'With serifs', css: '700 160px Georgia, "Times New Roman", serif' },
  mono: { label: 'Typewriter', css: '700 160px Consolas, Menlo, monospace' },
  script: { label: 'Handwriting', css: '700 160px "Segoe Script", "Brush Script MT", cursive' },
}

/** Words drawn large with a font of this device, so that any alphabet works. */
function drawWords(words: string, font: string): Raster | undefined {
  const lines = words.split('\n').map((line) => line.trimEnd())
  const measure = createCanvas(1, 1).getContext('2d') as Context
  measure.font = font
  measure.textBaseline = 'middle'
  // handwriting reaches out of its own width on both sides
  const sizes = lines.map((line) => measure.measureText(line))
  const before = Math.max(0, ...sizes.map((size) => size.actualBoundingBoxLeft))
  const after = Math.max(
    0,
    ...sizes.map((size) => Math.max(size.width, size.actualBoundingBoxRight)),
  )
  if (!after) return undefined
  // canvases have a widest, and many words are drawn smaller to fit into it
  const small = Math.min(1, 8000 / (before + after + 20))
  const width = Math.ceil((before + after + 20) * small)
  // signs above and below a letter reach further than the letter, most of all in Hindi and Thai
  const above = Math.max(100, ...sizes.map((size) => size.actualBoundingBoxAscent + 10))
  const below = Math.max(100, ...sizes.map((size) => size.actualBoundingBoxDescent + 10))
  const height = Math.max(1, Math.ceil(lines.length * (above + below) * small))
  const ctx = createCanvas(width, height).getContext('2d', { willReadFrequently: true }) as Context
  ctx.scale(small, small)
  ctx.font = font
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#000000'
  lines.forEach((line, i) => ctx.fillText(line, before + 10, i * (above + below) + above))
  const { data } = ctx.getImageData(0, 0, width, height)
  // empty rows above and below would only be empty lines
  let [top, bottom] = [height, 0]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 40) {
        top = Math.min(top, y)
        bottom = y + 1
        break
      }
    }
  }
  if (top >= bottom) return undefined
  return { width, height: bottom - top, data: data.slice(top * width * 4, bottom * width * 4) }
}

export default function AsciiArtTool() {
  const [part, setPart] = useState<'words' | 'picture'>('words')
  const [words, setWords] = useState('Klyro')
  const [font, setFont] = useState<keyof typeof FONTS>('sans')
  const [file, setFile] = useState<File>()
  const [read, setRead] = useState<{ file: File; raster?: Raster; problem?: string }>()
  const [signs, setSigns] = useState<ArtSigns>('blocks')
  const [own, setOwn] = useState(' .oO@')
  const [width, setWidth] = useState(80)
  const [dark, setDark] = useState(false)
  const [contrast, setContrast] = useState(20)

  useEffect(() => {
    if (!file) return
    let live = true
    decodeImage(file, 1600).then(
      ({ raster }) => live && setRead({ file, raster }),
      () => live && setRead({ file, problem: `${file.name} could not be read as a picture` }),
    )
    return () => {
      live = false
    }
  }, [file])

  const isWords = part === 'words'
  const drawn = useMemo(
    () => (isWords ? drawWords(words, FONTS[font].css) : undefined),
    [isWords, words, font],
  )
  const now = read?.file === file ? read : undefined
  const raster = isWords ? drawn : now?.raster
  const made = useMemo(
    () =>
      raster &&
      attempt(() =>
        // words are ink on nothing, so dark and light are not a question there
        pictureToText(raster, {
          signs,
          own,
          width,
          dark: isWords ? false : dark,
          contrast: isWords ? 60 : contrast,
        }),
      ),
    [raster, signs, own, width, dark, contrast, isWords],
  )

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 lg:grid-cols-2">
          <div className="flex flex-col gap-5">
            <Field label="Make it from">
              <Segmented
                label="Make it from"
                value={part}
                onChange={setPart}
                options={[
                  { value: 'words', label: 'Words' },
                  { value: 'picture', label: 'A picture' },
                ]}
              />
            </Field>
            {isWords ? (
              <>
                <TextField id="aa-words" label="Words" value={words} onChange={setWords} />
                <Field label="Letters" htmlFor="aa-font">
                  <SelectBox
                    id="aa-font"
                    value={font}
                    onChange={setFont}
                    options={Object.entries(FONTS).map(([value, { label }]) => ({
                      value: value as keyof typeof FONTS,
                      label,
                    }))}
                  />
                </Field>
              </>
            ) : (
              <Dropzone
                accept={IMAGE_ACCEPT}
                multiple={false}
                onFiles={([next]) => setFile(next)}
                hint={
                  file
                    ? `${file.name} · drop another to change it`
                    : 'Faces and simple shapes work best'
                }
              />
            )}
          </div>
          <div className="flex flex-col gap-5">
            <Choices
              label="Signs"
              one
              options={[
                { value: 'blocks', label: 'Blocks ░▒▓█' },
                { value: 'letters', label: 'Letters .:*#@' },
                { value: 'dots', label: 'Fine dots ⠿' },
                { value: 'own', label: 'My own' },
              ]}
              picked={[signs]}
              onChange={([next]) => setSigns(next)}
            />
            {signs === 'own' && (
              <TextField id="aa-own" label="From empty to full" value={own} onChange={setOwn} />
            )}
            <SliderField
              label="Signs in a line"
              value={width}
              onChange={setWidth}
              min={20}
              max={240}
            />
            {!isWords && (
              <>
                <SliderField
                  label="Contrast"
                  value={contrast}
                  onChange={setContrast}
                  min={-50}
                  max={150}
                  unit="%"
                />
                <SwitchRow
                  id="aa-dark"
                  label="For a dark page, such as a terminal"
                  checked={dark}
                  onChange={setDark}
                />
              </>
            )}
          </div>
        </div>
      }
      footnote="Made in this tab"
    >
      {!isWords && !file ? (
        <Hint>Add a picture, and it shows here as text.</Hint>
      ) : !isWords && now?.problem ? (
        <Problem>{now.problem}</Problem>
      ) : !made ? (
        <Hint>{isWords ? 'Type a word or two.' : 'Reading…'}</Hint>
      ) : made.problem !== undefined ? (
        <Problem>{made.problem}</Problem>
      ) : (
        <>
          <pre
            role="region"
            aria-label="The picture made of signs"
            tabIndex={0}
            className={cn(
              'mt-3.5 max-h-[640px] overflow-auto border border-line p-4 font-mono leading-[1.15] outline-none focus-visible:ring-1 focus-visible:ring-ring',
              width > 140 ? 'text-[6px]' : width > 90 ? 'text-[9px]' : 'text-[11px]',
              dark && !isWords ? 'bg-black text-white' : 'bg-white text-black',
            )}
            // the typeface of this site lacks the shaded blocks, and borrowed ones are not as wide
            style={{
              fontFamily: 'Consolas, Menlo, "DejaVu Sans Mono", "Cascadia Mono", monospace',
            }}
          >
            {made.value ||
              `It is empty: the picture has nothing ${dark && !isWords ? 'light' : 'dark'} enough in it.`}
          </pre>
          {isWords &&
            [...words.trim()].length > 3 &&
            made.value &&
            made.value.split('\n').length < 7 && (
              <Notes notes={['So many letters need more signs in a line to be read.']} />
            )}
          {made.value && (
            <div className="mt-2 flex items-center gap-3">
              <CopyButton value={made.value} label="the text" className="readout text-[10px]">
                COPY
              </CopyButton>
              <SaveText text={made.value} name="text-art.txt" />
            </div>
          )}
          <Hint>
            It only keeps its shape in a typeface where all letters are as wide as each other, as in
            code and terminals.
          </Hint>
        </>
      )}
    </LiveLayout>
  )
}
