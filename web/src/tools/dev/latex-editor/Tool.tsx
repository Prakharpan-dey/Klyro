import 'katex/dist/katex.css'
import { useMemo, useRef, useState } from 'react'
import { Choices } from '@/components/tool/Choices'
import { ColourField } from '@/components/tool/ColourField'
import { CopyButton } from '@/components/tool/CopyButton'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { SavePicture } from '@/components/tool/SavePicture'
import { SliderField } from '@/components/tool/SliderField'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { usePreview } from '@/hooks/useJobPreview'
import { bareFormula, makeFormula } from '@/ops/dev/formula'
import { meta } from './meta'
import { formulaPng, formulaSvg } from './picture'

const EXAMPLE = 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'

/** What is put in, with | where the caret goes afterwards. */
const PARTS: { name: string; parts: [show: string, put: string, label: string][] }[] = [
  {
    name: 'Parts',
    parts: [
      ['a/b', '\\frac{|}{}', 'Fraction'],
      ['√', '\\sqrt{|}', 'Root'],
      ['ⁿ√', '\\sqrt[n]{|}', 'Root of another degree'],
      ['x²', '^{|}', 'Power'],
      ['x₂', '_{|}', 'Index'],
      ['∑', '\\sum_{|}^{}', 'Sum'],
      ['∏', '\\prod_{|}^{}', 'Product'],
      ['∫', '\\int_{|}^{}', 'Integral'],
      ['lim', '\\lim_{| \\to }', 'Limit'],
      ['( )', '\\left( | \\right)', 'Brackets as high as needed'],
      ['[::]', '\\begin{pmatrix} | & b \\\\ c & d \\end{pmatrix}', 'Matrix'],
      ['{ :', '\\begin{cases} | & \\text{if } \\\\ & \\text{otherwise} \\end{cases}', 'Cases'],
      ['x→', '\\vec{|}', 'Vector'],
      ['x̄', '\\bar{|}', 'Bar'],
      ['Abc', '\\text{|}', 'Words'],
    ],
  },
  {
    name: 'Signs',
    parts: (
      [
        ['±', 'pm'],
        ['×', 'times'],
        ['÷', 'div'],
        ['·', 'cdot'],
        ['≤', 'le'],
        ['≥', 'ge'],
        ['≠', 'ne'],
        ['≈', 'approx'],
        ['∞', 'infty'],
        ['→', 'to'],
        ['⇒', 'Rightarrow'],
        ['⇔', 'Leftrightarrow'],
        ['∈', 'in'],
        ['∉', 'notin'],
        ['⊂', 'subset'],
        ['∪', 'cup'],
        ['∩', 'cap'],
        ['∅', 'emptyset'],
        ['∀', 'forall'],
        ['∃', 'exists'],
        ['∂', 'partial'],
        ['∇', 'nabla'],
        ['°', 'degree'],
        ['ℝ', 'R'],
      ] as const
    ).map(([show, name]) => [show, `\\${name} |`, name]),
  },
  {
    name: 'Greek',
    parts: (
      [
        ['α', 'alpha'],
        ['β', 'beta'],
        ['γ', 'gamma'],
        ['δ', 'delta'],
        ['ε', 'varepsilon'],
        ['θ', 'theta'],
        ['λ', 'lambda'],
        ['μ', 'mu'],
        ['π', 'pi'],
        ['ρ', 'rho'],
        ['σ', 'sigma'],
        ['τ', 'tau'],
        ['φ', 'varphi'],
        ['χ', 'chi'],
        ['ψ', 'psi'],
        ['ω', 'omega'],
        ['Γ', 'Gamma'],
        ['Δ', 'Delta'],
        ['Θ', 'Theta'],
        ['Λ', 'Lambda'],
        ['Σ', 'Sigma'],
        ['Φ', 'Phi'],
        ['Ψ', 'Psi'],
        ['Ω', 'Omega'],
      ] as const
    ).map(([show, name]) => [show, `\\${name} |`, name]),
  },
]

