import { useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { Choices } from '@/components/tool/Choices'
import { CopyButton } from '@/components/tool/CopyButton'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, SaveText } from '@/components/tool/LiveText'
import { TextField } from '@/components/tool/TextField'
import { ValueRows } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { colorNotations } from '@/ops/image/formats/colorFormats'
import {
  cssName,
  HARMONIES,
  harmony,
  palettePicture,
  scaleOf,
  writePalette,
  type Harmony,
  type Named,
  type PaletteStyle,
} from '@/ops/design/colour/palette'
import {
  hexOf,
  hslText,
  mix,
  nearestName,
  oklchText,
  readColour,
  rgbToOklch,
} from '@/ops/design/colour/space'
import { pick } from '@/ops/dev/make/chance'
import { ColourField } from '@/components/tool/ColourField'
import { SliderField } from '@/components/tool/SliderField'
import { meta } from './meta'

const inkOn = (hex: string) => (rgbToOklch(readColour(hex)!.rgb).l > 0.65 ? '#000000' : '#ffffff')

/** Colours side by side; each can be copied, or taken as the one to go on from. */
function Swatches({
  colours,
  own,
  onPick,
}: {
  colours: Named[]
  own: string
  onPick: (hex: string) => void
}) {
  return (
    <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1.5">
      {colours.map(({ name, hex }) => (
        <li key={name} className="min-w-0 border border-line-soft">
          <button
            type="button"
            onClick={() => onPick(hex)}
            aria-label={`Go on from ${hex}`}
            aria-pressed={hex === own}
            className="flex h-14 w-full items-end p-1.5 font-mono text-[10.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ background: hex, color: inkOn(hex) }}
          >
            {hex === own ? 'yours' : ''}
          </button>
          <div className="flex items-center justify-between gap-1 px-1.5 py-1">
            <span className="min-w-0">
              <span title={name} className="block truncate font-sans text-[10.5px] text-faint">
                {/* the number is what tells them apart, and a long name would push it out */}
                {name.split('-').at(-1)}
              </span>
              <span className="block font-mono text-[11px] text-soft">{hex}</span>
            </span>
            <CopyButton value={hex} label={hex} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function ColorPaletteTool() {
  const [hex, setHex] = useState('#3b6ef6')
  const [other, setOther] = useState('#ffb300')
  const [share, setShare] = useState(50)
  const [kind, setKind] = useState<Harmony>('neighbours')
  const [name, setName] = useState('brand')
  const [what, setWhat] = useState<'steps' | 'palette'>('steps')
  const [style, setStyle] = useState<PaletteStyle>('css')

  const { rgb } = readColour(hex)!
  const { rgb: second } = readColour(other)!
  const written = colorNotations(rgb)
  const named = nearestName(rgb)
  const grey = rgbToOklch(rgb).c < 0.01
  const mixed = hexOf(mix(rgb, second, share / 100))
  const lead = cssName(name)
  const steps = scaleOf(rgb).map(({ step, hex: each }) => ({ name: `${lead}-${step}`, hex: each }))
  const palette = harmony(rgb, kind).map((each, i) => ({ name: `${lead}-${i + 1}`, hex: each }))
  const chosen = what === 'steps' ? steps : palette
  const text = writePalette(chosen, style)
  const ending = { css: 'css', tailwind: 'css', json: 'json', list: 'txt' }[style]

  return (
    <LiveLayout
      meta={meta}
      settingsLabel="A · Colour"
      settings={
        <>
          <ColourField id="cp-colour" label="Colour" value={hex} onChange={setHex} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => setHex(`#${pick(0x1000000).toString(16).padStart(6, '0')}`)}
            className="self-start tracking-[0.1em]"
          >
            <ArrowsClockwiseIcon data-icon="inline-start" />
            ANY COLOUR
          </Button>
          <div aria-hidden className="h-20 border border-line" style={{ background: hex }} />
          <ColourField id="cp-other" label="Mix it with" value={other} onChange={setOther} />
          <SliderField
            label="How much of that"
            value={share}
            onChange={setShare}
            max={100}
            unit="%"
          />
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="h-10 flex-1 border border-line"
              style={{ background: mixed }}
            />
            <span className="font-mono text-[12.5px] text-foreground">{mixed}</span>
            <CopyButton value={mixed} label="the mixed colour" />
          </div>
        </>
      }
      resultLabel="B · Ways to write it"
      footnote="Worked out in this tab"
      below={
        <>
          <Panel label="C · Lighter and darker" tone="deep">
            <Swatches colours={steps} own={hex} onPick={setHex} />
          </Panel>
          <Panel label="D · Colours that go with it" tone="deep">
            <div className="mt-3.5">
              <Choices
                label="By their place on the colour wheel"
                one
                options={HARMONIES}
                picked={[kind]}
                onChange={([next]) => setKind(next)}
              />
            </div>
            {grey && kind !== 'one' ? (
              <Hint>
                A grey has no hue, so there is none to turn. Pick a colour, or take One hue.
              </Hint>
            ) : (
              <Swatches colours={palette} own={hex} onPick={setHex} />
            )}
          </Panel>
          <Panel label="E · Take them along" tone="deep">
            <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-4">
              <Field label="Which">
                <Segmented
                  label="Which"
                  value={what}
                  onChange={setWhat}
                  options={[
                    { value: 'steps', label: 'Steps' },
                    { value: 'palette', label: 'Palette' },
                  ]}
                />
              </Field>
              <Field label="As" className="md:col-span-2">
                <Segmented
                  label="As"
                  value={style}
                  onChange={setStyle}
                  options={[
                    { value: 'css', label: 'CSS' },
                    { value: 'tailwind', label: 'Tailwind' },
                    { value: 'json', label: 'JSON' },
                    { value: 'list', label: 'List' },
                  ]}
                />
              </Field>
              <TextField id="cp-name" label="Called" value={name} onChange={setName} />
            </div>
            <LiveText text={text} label="the colours" name={`${lead}.${ending}`} />
            <div className="mt-2">
              <SaveText text={palettePicture(chosen)} name={`${lead}.svg`} type="image/svg+xml">
                SAVE AS A PICTURE
              </SaveText>
            </div>
          </Panel>
        </>
      }
    >
      <ValueRows
        label="Ways to write it"
        rows={[
          { label: 'HEX', value: written.hex },
          { label: 'RGB', value: written.rgb },
          { label: 'HSL', value: hslText(rgb) },
          {
            label: 'OKLCH',
            value: oklchText(rgb),
            note: 'For CSS since 2023. Equal steps look equal',
          },
          {
            label: 'CMYK',
            value: written.cmyk,
            note: 'By sum only. A printer’s own colours come out different',
          },
          {
            label: 'Name',
            value: named.name,
            note: named.exact
              ? 'Exactly this colour in CSS'
              : `The nearest one CSS has, ${named.hex}`,
          },
        ]}
      />
      {cssName(name) !== name.trim() && name.trim() !== '' && (
        <Notes notes={[`In code the colours are called ${lead}.`]} />
      )}
    </LiveLayout>
  )
}
