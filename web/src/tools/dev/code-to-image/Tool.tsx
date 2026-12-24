import { useDeferredValue, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Choices } from '@/components/tool/Choices'
import { ColourField } from '@/components/tool/ColourField'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, SaveText } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SavePicture } from '@/components/tool/SavePicture'
import { SelectBox } from '@/components/tool/SelectBox'
import { SliderField } from '@/components/tool/SliderField'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { numberIn } from '@/lib/numberIn'
import { svgToPng } from '@/lib/svgPicture'
import { CODE_LANGUAGES, guessLanguage, type CodeLanguage } from '@/ops/dev/code/colour'
import { CODE_FONT, codeSvg, MOST_SIGNS, readLines, THEMES } from '@/ops/dev/code/picture'
import { meta } from './meta'

const EXAMPLE = `// the price of a basket, with tax
function total(items, tax = 0.18) {
  const sum = items.reduce((all, item) => all + item.price * item.count, 0)
  return Math.round(sum * (1 + tax))
}

console.log(total([{ price: 250, count: 2 }]))`

const BACKS: { name: string; colours?: [string, string] }[] = [
  { name: 'Dusk', colours: ['#3b5bdb', '#d6568c'] },
  { name: 'Sea', colours: ['#0f766e', '#38bdf8'] },
  { name: 'Peach', colours: ['#fb923c', '#f9a8d4'] },
  { name: 'Grey', colours: ['#cbd5e1', '#94a3b8'] },
  { name: 'See-through' },
  { name: 'My own' },
]
/** Past this the picture is higher than most programs can show. */
const MOST_LINES = 300
const MOST_SIDE = 16_000

let pen: CanvasRenderingContext2D | null
const measureIn = (size: number) => {
  pen ??= document.createElement('canvas').getContext('2d')
  const known = new Map<string, number>()
  pen!.font = `${size}px ${CODE_FONT}`
  const [thin, wide] = ['i', 'W'].map((sign) => pen!.measureText(sign.repeat(50)).width / 50)
  const even = Math.abs(thin - wide) < 0.01
  return (text: string) => {
    // every plain letter is as wide as the others, so most need no measuring
    if (even && /^[ -~]*$/.test(text)) return text.length * wide
    let own = known.get(text)
    if (own === undefined) {
      pen!.font = `${size}px ${CODE_FONT}`
      own = pen!.measureText(text).width
      known.set(text, own)
    }
    return own
  }
}

