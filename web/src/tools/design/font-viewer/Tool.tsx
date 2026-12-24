import { useLayoutEffect, useMemo, useState } from 'react'
import { Dropzone } from '@/components/console/Dropzone'
import { Panel } from '@/components/console/Panel'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem } from '@/components/tool/LiveText'
import { TextField } from '@/components/tool/TextField'
import { ValueRows, type ValueRow } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'
import { count } from '@/ops/dev/made'
import { lacking, readFont, scriptsOf, weightName, type FontFacts } from '@/ops/design/files/font'
import { SliderField } from '@/components/tool/SliderField'
import { meta } from './meta'

const ENDINGS = ['.ttf', '.otf', '.ttc', '.woff', '.woff2', 'font/*']
const SHOWN = 600
const MORE = 3000
let made = 0

interface Opened {
  file: File
  /** the name it goes by on this page; nothing when the browser will not draw it */
  family?: string
  facts?: FontFacts
  problem?: string
  face?: FontFace
}

async function open(file: File): Promise<Opened> {
  const bytes = await file.arrayBuffer()
  const family = `klyro-font-${++made}`
  const out: Opened = { file }
  try {
    out.facts = await readFont(bytes)
  } catch (err) {
    out.problem = err instanceof Error ? err.message : String(err)
  }
  try {
    const face = new FontFace(family, bytes)
    await face.load()
    out.family = family
    out.face = face
  } catch {
    out.problem ??=
      'It can be read, but this browser will not draw with it. A collection (.ttc) is one such file'
  }
  return out
}

function describe({ facts }: Opened): ValueRow[] {
  if (!facts) return []
  const scripts = scriptsOf(facts.characters)
  return [
    { label: 'Name', value: `${facts.family}${facts.style ? ` ${facts.style}` : ''}` },
    {
      label: 'Weight',
      value: `${facts.weight} · ${weightName(facts.weight)}${facts.italic ? ' · italic' : ''}`,
      note: facts.fixedWidth ? 'Every letter is as wide as the others' : undefined,
      plain: true,
    },
    {
      label: 'Kind',
      value: facts.fonts > 1 ? `${facts.kind} of ${facts.fonts}, the first is shown` : facts.kind,
      plain: true,
    },
    {
      label: 'Signs',
      value: facts.characters.length.toLocaleString('en'),
      note: count(facts.glyphs, 'drawing'),
      plain: true,
    },
    { label: 'Writing', value: scripts.join(', ') || 'None that is known here', plain: true },
    {
      label: 'In documents',
      value: facts.embedding,
      note: 'What the file says. The licence decides',
      plain: true,
    },
    ...(facts.axes.length
      ? [
          {
            label: 'Can change',
            value: facts.axes.map(({ tag, low, high }) => `${tag} ${low} to ${high}`).join(', '),
            note: 'A variable font',
            plain: true,
          },
        ]
      : []),
    ...(facts.features.length
      ? [{ label: 'Extras', value: facts.features.join(' '), note: 'OpenType features' }]
      : []),
    ...(facts.colour ? [{ label: 'Colour', value: 'Has signs in colour', plain: true }] : []),
    ...facts.names.map(({ label, value }) => ({
      label,
      value: value.length > 400 ? `${value.slice(0, 400)}…` : value,
    })),
  ]
}

