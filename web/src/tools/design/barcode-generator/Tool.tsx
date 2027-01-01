import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Choices } from '@/components/tool/Choices'
import { ColourInput } from '@/components/tool/EditPreview'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem, SaveText } from '@/components/tool/LiveText'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { attempt } from '@/lib/attempt'
import { saveZip } from '@/lib/download'
import { contrast } from '@/ops/design/colour/contrast'
import { readColour } from '@/ops/design/colour/space'
import { BARCODES, barcodeSvg, makeBarcode, type BarcodeKind } from '@/ops/design/make/barcode'
import { setDpi } from '@/ops/image/formats/dpi'
import { SavePicture } from '@/components/tool/SavePicture'
import { SliderField } from '@/components/tool/SliderField'
import { svgToPng } from '@/lib/svgPicture'
import { meta } from './meta'

const MOST = 500
const SHOWN = 24
const DPI = 600

/** A PNG that says how large it is in print, without which it would come out six times as wide. */
async function printable(svg: string, wide: number, paper: string): Promise<Blob> {
  const png = await svgToPng(svg, Math.round((wide * DPI) / 25.4), paper)
  const { bytes } = setDpi(new Uint8Array(await png.arrayBuffer()), DPI)
  return new Blob([bytes as BlobPart], { type: 'image/png' })
}

/** A name a file can have, from whatever the code holds. */
const fileName = (text: string, i: number) =>
  `${i + 1}-${text.replace(/[^\w-]+/g, '_').slice(0, 40)}`

