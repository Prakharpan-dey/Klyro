import { useEffect, useRef, useState } from 'react'
import {
  CaretLeftIcon,
  CaretRightIcon,
  MinusIcon,
  PlusIcon,
  PresentationIcon,
} from '@phosphor-icons/react'
import { Dropzone } from '@/components/console/Dropzone'
import { Panel } from '@/components/console/Panel'
import { ToolHeader } from '@/components/tool/ToolHeader'
import { Button } from '@/components/ui/button'
import { useToolFiles } from '@/hooks/useToolFiles'
import { closePdf, openPdf, renderPage } from '@/ops/pdf/core/pdfjs'
import { formatBytes } from '@/lib/format'
import { useToolSeo } from '@/hooks/useToolSeo'
import { cn } from '@/lib/utils'
import { meta } from './meta'

export default function ViewPdfTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const holder = useRef<HTMLDivElement>(null)
  const [pageCount, setPageCount] = useState(0)
  const [page, setPage] = useState(0)
  const [zoom, setZoom] = useState(1.2)
  const [error, setError] = useState<string>()
  const [refused, setRefused] = useState(false)
  const file = files.list[0]
  const about = useToolSeo(meta)?.about

  useEffect(() => {
    if (!file) return
    let cancelled = false
    let doc: Awaited<ReturnType<typeof openPdf>> | null = null

    ;(async () => {
      try {
        doc = await openPdf(file)
        if (cancelled) return
        // a page that is wider than the screen starts out as wide as it
        const { width } = (await doc.getPage(1)).getViewport({ scale: 1 })
        const room = (holder.current?.clientWidth ?? 800) - 32
        if (cancelled) return
        setZoom(Math.max(0.3, Math.min(1.2, Math.floor((room / width) * 20) / 20)))
        setPageCount(doc.numPages)
        setPage(0)
        setError(undefined)
        setRefused(false)
      } catch (err) {
        if (cancelled) return
        // drop the last document's pages so they do not read as this file's
        setPageCount(0)
        setPage(0)
        holder.current?.replaceChildren()
        const locked = err instanceof Error && err.name === 'PasswordException'
        setError(
          locked
            ? 'This PDF is locked with a password. Unlock it with Decrypt PDF first, then open the copy here.'
            : `${file.name} could not be opened as a PDF. It may be damaged, or not a PDF at all.`,
        )
      }
    })()

    return () => {
      cancelled = true
      if (doc) closePdf(doc)
    }
  }, [file])

  // render the current page whenever it, the zoom or the file changes
  useEffect(() => {
    if (!file || !pageCount) return
    let cancelled = false

    ;(async () => {
      let doc: Awaited<ReturnType<typeof openPdf>>
      try {
        doc = await openPdf(file)
      } catch {
        return // the effect above reports it
      }
      try {
        // as many dots as the screen has, and no more than a phone can hold
        const own = await doc.getPage(Math.min(page, doc.numPages - 1) + 1)
        const { width, height } = own.getViewport({ scale: zoom })
        const sharp = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(16e6 / (width * height)))
        const canvas = await renderPage(doc, Math.min(page, doc.numPages - 1), zoom * sharp)
        canvas.style.width = `${Math.round(width)}px`
        canvas.style.height = `${Math.round(height)}px`
        if (cancelled || !holder.current) return
        canvas.className = 'mx-auto block bg-white shadow-[0_10px_40px_rgba(0,0,0,.5)]'
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', `Page ${page + 1}`)
        holder.current.replaceChildren(canvas)
      } finally {
        await closePdf(doc)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [file, page, zoom, pageCount])

  // full screen shows whole pages as large as the screen, one at a time
  const [presenting, setPresenting] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const present = async () => {
    setRefused(false)
    try {
      await stage.current!.requestFullscreen()
      setPresenting(true)
    } catch {
      setRefused(true)
    }
  }
  useEffect(() => {
    const change = () => setPresenting(document.fullscreenElement === stage.current)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  useEffect(() => {
    if (!presenting || !file) return
    let live = true
    void (async () => {
      const doc = await openPdf(file)
      try {
        const own = await doc.getPage(page + 1)
        const { width, height } = own.getViewport({ scale: 1 })
        const sharp = Math.min(2, window.devicePixelRatio || 1)
        const scale = Math.min(innerWidth / width, innerHeight / height)
        const canvas = await renderPage(doc, page, scale * sharp)
        if (!live || !stage.current) return
        canvas.style.width = `${Math.floor(width * scale)}px`
        canvas.style.height = `${Math.floor(height * scale)}px`
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', `Page ${page + 1}`)
        stage.current.replaceChildren(canvas)
      } finally {
        await closePdf(doc)
      }
    })()
    return () => {
      live = false
    }
  }, [presenting, file, page])
  useEffect(() => {
    if (!presenting) return
    const keys = (event: KeyboardEvent) => {
      const to: Record<string, number> = {
        ArrowRight: 1,
        ArrowDown: 1,
        PageDown: 1,
        ' ': 1,
        Enter: 1,
        ArrowLeft: -1,
        ArrowUp: -1,
        PageUp: -1,
        Backspace: -1,
        Home: -pageCount,
        End: pageCount,
      }
      if (!to[event.key]) return
      event.preventDefault()
      setPage((p) => Math.max(0, Math.min(pageCount - 1, p + to[event.key])))
    }
    addEventListener('keydown', keys)
    return () => removeEventListener('keydown', keys)
  }, [presenting, pageCount])

  const step = (delta: number) => setPage((p) => Math.max(0, Math.min(pageCount - 1, p + delta)))

  return (
    <div className="flex flex-col gap-3.5">
      <ToolHeader meta={meta} about={about} />

      <Panel
        label="A · Document"
        meta={
          file ? (
            <span className="text-dim">
              {file.name} · {formatBytes(file.size)}
            </span>
          ) : (
            <span className="text-dim">Nothing open</span>
          )
        }
      >
        {!file && (
          <Dropzone
            onFiles={files.add}
            accept={meta.accept}
            multiple={false}
            className="mt-3.5"
            hint="The file is opened in this tab only."
          />
        )}
        {files.rejected > 0 && !file && (
          <p role="alert" className="mt-2 font-sans text-[12.5px] leading-relaxed text-egress">
            That file is not a PDF
          </p>
        )}

        {file && (
          <>
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => step(-1)}
                disabled={page === 0}
                aria-label="Previous page"
              >
                <CaretLeftIcon />
              </Button>
              <span className="readout min-w-24 text-center text-dim">
                {pageCount ? `${page + 1} / ${pageCount}` : '…'}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => step(1)}
                disabled={page + 1 >= pageCount}
                aria-label="Next page"
              >
                <CaretRightIcon />
              </Button>

              <span className="mx-2 h-5 w-px bg-line-soft" />

              <Button
                variant="outline"
                size="sm"
                onClick={() => setZoom((z) => Math.max(0.3, z - 0.2))}
                aria-label="Zoom out"
              >
                <MinusIcon />
              </Button>
              <span className="readout w-14 text-center text-dim">{Math.round(zoom * 100)}%</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setZoom((z) => Math.min(3, z + 0.2))}
                aria-label="Zoom in"
              >
                <PlusIcon />
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => void present()}
                disabled={!pageCount}
                className="tracking-[0.1em]"
              >
                <PresentationIcon data-icon="inline-start" />
                FULL SCREEN
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={files.clear}
                className="ml-auto text-faint"
              >
                CLOSE
              </Button>
            </div>

            {refused && (
              <p role="alert" className="mt-3 font-sans text-sm text-egress">
                This browser does not let a page fill the screen. iPhones, for one, do not.
              </p>
            )}
            {/* kept in the page all the time, as only something that is there can fill the screen */}
            <div
              ref={stage}
              onClick={(event) => step(event.clientX < innerWidth / 3 ? -1 : 1)}
              className={cn(
                'items-center justify-center bg-black',
                presenting ? 'flex' : 'h-0 overflow-hidden',
              )}
            />

            {error && <p className="mt-3 font-sans text-sm text-destructive">{error}</p>}

            <div
              ref={holder}
              className={cn(
                'mt-3.5 max-h-[70vh] overflow-auto border border-line-soft bg-raised p-4',
                !pageCount && 'min-h-40',
              )}
            />
          </>
        )}
      </Panel>
    </div>
  )
}
