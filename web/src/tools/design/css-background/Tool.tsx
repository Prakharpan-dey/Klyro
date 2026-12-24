import { useState, type CSSProperties } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { Choices } from '@/components/tool/Choices'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { SaveText } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { numberIn } from '@/lib/numberIn'
import { gradientCss, gradientPicture, gradientSvg, type Gradient } from '@/ops/design/css/gradient'
import {
  latticeOf,
  patternCss,
  PATTERNS,
  patternSvg,
  type PatternOptions,
} from '@/ops/design/css/pattern'
import { encodeImage } from '@/ops/image/engine/raster'
import { CssResult } from '../_shared/CssResult'
import { SavePicture } from '@/components/tool/SavePicture'
import { SliderField } from '@/components/tool/SliderField'
import { svgToPng } from '@/lib/svgPicture'
import { meta } from './meta'

const MOST = 8
let made = 0
const withId = <T,>(item: T) => ({ ...item, id: ++made })

/** CSS as text, turned into what React wants, so that the preview is the very same CSS. */
function styleOf(css: string): CSSProperties {
  const style: Record<string, string> = {}
  for (const line of css.trim().split(/;\n?/)) {
    const at = line.indexOf(':')
    if (at < 0) continue
    const key = line
      .slice(0, at)
      .trim()
      .replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())
    const value = line.slice(at + 1).trim()
    if (key === 'background' && !CSS.supports('background', value)) continue
    style[key] = value
  }
  return style
}

const colourBox = 'h-8 w-10 shrink-0 cursor-pointer border border-input bg-transparent'