export default function BarcodeGeneratorTool() {
  const [kind, setKind] = useState<BarcodeKind>('ean13')
  const [text, setText] = useState(BARCODES[0].example)
  const [size, setSize] = useState(100)
  const [high, setHigh] = useState(0)
  const [words, setWords] = useState(true)
  const [ink, setInk] = useState('#000000')
  const [paper, setPaper] = useState('#ffffff')
  const about = BARCODES.find(({ value }) => value === kind)!

  const lines = useMemo(() => text.split(/\r?\n/).filter((line) => line.trim()), [text])
  const made = useMemo(
    () =>
      lines.slice(0, MOST).map((line) => ({
        line,
        ...attempt(() => {
          const code = makeBarcode(kind, line)
          return { code, ...barcodeSvg(code, { size, high: high || undefined, words, ink, paper }) }
        }),
      })),
    [lines, kind, size, high, words, ink, paper],
  )
  const good = made.flatMap(({ value }) => (value ? [value] : []))
  const bad = made.filter(({ problem }) => problem)
  const [one] = good
  const dark = readColour(ink)!.rgb
  const light = readColour(paper)!.rgb
  const strong = contrast(dark, light)
  const notes = [
    // scanners look with red light, in which red is as good as white
    ...(strong < 4.5 || dark[0] > 120 || light[0] < 170
      ? [
          'Scanners shine red light on it, so the bars have to be dark and not red, on white, yellow, red or another ground with much red in it.',
        ]
      : []),
    ...(contrast(dark, [0, 0, 0]) > contrast(light, [0, 0, 0])
      ? ['Light bars on a dark ground are not read by most scanners.']
      : []),
    ...(high && high < 8 * (size / 100)
      ? ['Bars this low are hard to hit with a scanner held in the hand.']
      : []),
    ...(good.some(({ code }) => code.text !== code.text.trim())
      ? ['There is a space at the beginning or end, and the barcode holds it too.']
      : []),
    ...(size < 80 ? ['Below 80% many shop scanners fail. Print one and try it.'] : []),
  ]
  const files = () =>
    good.map(
      ({ svg, code }, i) =>
        new File([svg], `${fileName(code.text, i)}.svg`, { type: 'image/svg+xml' }),
    )

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Choices
            label="Kind"
            one
            options={BARCODES}
            picked={[kind]}
            onChange={([next]) => {
              // an example of the last kind would only be a mistake in the next one
              if (text === about.example)
                setText(BARCODES.find(({ value }) => value === next)!.example)
              setKind(next)
            }}
          />
          <p className="-mt-3 font-sans text-[12px] leading-relaxed text-faint">{about.about}</p>
          <Field label="What it holds, one to a line" htmlFor="bg-text">
            <Textarea
              id="bg-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              spellCheck={false}
              autoComplete="off"
              className="max-h-72 min-h-24 font-mono text-[13px]"
            />
          </Field>
          <div className="grid grid-cols-2 gap-x-5 gap-y-4">
            <SliderField
              label="Size"
              value={size}
              onChange={setSize}
              min={50}
              max={300}
              step={5}
              unit="%"
            />
            <SliderField
              label="Bar height"
              value={high}
              onChange={setHigh}
              max={60}
              unit=" mm"
              shown={high ? undefined : 'Usual'}
            />
          </div>
          <SwitchRow
            id="bg-words"
            label="Digits or letters under it"
            checked={words}
            onChange={setWords}
          />
          <div className="flex flex-wrap gap-6">
            <Field label="Bars">
              <ColourInput value={ink} onChange={setInk} label="Colour of the bars" />
            </Field>
            <Field label="Ground">
              <ColourInput value={paper} onChange={setPaper} label="Colour of the ground" />
            </Field>
          </div>
        </>
      }
      resultMeta={
        one ? (
          <span className="text-local">{`${one.width.toFixed(1)} × ${one.height.toFixed(1)} mm`}</span>
        ) : undefined
      }
      footnote="Drawn in this tab"
    >
      {!lines.length ? (
        <Hint>Type what the barcode should hold.</Hint>
      ) : (
        <>
          {bad.slice(0, 5).map(({ line, problem }) => (
            <Problem key={line}>{lines.length > 1 ? `${line}: ${problem}` : problem}</Problem>
          ))}
          {bad.length > 5 && <Hint>And {bad.length - 5} more lines like that.</Hint>}
          {good.length > 0 && (
            <>
              <ul
                aria-label="The barcodes"
                className="mt-3.5 flex flex-wrap justify-center gap-4 border border-line p-5"
                style={{ background: paper }}
              >
                {good.slice(0, SHOWN).map(({ svg, code }, i) => (
                  <li key={i} className="max-w-full">
                    <img
                      src={`data:image/svg+xml,${encodeURIComponent(svg)}`}
                      alt={`${about.label} barcode for ${code.text}`}
                      className="max-w-full"
                    />
                  </li>
                ))}
              </ul>
              <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
                {good.length > SHOWN
                  ? `The first ${SHOWN} of ${good.length}`
                  : good.length === 1
                    ? `Holds ${one.code.text}`
                    : `${good.length} barcodes`}
                {lines.length > MOST && ` · only the first ${MOST} lines are used`}
              </p>
              <Notes notes={notes} />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {good.length === 1 ? (
                  <>
                    <SaveText
                      text={one.svg}
                      name={`barcode-${fileName(one.code.text, 0).slice(2)}.svg`}
                      type="image/svg+xml"
                    >
                      SAVE SVG
                    </SaveText>
                    <SavePicture
                      name={`barcode-${fileName(one.code.text, 0).slice(2)}.png`}
                      make={() => printable(one.svg, one.width, paper)}
                    >
                      SAVE PNG
                    </SavePicture>
                  </>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void saveZip(files(), 'barcodes.zip')}
                    className="tracking-[0.1em]"
                  >
                    SAVE ALL (.ZIP)
                  </Button>
                )}
              </div>
              <Hint>
                Both print at their true size when the printer is set to 100%. Leave the empty
                border around it, as scanners need it.
                {(kind === 'ean13' || kind === 'upca' || kind === 'ean8') &&
                  ' Numbers for goods sold in shops are given out by GS1; made-up ones may belong to somebody else.'}
              </Hint>
            </>
          )}
        </>
      )}
    </LiveLayout>
  )
}
