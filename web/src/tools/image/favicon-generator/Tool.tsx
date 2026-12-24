import { useEffect, useRef, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { linkSnippet, type SquareMode } from '@/ops/image/formats/ico'
import { CopyButton } from '@/components/tool/CopyButton'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { meta } from './meta'
import {
  buildFaviconZip,
  drawLetters,
  loadSource,
  renderAppIcons,
  renderSizes,
  type Letters,
  type Source,
} from './render'

type Backdrop = 'transparent' | 'colour'

function ColourInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <Field label={label} htmlFor={id} aside={value}>
      <input
        id={id}
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full cursor-pointer border border-line bg-transparent"
      />
    </Field>
  )
}

/** One preview at its true pixel size, on a light and a dark ground. */
function Tile({
  url,
  side,
  shown,
  label,
}: {
  url?: string
  side: number
  shown?: number
  label: string
}) {
  const px = shown ?? side
  return (
    <figure className="flex flex-col items-start gap-1.5">
      <div className="flex max-w-full flex-wrap gap-px border border-line-soft bg-line-soft">
        {['bg-white', 'bg-[#1b1b1b]'].map((bg) => (
          <div
            key={bg}
            className={`flex items-center justify-center p-2 ${bg}`}
            style={{ minWidth: px + 16, minHeight: px + 16 }}
          >
            {url && (
              <img src={url} alt="" width={px} height={px} style={{ width: px, height: px }} />
            )}
          </div>
        ))}
      </div>
      <figcaption className="readout text-[10px] text-dim">{label}</figcaption>
    </figure>
  )
}