export default function CssBackgroundTool() {
  const [part, setPart] = useState<'gradient' | 'pattern'>('gradient')
  const [kind, setKind] = useState<Gradient['kind']>('linear')
  const [angle, setAngle] = useState(135)
  const [smooth, setSmooth] = useState(true)
  const [stops, setStops] = useState(() => [
    withId({ colour: '#3b6ef6', at: 0 }),
    withId({ colour: '#e0479e', at: 100 }),
  ])
  const [base, setBase] = useState('#0b1630')
  const [spots, setSpots] = useState(() => [
    withId({ colour: '#3b6ef6', x: 15, y: 20 }),
    withId({ colour: '#e0479e', x: 85, y: 25 }),
    withId({ colour: '#19b89c', x: 50, y: 95 }),
  ])
  const [pattern, setPattern] = useState<PatternOptions>({
    kind: 'stripes',
    back: '#ffffff',
    front: '#3b6ef6',
    size: 24,
    weight: 50,
    angle: 45,
  })
  const [width, setWidth] = useState('1600')
  const [height, setHeight] = useState('900')
  const wide = numberIn(width, 16, 4096)
  const high = numberIn(height, 16, 4096)

  const gradient: Gradient = { kind, angle, smooth, stops, base, spots }
  const isGradient = part === 'gradient'
  const css = isGradient ? gradientCss(gradient) : patternCss(pattern)
  const svg =
    wide && high
      ? isGradient
        ? gradientSvg(gradient, wide, high)
        : patternSvg(pattern, wide, high)
      : undefined
  const change = (value: Partial<PatternOptions>) => setPattern({ ...pattern, ...value })
  const turns = kind === 'linear' || kind === 'conic'

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Make">
            <Segmented
              label="Make"
              value={part}
              onChange={setPart}
              options={[
                { value: 'gradient', label: 'Gradient' },
                { value: 'pattern', label: 'Pattern' },
              ]}
            />
          </Field>
          {isGradient ? (
            <>
              <Field label="Shape">
                <Segmented
                  label="Shape"
                  value={kind}
                  onChange={setKind}
                  options={[
                    { value: 'linear', label: 'Straight' },
                    { value: 'radial', label: 'Round' },
                    { value: 'conic', label: 'Cone' },
                    { value: 'mesh', label: 'Mixed' },
                  ]}
                />
              </Field>
              {turns && (
                <SliderField
                  label="Direction"
                  value={angle}
                  onChange={setAngle}
                  max={360}
                  unit="°"
                />
              )}
              {kind === 'mesh' ? (
                <Field label="Colours">
                  <div className="flex flex-col gap-3">
                    <label className="flex items-center gap-2 font-sans text-[12px] text-soft">
                      <input
                        type="color"
                        value={base}
                        onChange={(e) => setBase(e.target.value)}
                        className={colourBox}
                      />
                      Behind all of them
                    </label>
                    {spots.map(({ id, colour, x, y }, i) => {
                      const set = (value: { colour?: string; x?: number; y?: number }) =>
                        setSpots(
                          spots.map((spot) => (spot.id === id ? { ...spot, ...value } : spot)),
                        )
                      return (
                        <div key={id} className="flex items-center gap-3">
                          <input
                            type="color"
                            value={colour}
                            onChange={(e) => set({ colour: e.target.value })}
                            aria-label={`Colour ${i + 1}`}
                            className={colourBox}
                          />
                          <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
                            <Slider
                              min={0}
                              max={100}
                              value={[x]}
                              onValueChange={([v]) => set({ x: v })}
                              aria-label={`Colour ${i + 1}, from the left`}
                            />
                            <Slider
                              min={0}
                              max={100}
                              value={[y]}
                              onValueChange={([v]) => set({ y: v })}
                              aria-label={`Colour ${i + 1}, from the top`}
                            />
                          </div>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={spots.length < 2}
                            onClick={() => setSpots(spots.filter((spot) => spot.id !== id))}
                            aria-label={`Take away colour ${i + 1}`}
                          >
                            <XIcon />
                          </Button>
                        </div>
                      )
                    })}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={spots.length >= MOST}
                      onClick={() =>
                        setSpots([...spots, withId({ colour: '#ffb300', x: 50, y: 50 })])
                      }
                      className="self-start tracking-[0.1em]"
                    >
                      <PlusIcon data-icon="inline-start" />
                      ANOTHER COLOUR
                    </Button>
                  </div>
                </Field>
              ) : (
                <>
                  <Field label="Colours">
                    <div className="flex flex-col gap-3">
                      {stops.map(({ id, colour, at }, i) => {
                        const set = (value: { colour?: string; at?: number }) =>
                          setStops(
                            stops.map((stop) => (stop.id === id ? { ...stop, ...value } : stop)),
                          )
                        return (
                          <div key={id} className="flex items-center gap-3">
                            <input
                              type="color"
                              value={colour}
                              onChange={(e) => set({ colour: e.target.value })}
                              aria-label={`Colour ${i + 1}`}
                              className={colourBox}
                            />
                            <Slider
                              min={0}
                              max={100}
                              value={[at]}
                              onValueChange={([v]) => set({ at: v })}
                              aria-label={`Colour ${i + 1}, place`}
                              className="flex-1"
                            />
                            <span className="w-9 text-right readout text-[10px] text-soft">
                              {at}%
                            </span>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={stops.length < 3}
                              onClick={() => setStops(stops.filter((stop) => stop.id !== id))}
                              aria-label={`Take away colour ${i + 1}`}
                            >
                              <XIcon />
                            </Button>
                          </div>
                        )
                      })}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={stops.length >= MOST}
                        onClick={() => setStops([...stops, withId({ colour: '#ffb300', at: 50 })])}
                        className="self-start tracking-[0.1em]"
                      >
                        <PlusIcon data-icon="inline-start" />
                        ANOTHER COLOUR
                      </Button>
                    </div>
                  </Field>
                  <SwitchRow
                    id="cb-smooth"
                    label="Mix colours as an eye would"
                    checked={smooth}
                    onChange={setSmooth}
                  />
                </>
              )}
            </>
          ) : (
            <>
              <Choices
                label="Pattern"
                one
                options={PATTERNS}
                picked={[pattern.kind]}
                onChange={([next]) => change({ kind: next })}
              />
              <div className="flex gap-6">
                {(['back', 'front'] as const).map((side) => (
                  <label
                    key={side}
                    className="flex items-center gap-2 font-sans text-[12px] text-soft"
                  >
                    <input
                      type="color"
                      value={pattern[side]}
                      onChange={(e) => change({ [side]: e.target.value })}
                      className={colourBox}
                    />
                    {side === 'back' ? 'Background' : 'Pattern'}
                  </label>
                ))}
              </div>
              {pattern.kind !== 'grain' && (
                <SliderField
                  label="Size"
                  value={pattern.size}
                  onChange={(size) => change({ size })}
                  min={4}
                  max={120}
                  unit=" px"
                />
              )}
              {pattern.kind !== 'checks' && (
                <SliderField
                  label="Weight"
                  value={pattern.weight}
                  onChange={(weight) => change({ weight })}
                  min={5}
                  max={95}
                  unit="%"
                />
              )}
              {pattern.kind !== 'grain' && (
                <SliderField
                  label="Turned"
                  value={pattern.angle}
                  onChange={(next) => change({ angle: next })}
                  max={180}
                  step={5}
                  shown={`${Math.round(pattern.kind === 'stripes' ? pattern.angle : latticeOf(pattern.angle, pattern.size).angle)}°`}
                />
              )}
            </>
          )}
        </>
      }
      footnote="Made in this tab"
      below={undefined}
    >
      <div
        role="img"
        aria-label="What it looks like"
        className="mt-3.5 h-72 border border-line"
        style={styleOf(css)}
      />
      <CssResult css={css} name="background" />
      <div className="mt-5 grid grid-cols-2 gap-3">
        <NumberField
          id="cb-width"
          label="Picture width"
          value={width}
          onChange={setWidth}
          low={16}
          high={4096}
        />
        <NumberField
          id="cb-height"
          label="Picture height"
          value={height}
          onChange={setHeight}
          low={16}
          high={4096}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {wide && high && (
          <SavePicture
            name="background.png"
            make={() =>
              isGradient
                ? encodeImage(gradientPicture(gradient, wide, high), 'image/png')
                : svgToPng(patternSvg(pattern, wide, high), wide)
            }
          >
            SAVE PNG
          </SavePicture>
        )}
        {svg && (
          <SaveText text={svg} name="background.svg" type="image/svg+xml">
            SAVE SVG
          </SaveText>
        )}
        {isGradient && kind === 'conic' && (
          <span className="font-sans text-[12px] text-faint">
            SVG has no cone, so there is only a PNG.
          </span>
        )}
      </div>
    </LiveLayout>
  )
}
