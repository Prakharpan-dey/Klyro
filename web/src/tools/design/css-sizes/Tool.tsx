import { useState, type ReactNode } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SelectBox } from '@/components/tool/SelectBox'
import { TextField } from '@/components/tool/TextField'
import { ValueRows } from '@/components/tool/ValueRows'
import { numberIn } from '@/lib/numberIn'
import {
  columnsCss,
  columnWidths,
  fluidAt,
  fluidSize,
  RATIOS,
  readSize,
  scaleCss,
  spaceScale,
  toRem,
  typeScale,
  zoomTrouble,
} from '@/ops/design/css/sizes'
import { CssResult } from '../_shared/CssResult'
import { meta } from './meta'

type Part = 'units' | 'fluid' | 'scale' | 'columns'
const plain = (value: number) => String(Number(value.toFixed(2)))

export default function CssSizesTool() {
  const [part, setPart] = useState<Part>('units')
  const [root, setRoot] = useState('16')
  const [size, setSize] = useState('24px')
  const [small, setSmall] = useState('18')
  const [large, setLarge] = useState('32')
  const [narrow, setNarrow] = useState('360')
  const [wide, setWide] = useState('1280')
  const [what, setWhat] = useState<'type' | 'space'>('type')
  const [base, setBase] = useState('16')
  const [ratio, setRatio] = useState<(typeof RATIOS)[number]['value']>('1.25')
  const [width, setWidth] = useState('1200')
  const [columns, setColumns] = useState('12')
  const [gap, setGap] = useState('24')
  const [margin, setMargin] = useState('24')

  const rem = numberIn(root, 8, 32)
  const rootField = (
    <NumberField
      id="cz-root"
      label="Text size of the page"
      value={root}
      onChange={setRoot}
      low={8}
      high={32}
    />
  )

  let settings: ReactNode
  let result: ReactNode = <Hint>Check the numbers on the left.</Hint>
  if (part === 'units') {
    const px = readSize(size, rem ?? 16)
    settings = (
      <>
        <TextField
          id="cz-size"
          label="Size"
          value={size}
          onChange={setSize}
          aside="24px, 1.5rem, 18pt, 1cm"
        />
        {rootField}
      </>
    )
    if (px === undefined) result = <Hint>Type a size, such as 24px or 1.5rem.</Hint>
    else if (rem) {
      result = (
        <ValueRows
          label="The same size"
          rows={[
            { label: 'Pixels', value: `${plain(px)}px` },
            {
              label: 'rem',
              value: toRem(px, rem),
              note: 'Grows when somebody sets larger text in the browser',
            },
            {
              label: 'em',
              value: toRem(px, rem).replace('rem', 'em'),
              note: `Where the text around it is ${rem} px`,
            },
            { label: 'Percent', value: `${plain((px / rem) * 100)}%` },
            { label: 'Points', value: `${plain(px * 0.75)}pt`, note: 'For print' },
            {
              label: 'Millimetres',
              value: `${plain((px * 25.4) / 96)}mm`,
              note: 'On paper; screens differ',
            },
            {
              label: 'Tailwind',
              value: plain((px / rem) * 4),
              note: 'As in p-6, which counts quarters of a rem',
            },
          ]}
        />
      )
    }
  } else if (part === 'fluid') {
    const [a, b, from, to] = [
      numberIn(small, 1, 400),
      numberIn(large, 1, 400),
      numberIn(narrow, 200, 4000),
      numberIn(wide, 200, 4000),
    ]
    settings = (
      <>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            id="cz-small"
            label="Smallest, px"
            value={small}
            onChange={setSmall}
            low={1}
            high={400}
          />
          <NumberField
            id="cz-large"
            label="Largest, px"
            value={large}
            onChange={setLarge}
            low={1}
            high={400}
          />
          <NumberField
            id="cz-narrow"
            label="At a window of"
            value={narrow}
            onChange={setNarrow}
            low={200}
            high={4000}
          />
          <NumberField
            id="cz-wide"
            label="And of"
            value={wide}
            onChange={setWide}
            low={200}
            high={4000}
          />
        </div>
        {rootField}
      </>
    )
    if (from && to && from >= to)
      result = <Hint>The second window has to be wider than the first.</Hint>
    else if (a && b && from && to && rem) {
      const fluid = { small: a, large: b, narrow: from, wide: to, base: rem }
      const windows = [...new Set([320, from, 768, 1024, to, 1920])].sort((x, y) => x - y)
      result = (
        <>
          <CssResult css={`font-size: ${fluidSize(fluid)};\n`} name="size" />
          <ValueRows
            label="In a window of"
            rows={windows.map((each) => ({
              label: `${each} px`,
              value: `${plain(fluidAt(fluid, each))} px`,
              plain: true,
            }))}
          />
          <Notes
            notes={
              zoomTrouble(fluid)
                ? [
                    'The largest is more than two and a half times the smallest. Zooming in may then not make the text twice as large, which the guidelines ask for.',
                  ]
                : []
            }
          />
        </>
      )
    }
  } else if (part === 'scale') {
    const start = numberIn(base, 2, 64)
    settings = (
      <>
        <Field label="Of">
          <Segmented
            label="Of"
            value={what}
            onChange={setWhat}
            options={[
              { value: 'type', label: 'Text' },
              { value: 'space', label: 'Space' },
            ]}
          />
        </Field>
        <NumberField
          id="cz-base"
          label={what === 'type' ? 'Ordinary text, px' : 'One step, px'}
          value={base}
          onChange={setBase}
          low={2}
          high={64}
        />
        {what === 'type' && (
          <Field label="Each step is larger by" htmlFor="cz-ratio">
            <SelectBox id="cz-ratio" value={ratio} onChange={setRatio} options={[...RATIOS]} />
          </Field>
        )}
        {rootField}
      </>
    )
    if (start && rem) {
      const sizes = what === 'type' ? typeScale(start, Number(ratio)) : spaceScale(start)
      result = (
        <>
          <ul
            aria-label="The steps"
            className="mt-3.5 max-h-96 overflow-auto border border-line bg-white p-4 text-[#22252e]"
          >
            {sizes.toReversed().map(({ name, px }) => (
              <li key={name} className="flex items-baseline gap-4 py-1">
                <span className="w-20 shrink-0 font-mono text-[11px] text-[#666]">
                  {name} · {plain(px)}
                </span>
                {what === 'type' ? (
                  <span
                    className="truncate font-sans leading-tight"
                    style={{ fontSize: Math.min(px, 200) }}
                  >
                    Good type
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className="h-4 bg-[#3b6ef6]"
                    style={{ width: `${(px / sizes.at(-1)!.px) * 75}%` }}
                  />
                )}
              </li>
            ))}
          </ul>
          <CssResult css={scaleCss(sizes, what === 'type' ? 'text' : 'space', rem)} name="scale" />
        </>
      )
    }
  } else {
    const [w, n, g, m] = [
      numberIn(width, 200, 8000),
      numberIn(columns, 1, 24),
      numberIn(gap, 0, 400),
      numberIn(margin, 0, 1000),
    ]
    settings = (
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          id="cz-width"
          label="Whole width, px"
          value={width}
          onChange={setWidth}
          low={200}
          high={8000}
        />
        <NumberField
          id="cz-columns"
          label="Columns"
          value={columns}
          onChange={setColumns}
          low={1}
          high={24}
        />
        <NumberField
          id="cz-gap"
          label="Between them"
          value={gap}
          onChange={setGap}
          low={0}
          high={400}
        />
        <NumberField
          id="cz-margin"
          label="At both ends"
          value={margin}
          onChange={setMargin}
          low={0}
          high={1000}
        />
      </div>
    )
    if (w && n && g !== undefined && m !== undefined) {
      const layout = { width: w, columns: n, gap: g, margin: m }
      const widths = columnWidths(layout)
      result =
        widths[0] <= 0 ? (
          <Hint>
            There is no room left for the columns.{' '}
            {m * 2 >= w ? 'The ends take all of it.' : 'Make the gaps smaller, or have fewer.'}
          </Hint>
        ) : (
          <>
            <div
              aria-hidden
              className="mt-3.5 flex h-24 border border-line bg-white"
              style={{ padding: `0 ${(m / w) * 100}%`, gap: `${(g / w) * 100}%` }}
            >
              {widths.map((_, i) => (
                <span key={i} className="flex-1 bg-[#3b6ef6]/25" />
              ))}
            </div>
            <ValueRows
              label="Widths"
              rows={widths.map((each, i) => ({
                label: i ? `${i + 1} columns` : '1 column',
                value: `${plain(each)}px`,
              }))}
            />
            <CssResult css={columnsCss(layout)} name="grid" />
          </>
        )
    }
  }

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Work out">
            <Segmented
              label="Work out"
              value={part}
              onChange={setPart}
              options={[
                { value: 'units', label: 'px ↔ rem' },
                { value: 'fluid', label: 'Fluid' },
                { value: 'scale', label: 'Scale' },
                { value: 'columns', label: 'Columns' },
              ]}
            />
          </Field>
          {settings}
        </>
      }
      footnote="Worked out in this tab"
    >
      {result}
    </LiveLayout>
  )
}