export default function LatexEditorTool() {
  const [text, setText] = useState(EXAMPLE)
  const [group, setGroup] = useState(PARTS[0].name)
  const [display, setDisplay] = useState(true)
  const [size, setSize] = useState(48)
  const [colour, setColour] = useState('#000000')
  const [clear, setClear] = useState(true)
  const [ground, setGround] = useState('#ffffff')
  const area = useRef<HTMLTextAreaElement>(null)
  const shown = useRef<HTMLDivElement>(null)

  const input = useMemo(() => (bareFormula(text) ? { text, display } : undefined), [text, display])
  const { value, error, busy } = usePreview((each) => makeFormula(each.text, each), input, 60)

  const put = (part: string) => {
    const box = area.current
    if (!box) return
    const { selectionStart: from, selectionEnd: to } = box
    const picked = text.slice(from, to)
    // what was marked goes where the caret would, so x becomes the square root of x
    const at = part.indexOf('|')
    const made = part.replace('|', () => picked)
    // two commands side by side need a space between them
    const gap = /\\[a-z]+$/i.test(text.slice(0, from)) && /^[a-z]/i.test(made) ? ' ' : ''
    setText(text.slice(0, from) + gap + made + text.slice(to))
    const caret = from + gap.length + at + picked.length
    requestAnimationFrame(() => {
      box.focus()
      box.setSelectionRange(caret, caret)
    })
  }
  const look = { ground: clear ? undefined : ground, size, room: Math.round(size * 0.35) }

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <SourceBox
              label="LaTeX"
              value={text}
              onChange={setText}
              rows={5}
              most={1}
              area={area}
              placeholder="\frac{a}{b}"
            />
            <Choices
              label="Put in"
              one
              options={PARTS.map(({ name }) => ({ value: name, label: name }))}
              picked={[group]}
              onChange={([next]) => setGroup(next)}
            />
            <div className="-mt-2 flex flex-wrap gap-1.5">
              {PARTS.find(({ name }) => name === group)!.parts.map(([show, part, label]) => (
                <button
                  key={part}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => put(part)}
                  className="min-h-9 min-w-9 border border-line bg-well px-2 font-sans text-[14px] text-soft hover:border-primary hover:text-foreground"
                >
                  {show}
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <SwitchRow
              id="le-display"
              label="On a line of its own, with large signs"
              checked={display}
              onChange={setDisplay}
            />
            <SliderField
              label="Letters in the picture"
              value={size}
              onChange={setSize}
              min={16}
              max={160}
              step={4}
              unit=" px"
            />
            <ColourField id="le-colour" label="Colour" value={colour} onChange={setColour} />
            <SwitchRow
              id="le-clear"
              label="See-through ground"
              checked={clear}
              onChange={setClear}
            />
            {!clear && (
              <ColourField id="le-ground" label="Ground" value={ground} onChange={setGround} />
            )}
          </div>
        </div>
      }
      footnote="Drawn in this tab"
      resultLabel="B · The formula"
    >
      {!input ? (
        <Hint>Type a formula, and it shows here.</Hint>
      ) : (
        <>
          {error && <Problem>{error}</Problem>}
          {value && (
            <>
              <div
                ref={shown}
                className="mt-3.5 min-h-32 overflow-x-auto border border-line p-6 text-[28px] whitespace-nowrap"
                style={{
                  background: clear ? '#ffffff' : ground,
                  color: colour,
                  opacity: error ? 0.4 : 1,
                }}
                aria-label="The formula"
                role="region"
                // KaTeX writes this itself and passes on nothing of what was typed as it was
                dangerouslySetInnerHTML={{ __html: value.html }}
              />
              <div
                className="mt-3 flex flex-wrap items-center gap-2"
                inert={Boolean(error) || busy}
              >
                <SavePicture name="formula.png" make={() => formulaPng(shown.current!, look, 2)}>
                  SAVE PNG
                </SavePicture>
                <SavePicture
                  name="formula.svg"
                  make={async () =>
                    new Blob([await formulaSvg(shown.current!, look)], { type: 'image/svg+xml' })
                  }
                >
                  SAVE SVG
                </SavePicture>
                <span className="flex items-center gap-4 readout text-[10px] text-faint">
                  <CopyButton value={value.mathml} label="as MathML">
                    COPY MATHML
                  </CopyButton>
                  <CopyButton
                    value={display ? `$$${bareFormula(text)}$$` : `$${bareFormula(text)}$`}
                    label="for Markdown"
                  >
                    COPY FOR MARKDOWN
                  </CopyButton>
                </span>
              </div>
              <Hint>
                In Word, paste the MathML as text only and it becomes a formula you can change. The
                SVG brings its own typefaces; browsers use them, and some drawing programs do not,
                so take PNG there. The PNG is twice as large as the size above, for sharp screens.
              </Hint>
            </>
          )}
        </>
      )}
    </LiveLayout>
  )
}
