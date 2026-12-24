import { useEffect, useState } from 'react'
import { ArrowsDownUpIcon, CheckIcon, XIcon } from '@phosphor-icons/react'
import { Dropzone } from '@/components/console/Dropzone'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useRasterUrl } from '@/hooks/useRasterUrl'
import { cn } from '@/lib/utils'
import { contrast, fixContrast, layOver, ratioText, RULES } from '@/ops/design/colour/contrast'
import { mixups, pictureAs, seenAs, SIGHTS, type Sight } from '@/ops/design/colour/blindness'
import { hexOf, readColour, type Rgb } from '@/ops/design/colour/space'
import type { Raster } from '@/ops/image/engine/pixels'
import { decodeImage } from '@/ops/image/engine/raster'
import { IMAGE_ACCEPT } from '@/tools/types'
import { ColourField } from '@/components/tool/ColourField'
import { meta } from './meta'

/** Pictures are looked at this large; more could not be told apart on a screen. */
const SIDE = 1400
const MOST = 24
const PAIRS = 12

function useContrast() {
  const [text, setText] = useState('#7a7f8c')
  const [back, setBack] = useState('#ffffff')
  // how much of each covers what is behind it
  const [cover, setCover] = useState({ text: 1, back: 1 })
  const ground = layOver({ rgb: readColour(back)!.rgb, alpha: cover.back }, [255, 255, 255])
  const ink = layOver({ rgb: readColour(text)!.rgb, alpha: cover.text }, ground)
  const thin = cover.text < 1 || cover.back < 1
  const pickText = (hex: string, alpha = 1) => {
    setText(hex)
    setCover({ ...cover, text: alpha })
  }
  const pickBack = (hex: string, alpha = 1) => {
    setBack(hex)
    setCover({ ...cover, back: alpha })
  }
  const ratio = contrast(ink, ground)
  const wanted = ratio < 4.5 ? 4.5 : ratio < 7 ? 7 : undefined
  const under = (made: Rgb) => layOver({ rgb: readColour(text)!.rgb, alpha: cover.text }, made)
  const fixes = wanted
    ? [
        { what: 'text', hex: fixContrast(ink, ground, wanted), set: pickText },
        { what: 'background', hex: fixContrast(ground, under, wanted), set: pickBack },
      ].filter((fix) => fix.hex)
    : []
  return {
    settings: (
      <>
        <ColourField
          id="cc-text"
          label="Text"
          value={text}
          alpha={cover.text}
          onChange={pickText}
        />
        <ColourField
          id="cc-back"
          label="Background"
          value={back}
          alpha={cover.back}
          onChange={pickBack}
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setText(back)
            setBack(text)
            setCover({ text: cover.back, back: cover.text })
          }}
          className="self-start tracking-[0.1em]"
        >
          <ArrowsDownUpIcon data-icon="inline-start" />
          SWAP
        </Button>
      </>
    ),
    result: (
      <>
        <div
          className="mt-3.5 border border-line p-5 font-sans"
          style={{ background: hexOf(ground), color: hexOf(ink) }}
        >
          <p className="text-[28px] leading-tight font-semibold">Large text</p>
          <p className="mt-2 text-[16px]">Ordinary text, as most of a page is written in.</p>
          <p className="mt-1 text-[12px]">Small print, which suffers first.</p>
        </div>
        {thin && (
          <Hint>See-through colours are counted as they look, with white behind everything.</Hint>
        )}
        <p role="status" className="mt-3.5 font-display text-3xl text-foreground">
          {ratioText(ratio)}{' '}
          <span className="font-sans text-[13px] text-dim">to 1, of at most 21</span>
        </p>
        <ul className="mt-3 border border-line-soft">
          {RULES.map(({ name, least, level }) => {
            const ok = ratio >= least
            return (
              <li
                key={name}
                className="flex items-center gap-3 border-b border-line-soft px-3 py-2 last:border-0"
              >
                {ok ? (
                  <CheckIcon aria-hidden className="text-local" />
                ) : (
                  <XIcon aria-hidden className="text-destructive" />
                )}
                <span className="min-w-0 flex-1 font-sans text-[12.5px] text-soft">{name}</span>
                <span className="readout text-[10px] text-faint">
                  {level} · {least}
                </span>
                <span
                  className={cn(
                    'w-14 text-right font-sans text-[12px]',
                    ok ? 'text-local' : 'text-destructive',
                  )}
                >
                  {ok ? 'Passes' : 'Fails'}
                </span>
              </li>
            )
          })}
        </ul>
        {wanted && (
          <div className="mt-4">
            <p className="font-sans text-[12.5px] text-soft">
              {fixes.length
                ? `The nearest that reaches ${wanted}, in the same hue:`
                : `Neither of the two can reach ${wanted} by getting lighter or darker. Change both.`}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {fixes.map(({ what, hex, set }) => (
                <Button key={what} variant="outline" size="sm" onClick={() => set(hex!)}>
                  <span
                    aria-hidden
                    className="size-3.5 border border-line"
                    style={{ background: hex }}
                  />
                  Make the {what} {hex}
                </Button>
              ))}
            </div>
          </div>
        )}
      </>
    ),
  }
}