export default function CodeToImageTool() {
  const [code, setCode] = useState(EXAMPLE)
  const [language, setLanguage] = useState<CodeLanguage | 'guess'>('guess')
  const [theme, setTheme] = useState(THEMES[0].name)
  const [back, setBack] = useState(BACKS[0].name)
  const [own, setOwn] = useState('#ffffff')
  const [room, setRoom] = useState(48)
  const [size, setSize] = useState(16)
  const [numbers, setNumbers] = useState(true)
  const [first, setFirst] = useState('1')
  const [bar, setBar] = useState(true)
  const [title, setTitle] = useState('')
  const [marked, setMarked] = useState('')
  const settled = useDeferredValue(code)

  const guessed = useMemo(() => guessLanguage(settled), [settled])
  const used = language === 'guess' ? guessed : language
  const lines = settled.split(/\r\n?|\n/)
  const cut = lines.length > MOST_LINES
  const long = lines.some((line) => line.length > MOST_SIGNS)
  const made = useMemo(() => {
    if (!settled.trim()) return undefined
    const picked = BACKS.find(({ name }) => name === back)!
    return codeSvg(
      settled
        .split(/\r\n?|\n/)
        .slice(0, MOST_LINES)
        .join('\n'),
      {
        language: used,
        theme: THEMES.find(({ name }) => name === theme)!,
        back: back === 'My own' ? [own, own] : picked.colours,
        room,
        size,
        numbers,
        firstNumber: numberIn(first, 0, 99_999) ?? 1,
        bar,
        title,
        marked: readLines(marked),
      },
      measureIn(size),
    )
  }, [settled, used, theme, back, own, room, size, numbers, first, bar, title, marked])
  // twice as large, for sharp screens, unless that is more than a browser draws
  const double = made ? Math.min(2, MOST_SIDE / Math.max(made.width, made.height)) : 1

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <SourceBox
              label="Code"
              value={code}
              onChange={setCode}
              rows={13}
              most={1}
              placeholder="Paste some code"
            />
            <Field label="Language" htmlFor="ci-language">
              <SelectBox
                id="ci-language"
                value={language}
                onChange={setLanguage}
                options={[
                  {
                    value: 'guess',
                    label: `Guess: ${CODE_LANGUAGES.find(({ value }) => value === guessed)!.label}`,
                  },
                  ...CODE_LANGUAGES,
                ]}
              />
            </Field>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <Choices
              label="Colours"
              one
              options={THEMES.map(({ name }) => ({ value: name, label: name }))}
              picked={[theme]}
              onChange={([next]) => setTheme(next)}
            />
            <Choices
              label="Background"
              one
              options={BACKS.map(({ name }) => ({ value: name, label: name }))}
              picked={[back]}
              onChange={([next]) => setBack(next)}
            />
            {back === 'My own' && (
              <ColourField id="ci-own" label="Colour" value={own} onChange={setOwn} />
            )}
            <div className="grid grid-cols-2 gap-x-5 gap-y-4">
              <SliderField
                label="Room around it"
                value={room}
                onChange={setRoom}
                max={120}
                step={4}
                unit=" px"
              />
              <SliderField
                label="Letters"
                value={size}
                onChange={setSize}
                min={10}
                max={32}
                unit=" px"
              />
            </div>
            <SwitchRow id="ci-bar" label="Window with three dots" checked={bar} onChange={setBar} />
            <SwitchRow
              id="ci-numbers"
              label="Line numbers"
              checked={numbers}
              onChange={setNumbers}
            />
            <div className="grid grid-cols-2 gap-3">
              <NumberField
                id="ci-first"
                label="First line is"
                value={first}
                onChange={setFirst}
                low={0}
                high={99_999}
              />
              <TextField
                id="ci-marked"
                label="Mark lines"
                value={marked}
                onChange={setMarked}
                placeholder="3, 5-7"
              />
            </div>
            <TextField
              id="ci-title"
              label="Name on the window"
              value={title}
              onChange={setTitle}
              placeholder="basket.js"
            />
          </div>
        </div>
      }
      resultMeta={
        made && (
          <span className="text-local">
            {`${Math.round(made.width * double)} × ${Math.round(made.height * double)} px`}
          </span>
        )
      }
      footnote="Drawn in this tab"
    >
      {made ? (
        <>
          <Notes
            notes={[
              ...(cut
                ? [
                    `Only the first ${MOST_LINES} of ${lines.length.toLocaleString('en')} lines fit into one picture.`,
                  ]
                : []),
              ...(long
                ? [
                    `Lines are cut after ${MOST_SIGNS} signs. Break long ones first; the JavaScript formatter does it.`,
                  ]
                : []),
              ...(double < 2 ? ['It is too large to be drawn at twice its size.'] : []),
            ]}
          />
          <div
            className="mt-3.5 max-h-[640px] overflow-auto border border-line-soft"
            style={
              back === 'See-through'
                ? {
                    background:
                      'repeating-conic-gradient(var(--well) 0 25%, var(--panel) 0 50%) 0 0 / 16px 16px',
                  }
                : undefined
            }
          >
            <img
              src={`data:image/svg+xml,${encodeURIComponent(made.svg)}`}
              alt="The code as a picture"
              width={made.width}
              height={made.height}
              className="mx-auto block h-auto max-w-full"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <SavePicture
              name="code.png"
              make={() => svgToPng(made.svg, Math.round(made.width * double))}
            >
              SAVE PNG
            </SavePicture>
            <SaveText text={made.svg} name="code.svg" type="image/svg+xml">
              SAVE SVG
            </SaveText>
          </div>
          <Hint>
            PNG looks the same everywhere. SVG uses the typeface of the device it is opened on, so
            its letters can look a little different there.
          </Hint>
        </>
      ) : (
        <Hint>Paste some code, and its picture shows here.</Hint>
      )}
    </LiveLayout>
  )
}
