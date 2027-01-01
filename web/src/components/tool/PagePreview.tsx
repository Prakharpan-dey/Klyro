import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { Panel } from '@/components/console/Panel'
import { Button } from '@/components/ui/button'
import { closePdf, openPdf, renderPage } from '@/ops/pdf/core/pdfjs'

/**
 * One page of a PDF, with room to show what a setting will do to it.
 *
 * The page sits on a sheet. By default the two are the same size; `sheet` can
 * make the paper larger than the page, or the page smaller than the paper.
 * Everything handed out and taken in is in points or in fractions, never in
 * screen pixels, so what is drawn here lines up at any width.
 */

export interface PageSize {
  /** as the reader sees it, in points, page rotation already applied */
  width: number
  height: number
}

export interface SheetLayout extends PageSize {
  /** where the page goes on the sheet, as fractions of the sheet from its top left */
  page: { x: number; y: number; w: number; h: number }
}

interface PagePreviewProps {
  file: File
  /** 0-based */
  page: number
  onPageChange: (page: number) => void
  label?: string
  hint?: ReactNode
  meta?: ReactNode
  sheet?: (size: PageSize, page: number) => SheetLayout
  /** 'transparent' lets an underlay show through where nothing is printed */
  background?: string
  /** drawn on the sheet, behind the page */
  underlay?: ReactNode
  /** drawn on top, covering the sheet exactly */
  overlay?: ReactNode | ((size: PageSize) => ReactNode)
  /** extra styling for the page itself, e.g. a rotation */
  pageStyle?: CSSProperties
  onUnavailable?: () => void
}

const MAX_WIDTH = 640

export function PagePreview({
  file,
  page,
  onPageChange,
  label = 'C · Preview',
  hint,
  meta,
  sheet,
  background = '#ffffff',
  underlay,
  overlay,
  pageStyle,
  onUnavailable,
}: PagePreviewProps) {
  const holder = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState<{ file: File; doc: PDFDocumentProxy }>()
  const [failed, setFailed] = useState<{ file: File; message: string }>()
  const [size, setSize] = useState<PageSize>()

  // callers pass a fresh arrow each render; reopening the file for that would
  // race the page render
  const unavailable = useRef(onUnavailable)
  useEffect(() => {
    unavailable.current = onUnavailable
  })

  useEffect(() => {
    let closed = false
    let doc: PDFDocumentProxy | undefined
    openPdf(file)
      .then((result) => {
        if (closed) return void closePdf(result)
        doc = result
        setOpened({ file, doc: result })
      })
      .catch(() => {
        if (closed) return
        setFailed({ file, message: 'This PDF cannot be shown here' })
        unavailable.current?.()
      })
    return () => {
      closed = true
      if (doc) void closePdf(doc)
    }
  }, [file])

  // a document that belongs to the previous file has already been closed
  const doc = opened?.file === file ? opened.doc : undefined
  const error = failed?.file === file ? failed.message : undefined
  const pages = doc?.numPages ?? 0
  const shown = Math.min(Math.max(page, 0), Math.max(pages - 1, 0))

  useEffect(() => {
    if (!doc) return
    let live = true
    const draw = async () => {
      try {
        const source = await doc.getPage(shown + 1)
        const base = source.getViewport({ scale: 1 })
        const ratio = window.devicePixelRatio || 1
        const canvas = await renderPage(doc, shown, (MAX_WIDTH * ratio) / base.width, background)
        if (!live) return
        canvas.className = 'block size-full'
        setSize({ width: base.width, height: base.height })
        holder.current?.replaceChildren(canvas)
      } catch {
        if (live) setFailed({ file, message: 'This page could not be drawn' })
      }
    }
    void draw()
    return () => {
      live = false
    }
  }, [doc, file, shown, background])

  const plain: PageSize = size ?? { width: 595, height: 842 }
  const layout = sheet?.(plain, shown) ?? { ...plain, page: { x: 0, y: 0, w: 1, h: 1 } }
  const percent = (value: number) => `${value * 100}%`

  return (
    <Panel
      label={label}
      tone="deep"
      meta={
        error ? (
          <span className="text-destructive">{error}</span>
        ) : (
          <span className="text-dim">
            {pages ? (meta ?? `Page ${shown + 1} of ${pages}`) : 'Opening…'}
          </span>
        )
      }
    >
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          onClick={() => onPageChange(shown - 1)}
          disabled={shown === 0}
          aria-label="Previous page"
          className="size-8 p-0"
        >
          <CaretLeftIcon />
        </Button>
        <Button
          variant="outline"
          onClick={() => onPageChange(shown + 1)}
          disabled={shown >= pages - 1}
          aria-label="Next page"
          className="size-8 p-0"
        >
          <CaretRightIcon />
        </Button>
        {meta && pages > 0 && (
          <span className="readout text-faint">
            Page {shown + 1} of {pages}
          </span>
        )}
        {hint && <span className="ml-auto readout text-faint">{hint}</span>}
      </div>

      <div className="mt-3 flex justify-center border border-line-soft bg-raised p-4">
        <div
          role="img"
          aria-label={`Preview of page ${shown + 1}`}
          className="relative w-full overflow-hidden bg-white"
          style={{
            // tall pages are held to the height of the screen, not cut off
            maxWidth: `min(${MAX_WIDTH}px, calc(70vh * ${layout.width / layout.height}))`,
            aspectRatio: layout.width / layout.height,
          }}
        >
          {underlay && <div className="absolute inset-0">{underlay}</div>}
          <div
            ref={holder}
            role="img"
            aria-label={`Page ${shown + 1}`}
            className="absolute"
            style={{
              left: percent(layout.page.x),
              top: percent(layout.page.y),
              width: percent(layout.page.w),
              height: percent(layout.page.h),
              ...pageStyle,
            }}
          />
          {overlay && (
            <div className="absolute inset-0">
              {typeof overlay === 'function' ? overlay(plain) : overlay}
            </div>
          )}
        </div>
      </div>
    </Panel>
  )
}
