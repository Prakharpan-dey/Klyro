import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { XIcon } from '@phosphor-icons/react'
import { boxFromPoints } from '@/ops/image/engine/adjustOps'
import type { Rect } from '@/ops/image/engine/pixels'

/**
 * Laid over the preview: drag anywhere to add a box, the cross on a box
 * removes it. Boxes are fractions of the picture, so they land on the same
 * spot of the full-size file as they do on the shrunk preview.
 */

interface BoxDrawerProps {
  boxes: Rect[]
  onAdd: (box: Rect) => void
  onRemove: (index: number) => void
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

const place = (r: Rect) => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.width * 100}%`,
  height: `${r.height * 100}%`,
})

export function BoxDrawer({ boxes, onAdd, onRemove }: BoxDrawerProps) {
  const layer = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<Rect | null>(null)

  const start = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.target !== layer.current) return
    event.preventDefault()
    const node = layer.current
    const bounds = node.getBoundingClientRect()
    const at = (e: { clientX: number; clientY: number }) => ({
      x: clamp01((e.clientX - bounds.left) / bounds.width),
      y: clamp01((e.clientY - bounds.top) / bounds.height),
    })
    const from = at(event)
    node.setPointerCapture(event.pointerId)

    const move = (e: PointerEvent) => setDraft(boxFromPoints(from, at(e)))
    const finish = (e: PointerEvent) => {
      const box = e.type === 'pointerup' ? boxFromPoints(from, at(e)) : null
      if (box) onAdd(box)
      setDraft(null)
      node.removeEventListener('pointermove', move)
      node.removeEventListener('pointerup', finish)
      node.removeEventListener('pointercancel', finish)
    }
    node.addEventListener('pointermove', move)
    node.addEventListener('pointerup', finish)
    node.addEventListener('pointercancel', finish)
  }

  return (
    <div
      ref={layer}
      onPointerDown={start}
      aria-label="Drag on the picture to add a box"
      className="absolute inset-0 cursor-crosshair touch-none"
    >
      {boxes.map((box, i) => (
        <div
          key={`${box.x}-${box.y}-${box.width}-${box.height}`}
          className="pointer-events-none absolute border border-primary"
          style={place(box)}
        >
          <span className="absolute -top-px -left-px bg-primary px-1 readout text-[9px] leading-tight text-primary-foreground">
            {i + 1}
          </span>
          <button
            type="button"
            onClick={() => onRemove(i)}
            aria-label={`Remove box ${i + 1}`}
            className="pointer-events-auto absolute -top-2.5 -right-2.5 grid size-5 cursor-pointer place-items-center border border-primary bg-background text-foreground hover:bg-primary hover:text-primary-foreground"
          >
            <XIcon className="size-3" />
          </button>
        </div>
      ))}
      {draft && (
        <div
          className="pointer-events-none absolute border border-dashed border-primary bg-primary/15"
          style={place(draft)}
        />
      )}
    </div>
  )
}