export default function FontViewerTool() {
  const [fonts, setFonts] = useState<Opened[]>([])
  const [words, setWords] = useState('The quick brown fox jumps over the lazy dog 0123456789 ₹')
  const [size, setSize] = useState(36)
  const [refused, setRefused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState(SHOWN)

  // the fonts are only lent to this page, and given back when they or it are closed
  useLayoutEffect(() => {
    for (const { face } of fonts) if (face) document.fonts.add(face)
    return () => fonts.forEach(({ face }) => face && document.fonts.delete(face))
  }, [fonts])

  const add = async (files: File[]) => {
    const good = files.filter(({ name }) => /\.(?:ttf|otf|ttc|woff2?)$/i.test(name)).slice(0, 2)
    setRefused(good.length < files.length)
    if (!good.length) return
    setBusy(true)
    const next = await Promise.all(good.map(open))
    setBusy(false)
    // two side by side; a third one takes the place of the first
    setFonts((old) => [...old, ...next].slice(-2))
    setShown(SHOWN)
  }
  const missing = useMemo(
    () => fonts.map(({ facts }) => (facts ? lacking(facts, words) : [])),
    [fonts, words],
  )
  const first = fonts.at(-1)
  const signs = first?.facts?.characters ?? []

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <>
          <Dropzone
            accept={ENDINGS}
            onFiles={(files) => void add(files)}
            hint="TTF, OTF, WOFF or WOFF2. Add a second one to compare."
          />
          {refused && (
            <p role="status" className="font-sans text-[12.5px] text-egress">
              Only font files were taken, two at most.
            </p>
          )}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <TextField id="fv-words" label="Your words" value={words} onChange={setWords} />
            <SliderField
              label="Size"
              value={size}
              onChange={setSize}
              min={10}
              max={160}
              unit=" px"
            />
          </div>
        </>
      }
      footnote="Read in this tab and not installed"
      resultMeta={
        fonts.length ? (
          <button
            type="button"
            onClick={() => setFonts([])}
            className="text-local hover:text-foreground"
          >
            Close all
          </button>
        ) : undefined
      }
      below={
        first?.family && signs.length > 0 ? (
          <Panel label={`C · Every sign in ${first.facts!.family}`} tone="deep">
            <ul className="mt-3.5 grid grid-cols-[repeat(auto-fill,minmax(3.2rem,1fr))] gap-px border border-line-soft bg-line-soft">
              {signs.slice(0, shown).map((code) => (
                <li
                  key={code}
                  title={`U+${code.toString(16).toUpperCase().padStart(4, '0')}`}
                  className="flex flex-col items-center bg-panel py-1.5"
                >
                  <span
                    className="text-2xl leading-tight text-foreground"
                    style={{ fontFamily: first.family }}
                  >
                    {String.fromCodePoint(code)}
                  </span>
                  <span className="mt-1 font-mono text-[9px] text-faint">
                    {code.toString(16).toUpperCase().padStart(4, '0')}
                  </span>
                </li>
              ))}
            </ul>
            {signs.length > SHOWN && (
              <div className="mt-3 flex items-center gap-3">
                {signs.length > shown && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShown(shown + MORE)}
                    className="tracking-[0.1em]"
                  >
                    SHOW MORE
                  </Button>
                )}
                <span className="readout text-[10px] text-faint normal-case">
                  {Math.min(signs.length, shown).toLocaleString('en')} of{' '}
                  {signs.length.toLocaleString('en')}
                </span>
              </div>
            )}
          </Panel>
        ) : undefined
      }
    >
      {!fonts.length ? (
        <Hint>{busy ? 'Reading…' : 'Add a font, and your words show here in it.'}</Hint>
      ) : (
        <div className={fonts.length > 1 ? 'grid grid-cols-1 gap-6 lg:grid-cols-2' : ''}>
          {fonts.map((font, i) => (
            <section key={`${i} ${font.file.name}`} className="min-w-0">
              <h2 className="mt-3.5 truncate readout text-[10px] text-dim normal-case">
                {font.file.name} · {formatBytes(font.file.size)}
              </h2>
              {font.family && (
                <p
                  className="mt-2 min-h-24 border border-line bg-white p-4 leading-snug break-words text-[#16181d]"
                  style={{ fontFamily: `${font.family}, "Adobe Blank"`, fontSize: size }}
                >
                  {words || 'Aa'}
                </p>
              )}
              {font.problem &&
                (font.family || font.facts ? (
                  <Notes notes={[font.problem]} />
                ) : (
                  <Problem>{font.problem}</Problem>
                ))}
              {missing[i].length > 0 && (
                <Notes
                  notes={[
                    `This font has no sign for ${missing[i].slice(0, 12).join(' ')}${missing[i].length > 12 ? ` and ${missing[i].length - 12} more` : ''}. Another font on your device stands in for it.`,
                  ]}
                />
              )}
              {font.facts && <ValueRows label={`About ${font.file.name}`} rows={describe(font)} />}
            </section>
          ))}
        </div>
      )}
    </LiveLayout>
  )
}
