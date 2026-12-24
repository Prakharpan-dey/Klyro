import { useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowsClockwiseIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { Choices } from '@/components/tool/Choices'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Notes } from '@/components/tool/LiveText'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { Button } from '@/components/ui/button'
import { ratioText } from '@/ops/design/colour/contrast'
import {
  blobRadius,
  buttonColours,
  buttonContrast,
  buttonCss,
  glassCss,
  radiusCss,
  shadowCss,
  shadowValue,
  SHADOW_IDEAS,
  withAlpha,
  type ButtonStyle,
  type Corners,
  type Glass,
  type Shadow,
} from '@/ops/design/css/effects'
import { ColourField } from '@/components/tool/ColourField'
import { CssResult } from '../_shared/CssResult'
import { SliderField } from '@/components/tool/SliderField'
import { meta } from './meta'

type Part = 'shadow' | 'corners' | 'glass' | 'button'
const MOST = 6

/** What a part puts into the page: its settings, how it looks, and its CSS. */
interface Made {
  settings: ReactNode
  shown: ReactNode
  css: string
  notes?: string[]
}

const stage =
  'mt-3.5 flex min-h-72 items-center justify-center overflow-hidden border border-line p-10'

function useShadow(): Made {
  const [on, setOn] = useState<'box' | 'text'>('box')
  const [shadows, setShadows] = useState<Shadow[]>(SHADOW_IDEAS[0].shadows)
  const [at, setAt] = useState(0)
  const [paper, setPaper] = useState('#f3f4f7')
  const text = on === 'text'
  const now = Math.min(at, shadows.length - 1)
  const shadow = shadows[now]
  const change = (value: Partial<Shadow>) =>
    setShadows(shadows.map((each, i) => (i === now ? { ...each, ...value } : each)))
  const idea = SHADOW_IDEAS.find((each) => JSON.stringify(each.shadows) === JSON.stringify(shadows))
  return {
    settings: (
      <>
        <Field label="On">
          <Segmented
            label="On"
            value={on}
            onChange={(next) => {
              setOn(next)
              // an outline or a shadow inside cannot be seen on letters
              if (
                next === 'text' &&
                shadows.every((each) => each.inside || !(each.blur || each.x || each.y))
              ) {
                setShadows(SHADOW_IDEAS[0].shadows)
                setAt(0)
              }
            }}
            options={[
              { value: 'box', label: 'A box' },
              { value: 'text', label: 'Text' },
            ]}
          />
        </Field>
        <Choices
          label="Start from"
          one
          options={SHADOW_IDEAS.filter(
            // letters know neither a larger shadow nor one inside
            ({ shadows: [first] }) => !text || (!first.inside && (first.blur || first.x)),
          ).map(({ name }) => ({ value: name, label: name }))}
          picked={idea ? [idea.name] : []}
          onChange={([name]) => {
            setShadows(SHADOW_IDEAS.find((each) => each.name === name)!.shadows)
            setAt(0)
          }}
        />
        <Field label="Shadows, one over the other">
          <div className="flex flex-wrap items-center gap-1.5">
            {shadows.map((_, i) => (
              <Button
                key={i}
                variant={i === now ? 'default' : 'outline'}
                size="icon-sm"
                aria-pressed={i === now}
                aria-label={`Shadow ${i + 1}`}
                onClick={() => setAt(i)}
              >
                {i + 1}
              </Button>
            ))}
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Another shadow"
              disabled={shadows.length >= MOST}
              onClick={() => {
                setShadows([
                  ...shadows,
                  {
                    ...shadow,
                    y: Math.min(60, shadow.y + 8),
                    blur: Math.min(120, shadow.blur + 12),
                  },
                ])
                setAt(shadows.length)
              }}
            >
              <PlusIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Take away shadow ${now + 1}`}
              disabled={shadows.length < 2}
              onClick={() => setShadows(shadows.filter((_, i) => i !== now))}
            >
              <XIcon />
            </Button>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-x-5 gap-y-4">
          <SliderField
            label="To the right"
            value={shadow.x}
            onChange={(x) => change({ x })}
            min={-60}
            max={60}
            unit=" px"
          />
          <SliderField
            label="Down"
            value={shadow.y}
            onChange={(y) => change({ y })}
            min={-60}
            max={60}
            unit=" px"
          />
          <SliderField
            label="Blur"
            value={shadow.blur}
            onChange={(blur) => change({ blur })}
            max={120}
            unit=" px"
          />
          {!text && (
            <SliderField
              label="Larger"
              value={shadow.spread}
              onChange={(spread) => change({ spread })}
              min={-40}
              max={40}
              unit=" px"
            />
          )}
          <SliderField
            label="Strength"
            value={shadow.strength}
            onChange={(strength) => change({ strength })}
            max={100}
            unit="%"
          />
        </div>
        <ColourField
          key={now}
          id="ce-shadow"
          label="Colour of the shadow"
          value={shadow.colour}
          onChange={(colour) => change({ colour })}
        />
        {!text && (
          <SwitchRow
            id="ce-inside"
            label="Inside the box"
            checked={shadow.inside}
            onChange={(inside) => change({ inside })}
          />
        )}
        <ColourField id="ce-paper" label="What is behind it" value={paper} onChange={setPaper} />
      </>
    ),
    shown: (
      <div className={stage} style={{ background: paper }}>
        {text ? (
          <span
            className="text-5xl font-bold text-[#22252e]"
            style={{ textShadow: shadowValue(shadows, true) }}
          >
            Shadow
          </span>
        ) : (
          <div
            className="size-44 bg-white"
            style={{ borderRadius: 12, boxShadow: shadowValue(shadows) }}
          />
        )}
      </div>
    ),
    css: shadowCss(shadows, text),
  }
}

const CORNER_NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left']

function useCorners(): Made {
  const [shape, setShape] = useState<'corners' | 'blob'>('corners')
  const [corners, setCorners] = useState<Corners>([24, 24, 24, 24])
  const [same, setSame] = useState(true)
  const [unit, setUnit] = useState<'px' | '%'>('px')
  const [seed, setSeed] = useState(7)
  const [wild, setWild] = useState(60)
  const [colour, setColour] = useState('#3b6ef6')
  const css =
    shape === 'blob' ? `border-radius: ${blobRadius(seed, wild)};\n` : radiusCss(corners, unit)
  return {
    settings: (
      <>
        <Field label="Shape">
          <Segmented
            label="Shape"
            value={shape}
            onChange={setShape}
            options={[
              { value: 'corners', label: 'Round corners' },
              { value: 'blob', label: 'Blob' },
            ]}
          />
        </Field>
        {shape === 'corners' ? (
          <>
            <Field label="In">
              <Segmented
                label="In"
                value={unit}
                onChange={(next) => {
                  setUnit(next)
                  // half of it is as round as a box can get
                  if (next === '%') setCorners(corners.map((v) => Math.min(50, v)) as Corners)
                }}
                options={[
                  { value: 'px', label: 'Pixels' },
                  { value: '%', label: 'Percent' },
                ]}
              />
            </Field>
            <SwitchRow
              id="ce-same"
              label="All four alike"
              checked={same}
              onChange={(next) => {
                setSame(next)
                if (next) setCorners(corners.map(() => corners[0]) as Corners)
              }}
            />
            <div className="grid grid-cols-2 gap-x-5 gap-y-4">
              {(same ? ['Round'] : CORNER_NAMES).map((name, i) => (
                <SliderField
                  key={name}
                  label={name}
                  value={corners[i]}
                  onChange={(v) =>
                    setCorners(corners.map((old, k) => (same || k === i ? v : old)) as Corners)
                  }
                  max={unit === '%' ? 50 : 100}
                  unit={unit === '%' ? '%' : ' px'}
                />
              ))}
            </div>
          </>
        ) : (
          <>
            <SliderField label="How uneven" value={wild} onChange={setWild} max={100} unit="%" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSeed(Math.floor(Math.random() * 2 ** 31))}
              className="self-start tracking-[0.1em]"
            >
              <ArrowsClockwiseIcon data-icon="inline-start" />
              ANOTHER SHAPE
            </Button>
          </>
        )}
        <ColourField id="ce-shape" label="Colour here" value={colour} onChange={setColour} />
      </>
    ),
    shown: (
      <div className={`${stage} bg-[#f3f4f7]`}>
        <div className="size-52" style={{ background: colour, borderRadius: css.slice(15, -2) }} />
      </div>
    ),
    css,
  }
}

function useGlass(): Made {
  const [glass, setGlass] = useState<Glass>({
    colour: '#ffffff',
    cover: 22,
    blur: 14,
    saturation: 150,
    radius: 18,
    edge: true,
  })
  const change = (value: Partial<Glass>) => setGlass({ ...glass, ...value })
  const filter = `blur(${glass.blur}px) saturate(${glass.saturation}%)`
  const style: CSSProperties = {
    background: withAlpha(glass.colour, glass.cover),
    backdropFilter: filter,
    WebkitBackdropFilter: filter,
    borderRadius: glass.radius,
    border: glass.edge
      ? `1px solid ${withAlpha(glass.colour, Math.min(100, glass.cover + 20))}`
      : undefined,
  }
  return {
    settings: (
      <>
        <ColourField
          id="ce-glass"
          label="Colour of the glass"
          value={glass.colour}
          onChange={(colour) => change({ colour })}
        />
        <div className="grid grid-cols-2 gap-x-5 gap-y-4">
          <SliderField
            label="Cover"
            value={glass.cover}
            onChange={(cover) => change({ cover })}
            max={100}
            unit="%"
          />
          <SliderField
            label="Blur"
            value={glass.blur}
            onChange={(blur) => change({ blur })}
            max={40}
            unit=" px"
          />
          <SliderField
            label="Glow"
            value={glass.saturation}
            onChange={(saturation) => change({ saturation })}
            min={100}
            max={250}
            step={10}
            unit="%"
          />
          <SliderField
            label="Round corners"
            value={glass.radius}
            onChange={(radius) => change({ radius })}
            max={60}
            unit=" px"
          />
        </div>
        <SwitchRow
          id="ce-edge"
          label="A thin light edge"
          checked={glass.edge}
          onChange={(edge) => change({ edge })}
        />
      </>
    ),
    shown: (
      <div className={`${stage} relative bg-[linear-gradient(120deg,#3b6ef6,#e0479e_55%,#ffb300)]`}>
        <div className="absolute top-8 left-10 size-24 [border-radius:50%] bg-[#ffe27a]" />
        <div className="absolute right-12 bottom-6 size-32 [border-radius:50%] bg-[#19b89c]" />
        <div className="relative w-64 p-6 text-[#14161c]" style={style}>
          <p className="text-lg font-semibold">Frosted glass</p>
          <p className="mt-1.5 text-[13px]">What is behind it shows through, out of focus.</p>
        </div>
      </div>
    ),
    css: glassCss(glass),
    notes:
      glass.cover < 40
        ? ['With little cover, check that words on it can be read wherever it may stand.']
        : [],
  }
}

function useButton(): Made {
  const [style, setStyle] = useState<ButtonStyle>({
    back: '#3b5bdb',
    text: '#ffffff',
    size: 16,
    padX: 22,
    padY: 12,
    radius: 8,
    look: 'filled',
    bold: true,
  })
  const [words, setWords] = useState('Get started')
  const [state, setState] = useState<'rest' | 'hover' | 'press'>('rest')
  const change = (value: Partial<ButtonStyle>) => setStyle({ ...style, ...value })
  const colours = buttonColours(style)
  const ratio = buttonContrast(style)
  const high = style.size * 1.25 + 2 * style.padY + (colours.edge ? 4 : 0)
  const notes = [
    ...(ratio < 4.5 ? [`The words reach a contrast of ${ratioText(ratio)}. Text needs 4.5.`] : []),
    ...(high < 24 ? ['It is lower than 24 pixels, which is hard to hit with a finger.'] : []),
  ]
  return {
    settings: (
      <>
        <Field label="Look">
          <Segmented
            label="Look"
            value={style.look}
            onChange={(look) => change({ look })}
            options={[
              { value: 'filled', label: 'Filled' },
              { value: 'outline', label: 'Outline' },
              { value: 'soft', label: 'Soft' },
            ]}
          />
        </Field>
        <TextField id="ce-words" label="Words" value={words} onChange={setWords} />
        <ColourField
          id="ce-button"
          label="Colour"
          value={style.back}
          onChange={(back) => change({ back })}
        />
        {style.look === 'filled' && (
          <ColourField
            id="ce-ink"
            label="Words on it"
            value={style.text}
            onChange={(text) => change({ text })}
          />
        )}
        <div className="grid grid-cols-2 gap-x-5 gap-y-4">
          <SliderField
            label="Text size"
            value={style.size}
            onChange={(size) => change({ size })}
            min={11}
            max={32}
            unit=" px"
          />
          <SliderField
            label="Round corners"
            value={style.radius}
            onChange={(radius) => change({ radius })}
            max={50}
            unit=" px"
          />
          <SliderField
            label="Room at the sides"
            value={style.padX}
            onChange={(padX) => change({ padX })}
            min={4}
            max={60}
            unit=" px"
          />
          <SliderField
            label="Room above"
            value={style.padY}
            onChange={(padY) => change({ padY })}
            min={2}
            max={30}
            unit=" px"
          />
        </div>
        <SwitchRow
          id="ce-bold"
          label="Bold"
          checked={style.bold}
          onChange={(bold) => change({ bold })}
        />
      </>
    ),
    shown: (
      <>
        <div className={`${stage} bg-white`}>
          <button
            type="button"
            onPointerEnter={() => setState('hover')}
            onPointerLeave={() => setState('rest')}
            onPointerDown={() => setState('press')}
            onPointerUp={() => setState('hover')}
            className="max-w-full break-words outline-offset-2 focus-visible:outline-[3px]"
            style={{
              padding: `${style.padY}px ${style.padX}px`,
              borderRadius: style.radius,
              border: colours.edge ? `2px solid ${colours.edge}` : 0,
              background: { rest: colours.back, hover: colours.hover, press: colours.press }[state],
              color: colours.ink,
              font: `${style.bold ? 600 : 400} ${style.size}px / 1.25 system-ui, sans-serif`,
              outlineColor: style.back,
            }}
          >
            {words || 'Button'}
          </button>
        </div>
      </>
    ),
    css: buttonCss(style),
    notes,
  }
}

export default function CssEffectsTool() {
  const [part, setPart] = useState<Part>('shadow')
  // each keeps its settings while another one is looked at
  const parts: Record<Part, Made> = {
    shadow: useShadow(),
    corners: useCorners(),
    glass: useGlass(),
    button: useButton(),
  }
  const { settings, shown, css, notes = [] } = parts[part]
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
                { value: 'shadow', label: 'Shadow' },
                { value: 'corners', label: 'Corners' },
                { value: 'glass', label: 'Glass' },
                { value: 'button', label: 'Button' },
              ]}
            />
          </Field>
          {settings}
        </>
      }
      footnote="Made in this tab"
    >
      {shown}
      <Notes notes={notes} />
      <CssResult css={css} name={part} />
    </LiveLayout>
  )
}
