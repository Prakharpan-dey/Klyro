import { useCallback, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { ChartData } from '@/ops/data/chart/data'
import { drawChart, type Theme } from '@/ops/data/chart/draw'

/**
 * A chart that fits the room it has and answers the pointer. The drawing is
 * shown as a picture, so nothing in the data can become part of the page; the
 * readout is laid over it.
 */
export function ChartView({
  data,
  title,
  theme,
}: {
  data: ChartData
  title: string
  theme: Theme
}) {
  const [width, setWidth] = useState(0)
  const [at, setAt] = useState<number>()

  // measured at once and then watched: a page in the background is never told of sizes
  const box = useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    setWidth(element.clientWidth)
    const watch = new ResizeObserver(() => setWidth(element.clientWidth))
    watch.observe(element)
    return () => watch.disconnect()
  }, [])

  const drawing = useMemo(
    () => (width ? drawChart(data, { title, theme, width: Math.max(300, width) }) : undefined),
    [data, title, theme, width],
  )
  const source = useMemo(
    () => drawing && `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing.svg)}`,
    [drawing],
  )
  const hits = drawing?.hits ?? []
  const hit = at === undefined ? undefined : hits[at]

  const point = (e: PointerEvent) => {
    if (!drawing) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * drawing.width
    const y = ((e.clientY - rect.top) / rect.height) * drawing.height
    let best: number | undefined
    let distance = Infinity
    hits.forEach((each, i) => {
      const dx = drawing.seek === 'y' ? 0 : each.x - x
      const dy = drawing.seek === 'x' ? 0 : each.y - y
      const own = dx * dx + dy * dy
      if (own < distance) {
        distance = own
        best = i
      }
    })
    setAt(best)
  }

  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (e.key === 'Escape') setAt(undefined)
    if (!step || !hits.length) return
    e.preventDefault()
    setAt((now) => (now === undefined ? 0 : Math.min(hits.length - 1, Math.max(0, now + step))))
  }

  const right = hit && drawing ? hit.x > drawing.width / 2 : false

  return (
    <div ref={box} className="mt-3.5">
      {drawing && (
        <div
          role="group"
          tabIndex={0}
          aria-label="Chart. Use the arrow keys to read its values."
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => setAt(undefined)}
          onBlur={() => setAt(undefined)}
          onKeyDown={onKey}
          className="relative border border-line-soft outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <img src={source} alt={title || 'The chart'} className="block w-full" draggable={false} />
          {hit && (
            <>
              {drawing.seek === 'x' && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute w-px bg-line-strong"
                  style={{
                    left: `${(hit.x / drawing.width) * 100}%`,
                    top: `${(drawing.plot.top / drawing.height) * 100}%`,
                    height: `${((drawing.plot.bottom - drawing.plot.top) / drawing.height) * 100}%`,
                  }}
                />
              )}
              <div
                role="status"
                className="pointer-events-none absolute z-10 max-w-64 border border-line bg-panel px-3 py-2 font-sans text-[12px] shadow-[0_10px_30px_rgba(0,0,0,.4)]"
                style={{
                  left: `${(hit.x / drawing.width) * 100}%`,
                  top: `${(hit.y / drawing.height) * 100}%`,
                  transform: `translate(${right ? 'calc(-100% - 12px)' : '12px'}, -50%)`,
                }}
              >
                <div className="truncate text-dim">{hit.title}</div>
                {hit.rows.map((row, i) => (
                  <div key={i} className="mt-0.5 flex items-center gap-2">
                    <span
                      aria-hidden
                      className="h-0.5 w-3 shrink-0"
                      style={{ background: row.color }}
                    />
                    <span className="font-medium text-foreground">{row.value}</span>
                    <span className="truncate text-dim">{row.name}</span>
                  </div>
                ))}
                {!hit.rows.length && <div className="text-dim">No value</div>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
