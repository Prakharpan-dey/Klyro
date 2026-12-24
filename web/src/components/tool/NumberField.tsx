import { Field } from '@/components/console/Field'
import { Input } from '@/components/ui/input'
import { numberIn } from '@/lib/numberIn'

/** A whole number typed in, with the limits said when it is outside them. */
export function NumberField({
  id,
  label,
  value,
  onChange,
  low,
  high,
  placeholder,
}: {
  id: string
  label: string
  /** as typed, so that the box can be emptied on the way to another number */
  value: string
  onChange: (value: string) => void
  low: number
  high: number
  /** given, the box may stay empty */
  placeholder?: string
}) {
  const wrong = !(placeholder && !value.trim()) && numberIn(value, low, high) === undefined
  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={low}
        max={high}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={wrong}
        aria-describedby={wrong ? `${id}-wrong` : undefined}
        className="h-10 text-sm"
      />
      {wrong && (
        <p id={`${id}-wrong`} className="font-sans text-[12px] text-destructive">
          A whole number from {low.toLocaleString('en')} to {high.toLocaleString('en')}
        </p>
      )}
    </Field>
  )
}