export default function FaviconGeneratorTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [from, setFrom] = useState<'picture' | 'letters'>('picture')
  const [letters, setLetters] = useState<Letters>({
    text: 'K',
    ink: '#ffffff',
    ground: '#3b6ef6',
    shape: 'rounded',
  })
  const [drawn, setDrawn] = useState<{ of: Letters; file: File }>()
  const [apps, setApps] = useState(false)
  const typed = from === 'letters'
  // a picture of the letters before the last key is not what was asked for
  const file = typed ? (drawn?.of === letters ? drawn.file : undefined) : files.list[0]

  useEffect(() => {
    if (!typed) return
    let live = true
    if (!letters.text.trim()) return
    void drawLetters({ ...letters, text: letters.text.trim() }).then(
      (made) => live && setDrawn({ of: letters, file: made }),
    )
    return () => {
      live = false
    }
  }, [typed, letters])

  const [mode, setMode] = useState<SquareMode>('pad')
  const [backdrop, setBackdrop] = useState<Backdrop>('transparent')
  const [padColour, setPadColour] = useState('#ffffff')
  const [name, setName] = useState('')
  const [shortName, setShortName] = useState('')
  const [themeColor, setThemeColor] = useState('#111111')
  const [pageColor, setPageColor] = useState('#ffffff')

  const [loaded, setLoaded] = useState<{ file: File; source?: Source; error?: string }>()
  const [previews, setPreviews] = useState<Map<number, string>>(new Map())
  const urls = useRef<string[]>([])

  useEffect(() => {
    if (!file) return
    let live = true
    let held: Source | undefined
    loadSource(file)
      .then((source) => {
        held = source
        if (live) setLoaded({ file, source })
        else source.release()
      })
      .catch(
        (err: unknown) =>
          live &&
          setLoaded({
            file,
            error:
              err instanceof Error && /SVG/.test(err.message)
                ? err.message
                : `${file.name} could not be read as a picture. It may be damaged.`,
          }),
      )
    return () => {
      live = false
      held?.release()
    }
  }, [file])

  const source = file && loaded?.file === file ? loaded.source : undefined
  const loadError = file && loaded?.file === file ? loaded.error : undefined
  const background = backdrop === 'colour' ? padColour : undefined
  const behind = typed ? letters.ground : undefined

  // redraw the previews a moment after the settings settle
  useEffect(() => {
    if (!source) return
    let live = true
    const timer = setTimeout(async () => {
      const sizes = await renderSizes(source, { mode, background, behind })
      if (!live) return
      const next = new Map<number, string>()
      for (const [side, blob] of sizes) next.set(side, URL.createObjectURL(blob))
      urls.current.forEach((u) => URL.revokeObjectURL(u))
      urls.current = [...next.values()]
      setPreviews(next)
    }, 120)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [source, mode, background, behind])

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const snippet = linkSnippet(themeColor)
  const shown = source ? previews : new Map<number, string>()

  const run = () =>
    job.run(async (progress) => {
      if (!file) throw new Error('The picture is still being read')
      // its own copy, as the one on the page is given back when a setting changes
      const own = await loadSource(file)
      progress(0, 2, 'Drawing every size')
      const set = { mode, background, behind }
      const sizes = await renderSizes(own, set)
      const more = apps ? await renderAppIcons(own, set) : []
      own.release()
      progress(1, 2, 'Packing favicon.zip')
      const { zip, files: inside } = await buildFaviconZip(
        sizes,
        {
          name,
          shortName,
          themeColor,
          backgroundColor: pageColor,
        },
        more,
      )
      progress(2, 2, 'Done')
      return [
        {
          file: zip,
          sourceName: file!.name,
          sourceSize: file!.size,
          note: `${inside.length} files: ${inside.map((f) => f.name).join(', ')}`,
        },
      ]
    })

  useStaleReset(job, [
    from,
    letters,
    mode,
    background,
    name,
    shortName,
    themeColor,
    pageColor,
    apps,
  ])
  const siteName = name.trim() || 'My site'

  const workbench = file ? (
    <Panel
      label="C · Preview"
      tone="deep"
      meta={
        loadError ? (
          <span className="text-destructive">Unreadable</span>
        ) : shown.size ? (
          <span className="text-local">Actual pixel sizes</span>
        ) : (
          <span className="text-dim">Drawing…</span>
        )
      }
    >
      {loadError && <p className="mt-3 text-sm text-destructive">{loadError}</p>}
      {!loadError && (
        <div className="mt-3.5 flex flex-col gap-5">
          {/* how it reads where it matters most: a browser tab */}
          <div className="flex flex-wrap gap-3">
            {[
              { bg: 'bg-[#dee1e6]', tab: 'bg-white text-[#202124]' },
              { bg: 'bg-[#202124]', tab: 'bg-[#35363a] text-[#e8eaed]' },
            ].map((t) => (
              <div key={t.bg} className={`flex items-end px-2 pt-2 ${t.bg}`}>
                <div
                  className={`flex h-8 w-56 max-w-full items-center gap-2 rounded-t-lg px-3 font-sans text-[12px] ${t.tab}`}
                >
                  {shown.get(16) && <img src={shown.get(16)} alt="" width={16} height={16} />}
                  <span className="truncate">{siteName}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <Tile url={shown.get(16)} side={16} label="16 · tab" />
            <Tile url={shown.get(32)} side={32} label="32 · tab, retina" />
            <Tile url={shown.get(48)} side={48} label="48 · Windows" />
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Tile url={shown.get(180)} side={180} label="180 · apple-touch-icon" />
            <Tile url={shown.get(192)} side={192} label="192 · Android" />
            <Tile url={shown.get(512)} side={512} shown={192} label="512 · shown at 192" />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="label">For the &lt;head&gt; of every page</span>
              <CopyButton value={snippet} label="the link tags" className="readout text-[10px]">
                COPY
              </CopyButton>
            </div>
            <pre className="overflow-x-auto border border-line-soft bg-well p-3 font-mono text-[11.5px] leading-relaxed text-soft">
              {snippet}
            </pre>
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              Put the files from favicon.zip at the root of the site, next to the home page. Many
              browsers ask for /favicon.ico on their own, even without these tags.
            </p>
          </div>
        </div>
      )}
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel="MAKE FAVICON.ZIP"
      onRun={run}
      needsFiles={!typed}
      canRun={Boolean(source) && (!typed || Boolean(letters.text.trim()))}
      intakeHint="One logo or picture. SVG gives the sharpest result."
      footnote="Drawn in this tab. Nothing is uploaded."
      settings={
        <>
          <Field label="Start from">
            <Segmented
              label="Start from"
              value={from}
              onChange={setFrom}
              options={[
                { value: 'picture', label: 'A picture' },
                { value: 'letters', label: 'Letters' },
              ]}
            />
          </Field>
          {typed && (
            <>
              <Field label="A letter or two, or an emoji" htmlFor="fav-letters">
                <Input
                  id="fav-letters"
                  value={letters.text}
                  onChange={(e) => setLetters({ ...letters, text: e.target.value })}
                  maxLength={12}
                  className="h-10 text-sm"
                />
              </Field>
              <Field label="On a">
                <Segmented
                  label="On a"
                  value={letters.shape}
                  onChange={(shape) => setLetters({ ...letters, shape })}
                  options={[
                    { value: 'square', label: 'Square' },
                    { value: 'rounded', label: 'Rounded' },
                    { value: 'circle', label: 'Circle' },
                  ]}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <ColourInput
                  id="fav-ink"
                  label="Letters"
                  value={letters.ink}
                  onChange={(ink) => setLetters({ ...letters, ink })}
                />
                <ColourInput
                  id="fav-ground"
                  label="Behind them"
                  value={letters.ground}
                  onChange={(ground) => setLetters({ ...letters, ground })}
                />
              </div>
            </>
          )}
          <Field label="Make it square">
            <Segmented
              label="Make it square"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'pad', label: 'Fit whole' },
                { value: 'crop', label: 'Crop centre' },
              ]}
            />
          </Field>

          <Field label="Background">
            <Segmented
              label="Background"
              value={backdrop}
              onChange={setBackdrop}
              options={[
                { value: 'transparent', label: 'Transparent' },
                { value: 'colour', label: 'Colour' },
              ]}
            />
          </Field>
          {backdrop === 'colour' && (
            <ColourInput
              id="fav-pad"
              label="Background colour"
              value={padColour}
              onChange={setPadColour}
            />
          )}
          {backdrop === 'transparent' && (
            <p className="-mt-2 font-sans text-[12px] leading-relaxed text-faint">
              The Apple touch icon still gets {typed ? 'the colour behind the letters' : 'white'}{' '}
              behind it: iPhones fill transparency with black.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Site name" htmlFor="fav-name">
              <Input
                id="fav-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="My site"
                className="h-10 text-sm"
              />
            </Field>
            <Field label="Short name" htmlFor="fav-short">
              <Input
                id="fav-short"
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="Under a home-screen icon"
                maxLength={30}
                className="h-10 text-sm"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <ColourInput
              id="fav-theme"
              label="Theme colour"
              value={themeColor}
              onChange={setThemeColor}
            />
            <ColourInput
              id="fav-page"
              label="Splash background"
              value={pageColor}
              onChange={setPageColor}
            />
          </div>
          <SwitchRow
            id="fav-apps"
            label="Icons for iPhone and Android apps too"
            checked={apps}
            onChange={setApps}
          />
        </>
      }
    />
  )
}
