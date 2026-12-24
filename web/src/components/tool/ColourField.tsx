import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Input } from '@/components/ui/input'
import { hexOf, readColour } from '@/ops/design/colour/space'

/** A colour, picked or typed in most ways CSS knows. What is handed on is always #rrggbb. */
export function ColourField({
  id,
  label,
  value,
  alpha,
  onChange,
}: {
  id: string
  label: string
  value: string
  /** how much of it covers what is behind; left out where only solid colours work */
  alpha?: number
  /** `alpha` is 1 unless a see-through colour was typed */
  onChange: (hex: string, alpha: number) => void
}) {
  // what is typed stays as it is typed for as long as it means the same colour
  const [typed, setTyped] = useState({ text: value, hex: value, cover: alpha ?? 1 })
  const cover = alpha ?? 1
  const same = typed.hex === value && (alpha === undefined || typed.cover === cover)
  const plain =
    cover < 1
      ? value +
        Math.round(cover * 255)
          .toString(16)
          .padStart(2, '0')
      : value
  const text = same ? typed.text : plain
  const read = readColour(text)
  const wrong = !read
  return (
    <Field label={label} htmlFor={id}>
      <div className="flex gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value, 1)}
          aria-label={`${label}: pick`}
          className="h-10 w-12 shrink-0 cursor-pointer border border-input bg-transparent"
        />
        <Input
          id={id}
          value={text}
          onChange={(e) => {
            const next = readColour(e.target.value)
            const hex = next ? hexOf(next.rgb) : value
            setTyped({ text: e.target.value, hex, cover: next?.alpha ?? cover })
            if (next) onChange(hex, next.alpha)
          }}
          // what is no colour is not kept, or it would come back later
          onBlur={() => wrong && setTyped({ text: plain, hex: value, cover })}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          aria-invalid={wrong}
          aria-describedby={wrong ? `${id}-wrong` : undefined}
          className="h-10 min-w-0 font-mono text-sm"
        />
      </div>
      {read && read.alpha < 1 && alpha === undefined && (
        <p className="font-sans text-[12px] text-faint">Used as a solid colour here.</p>
      )}
      {wrong && (
        <p id={`${id}-wrong`} className="font-sans text-[12px] text-destructive">
          Not a colour. Try #ff8800, rgb(255 136 0), hsl(32 100% 50%) or tomato
        </p>
      )}
    </Field>
  )
}