function Seen({ raster, sight }: { raster: Raster; sight: Sight }) {
  // worked out once for each picture, as it takes a moment
  const [made] = useState(() => pictureAs(raster, sight))
  const url = useRasterUrl(made)
  const { label, about } = SIGHTS.find(({ value }) => value === sight)!
  return (
    <figure className="min-w-0">
      {url && (
        <img
          src={url}
          alt={`The picture as seen with ${label.toLowerCase()}`}
          className="block w-full border border-line-soft"
        />
      )}
      <figcaption className="mt-1.5 font-sans text-[12px] text-soft">
        {label} <span className="text-faint">· {about}</span>
      </figcaption>
    </figure>
  )
}

function useBlindness() {
  const [list, setList] = useState('#d62728\n#8c7a1a\n#1f77b4\n#2ca02c')
  const [file, setFile] = useState<File>()
  const [read, setRead] = useState<{ file: File; raster?: Raster; error?: string }>()
  useEffect(() => {
    if (!file) return
    let live = true
    decodeImage(file, SIDE).then(
      ({ raster }) => live && setRead({ file, raster }),
      () => live && setRead({ file, error: `${file.name} could not be read as a picture` }),
    )
    return () => {
      live = false
    }
  }, [file])
  const now = read?.file === file ? read : undefined

  const lines = list
    .split(/[\n;]+/)
    .map((line) => line.trim().replace(/,$/, ''))
    .filter(Boolean)
  const colours = lines.map((line) => ({ line, colour: readColour(line) }))
  const wrong = colours.filter(({ colour }) => !colour).map(({ line }) => line)
  const every = colours.flatMap(({ colour }) =>
    colour ? [hexOf(layOver(colour, [255, 255, 255]))] : [],
  )
  const good = every.slice(0, MOST)
  const pairs = mixups(good)
  return {
    settings: (
      <>
        <Field label="Colours, one to a line" htmlFor="cc-list">
          <Textarea
            id="cc-list"
            value={list}
            onChange={(e) => setList(e.target.value)}
            rows={6}
            spellCheck={false}
            className="max-h-60 min-h-28 font-mono text-[12px]"
          />
          {every.length > MOST && (
            <p role="status" className="font-sans text-[12px] text-egress">
              The first {MOST} of {every.length} are used.
            </p>
          )}
          {colours.some(({ colour }) => colour && colour.alpha < 1) && (
            <Hint>See-through colours are taken as they look on white.</Hint>
          )}
          {wrong.length > 0 && (
            <p role="status" className="font-sans text-[12px] text-egress">
              Not a colour: {wrong.slice(0, 3).join(', ')}
            </p>
          )}
        </Field>
        <Field label="Or a picture">
          <Dropzone
            accept={IMAGE_ACCEPT}
            multiple={false}
            onFiles={([next]) => setFile(next)}
            hint="A chart, a map or a screen of your app"
          />
          {file && (
            <button
              type="button"
              onClick={() => setFile(undefined)}
              className="self-start readout text-[10px] text-local hover:text-foreground"
            >
              {file.name} · take it away
            </button>
          )}
        </Field>
      </>
    ),
    result: good.length ? (
      <>
        <div className="mt-3.5 overflow-x-auto">
          <table className="w-full border-collapse font-sans text-[12px] text-soft">
            <tbody>
              {[undefined, ...SIGHTS].map((sight) => (
                <tr key={sight?.value ?? 'all'}>
                  <th
                    scope="row"
                    title={sight?.about}
                    className="w-24 py-1 pr-3 text-left font-normal"
                  >
                    {sight?.label ?? 'Most people'}
                  </th>
                  {good.map((hex, i) => {
                    const seen = sight ? hexOf(seenAs(readColour(hex)!.rgb, sight.value)) : hex
                    return (
                      <td key={i} className="p-0.5">
                        <span
                          role="img"
                          aria-label={seen}
                          title={seen}
                          className="block h-9 min-w-7 border border-line-soft"
                          style={{ background: seen }}
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pairs.length ? (
          <div role="status" className="mt-3.5 font-sans text-[12.5px] text-egress">
            <p>Hard to tell apart:</p>
            <ul className="mt-1.5 flex flex-col gap-1">
              {pairs.slice(0, PAIRS).map(({ one, other, sight }, i) => (
                <li key={i} className="flex items-center gap-2 text-soft">
                  <span
                    aria-hidden
                    className="size-4 border border-line"
                    style={{ background: one }}
                  />
                  <span
                    aria-hidden
                    className="size-4 border border-line"
                    style={{ background: other }}
                  />
                  <span className="font-mono text-[11.5px]">
                    {one} and {other}
                  </span>
                  <span className="text-faint">
                    {SIGHTS.find(({ value }) => value === sight)?.label.toLowerCase() ??
                      'alike to everybody'}
                  </span>
                </li>
              ))}
            </ul>
            {pairs.length > PAIRS && (
              <p className="mt-1.5 text-faint">And {pairs.length - PAIRS} more pairs.</p>
            )}
            <p className="mt-2 text-faint">
              Make one lighter, or add a label or a pattern, so that colour is not all there is.
            </p>
          </div>
        ) : (
          good.length > 1 && (
            <p role="status" className="mt-3.5 font-sans text-[12.5px] text-local">
              All of them can be told apart by nearly everybody.
            </p>
          )
        )}
      </>
    ) : (
      <Hint>Type a colour or two, and how others see them shows here.</Hint>
    ),
    below: file && (
      <Panel label="C · The picture" tone="deep">
        {now?.error ? (
          <Problem>{now.error}</Problem>
        ) : now?.raster ? (
          <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {SIGHTS.map(({ value }) => (
              <Seen
                key={`${value} ${file.name} ${file.size} ${file.lastModified}`}
                raster={now.raster!}
                sight={value}
              />
            ))}
          </div>
        ) : (
          <Hint>Reading…</Hint>
        )}
      </Panel>
    ),
  }
}

export default function ContrastCheckerTool() {
  const [part, setPart] = useState<'contrast' | 'blindness'>('contrast')
  const one = useContrast()
  const two = useBlindness()
  const shown = part === 'contrast' ? { ...one, below: undefined } : two
  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Check">
            <Segmented
              label="Check"
              value={part}
              onChange={setPart}
              options={[
                { value: 'contrast', label: 'Contrast' },
                { value: 'blindness', label: 'Colour blindness' },
              ]}
            />
          </Field>
          {shown.settings}
        </>
      }
      below={shown.below}
      footnote="Worked out in this tab"
    >
      {shown.result}
    </LiveLayout>
  )
}
