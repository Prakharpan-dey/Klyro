import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatBytes } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import {
  bytesToBase64,
  decodeImageText,
  encodeSnippet,
  INLINE_WARN_BYTES,
  encodeType,
  type DecodedImage,
  type EncodeFormat,
} from '@/ops/image/base64'
import { CopyButton } from '@/components/tool/CopyButton'
import { meta } from './meta'

type Mode = 'encode' | 'decode'

/** Past this many characters the box shows a preview; copy and save still take all of it. */
const SHOW_CHARS = 20_000

/** What browsers show in an <img>; the rest can be saved but not previewed here. */
const PREVIEWABLE = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
  'image/x-icon',
  'image/svg+xml',
])

const FORMATS: { value: EncodeFormat; label: string }[] = [
  { value: 'uri', label: 'Data URI' },
  { value: 'base64', label: 'Base64' },
  { value: 'css', label: 'CSS' },
  { value: 'html', label: '<img>' },
]

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'image'

export default function ImageBase64Tool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const [mode, setMode] = useState<Mode>('encode')
  const [format, setFormat] = useState<EncodeFormat>('uri')
  const [alt, setAlt] = useState('')
  const [pasted, setPasted] = useState('')
  const [encoded, setEncoded] = useState<{
    file: File
    mime: string
    base64: string
    warning?: string
  }>()

  // a picture dropped in means encoding it
  useEffect(() => {
    if (file) setMode('encode')
  }, [file])

  useEffect(() => {
    if (!file) return
    let live = true
    file.arrayBuffer().then((buffer) => {
      if (!live) return
      const bytes = new Uint8Array(buffer)
      // the label a system gives a file is a guess; the bytes are not
      const { mime, warning } = encodeType(bytes, file.type, file.name)
      setEncoded({ file, mime, warning, base64: bytesToBase64(bytes) })
    })
    return () => {
      live = false
    }
  }, [file])

  const current = file && encoded?.file === file ? encoded : undefined
  const output = current ? encodeSnippet(format, current.mime, current.base64, alt) : ''
  const big = Boolean(file && file.size > INLINE_WARN_BYTES)

  const decoded = useMemo((): { ok?: DecodedImage; error?: string } => {
    if (!pasted.trim()) return {}
    try {
      return { ok: decodeImageText(pasted) }
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'That could not be decoded.' }
    }
  }, [pasted])

  const [previewUrl, setPreviewUrl] = useState<string>()
  useEffect(() => {
    const ok = decoded.ok
    if (!ok || !PREVIEWABLE.has(ok.type.mime)) {
      setPreviewUrl(undefined)
      return
    }
    const url = URL.createObjectURL(
      new Blob([ok.bytes as Uint8Array<ArrayBuffer>], { type: ok.type.mime }),
    )
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [decoded])

  // a saved result belongs to the text or settings that made it
  const { reset, status } = job
  useEffect(() => {
    if (status === 'done' || status === 'error') reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, format, alt, pasted])

  const run = () =>
    job.run(async (progress) => {
      progress(0, 1, mode === 'encode' ? 'Writing text' : 'Writing picture')
      if (mode === 'encode') {
        if (!current) throw new Error('The picture is still being read')
        const name = `${baseName(file.name)}-base64.txt`
        progress(1, 1, 'Done')
        return [
          {
            file: new File([output], name, { type: 'text/plain' }),
            sourceName: file.name,
            sourceSize: file.size,
            note: `${output.length.toLocaleString('en')} characters`,
            warning: current.warning,
          },
        ]
      }
      const ok = decoded.ok
      if (!ok) throw new Error(decoded.error ?? 'Paste some base64 first')
      progress(1, 1, 'Done')
      return [
        {
          file: new File([ok.bytes as Uint8Array<ArrayBuffer>], `image.${ok.type.ext}`, {
            type: ok.type.mime,
          }),
          sourceName: 'pasted text',
          sourceSize: pasted.length,
          note: ok.type.label,
          warning: ok.mismatch,
        },
      ]
    })

  const encodeBench = file ? (
    <Panel
      label="C · Text"
      tone="deep"
      meta={
        current ? (
          <span className={big ? 'text-egress' : 'text-local'}>
            {output.length.toLocaleString('en')} characters · {formatBytes(output.length)}
          </span>
        ) : (
          <span className="text-dim">Reading…</span>
        )
      }
    >
      {current && (
        <div className="mt-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="readout text-[10px] text-dim normal-case">
              {formatBytes(file.size)} {current.mime} → {formatBytes(output.length)} of text, about
              a third bigger
            </span>
            <CopyButton value={output} label="the text" className="readout text-[10px]">
              COPY ALL
            </CopyButton>
          </div>
          <Textarea
            readOnly
            aria-label="Encoded text"
            value={output.length > SHOW_CHARS ? `${output.slice(0, SHOW_CHARS)}…` : output}
            rows={8}
            spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
            className="min-h-40 font-mono text-[11.5px] break-all"
          />
          {output.length > SHOW_CHARS && (
            <p className="readout text-[10px] text-faint normal-case">
              Showing the first {SHOW_CHARS.toLocaleString('en')} characters. Copy and save take all
              of it.
            </p>
          )}
          {current.warning && (
            <p role="alert" className="font-sans text-[12px] leading-relaxed text-egress">
              {current.warning}
            </p>
          )}
          {big && (
            <p role="status" className="font-sans text-[12px] leading-relaxed text-egress">
              This picture is over 100 KB. Inlined, it cannot be cached on its own and it holds up
              the page or stylesheet it sits in. For anything bigger than an icon, a normal image
              file is the better choice.
            </p>
          )}
        </div>
      )}
    </Panel>
  ) : undefined

  const decodeBench = (
    <Panel
      label="C · Picture"
      tone="deep"
      meta={
        decoded.ok ? (
          <span className="text-local">
            {decoded.ok.type.label} · {formatBytes(decoded.ok.bytes.length)}
          </span>
        ) : decoded.error ? (
          <span className="text-destructive">Not readable</span>
        ) : (
          <span className="text-dim">Waiting for text</span>
        )
      }
    >
      {!pasted.trim() && (
        <p className="mt-3.5 font-sans text-[12.5px] text-faint">
          Paste in the settings above. The picture shows here as soon as it reads.
        </p>
      )}
      {decoded.error && (
        <p role="alert" className="mt-3.5 font-sans text-[12.5px] text-destructive">
          {decoded.error}
        </p>
      )}
      {decoded.ok && (
        <div className="mt-3.5 flex flex-col gap-2">
          {previewUrl ? (
            <div className="flex justify-center border border-line-soft bg-[repeating-conic-gradient(#2a2a2a_0_25%,#1f1f1f_0_50%)] bg-[length:16px_16px] p-3">
              <img
                src={previewUrl}
                alt="The decoded picture"
                className="max-h-[50vh] max-w-full object-contain"
              />
            </div>
          ) : (
            <p className="font-sans text-[12.5px] text-soft">
              This is a {decoded.ok.type.label} file, which this browser cannot show. Save it and
              open it in an app that reads {decoded.ok.type.label}.
            </p>
          )}
          {decoded.ok.mismatch && (
            <p className="readout text-[10px] text-egress normal-case">{decoded.ok.mismatch}</p>
          )}
        </div>
      )}
    </Panel>
  )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      needsFiles={mode === 'encode'}
      canRun={mode === 'encode' ? Boolean(current) : Boolean(decoded.ok)}
      workbench={mode === 'encode' ? encodeBench : decodeBench}
      runLabel={mode === 'encode' ? 'SAVE AS .TXT' : 'SAVE PICTURE'}
      onRun={run}
      intakeHint="A picture to encode. To decode, choose Text → picture and paste; no file needed."
      footnote="Converted in this tab. Nothing is uploaded."
      settings={
        <>
          <Field label="Direction">
            <Segmented
              label="Direction"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'encode', label: 'Picture → text' },
                { value: 'decode', label: 'Text → picture' },
              ]}
            />
          </Field>

          {mode === 'encode' ? (
            <>
              <Field label="Write as">
                <Segmented label="Write as" value={format} onChange={setFormat} options={FORMATS} />
              </Field>
              {format === 'html' && (
                <Field label="Alt text" htmlFor="b64-alt">
                  <Input
                    id="b64-alt"
                    value={alt}
                    onChange={(e) => setAlt(e.target.value)}
                    placeholder="What the picture shows"
                    className="h-10 text-sm"
                  />
                </Field>
              )}
              <p className="font-sans text-[12px] leading-relaxed text-faint">
                {format === 'uri' &&
                  'A data URI works anywhere a URL does: src, href, url() or JSON.'}
                {format === 'base64' &&
                  'Just the encoded bytes, for APIs and config files that add their own prefix.'}
                {format === 'css' && 'A ready rule to paste inside a CSS selector.'}
                {format === 'html' && 'A complete <img> tag to paste into a page or an email.'}
              </p>
            </>
          ) : (
            <Field label="Base64 or data URI" htmlFor="b64-paste">
              <Textarea
                id="b64-paste"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={8}
                spellCheck={false}
                placeholder="data:image/png;base64,iVBORw0KGgo… or bare base64. CSS url(…) and <img src> are fine too."
                aria-invalid={Boolean(decoded.error)}
                className="min-h-40 font-mono text-[11.5px] break-all"
              />
            </Field>
          )}
        </>
      }
    />
  )
}
