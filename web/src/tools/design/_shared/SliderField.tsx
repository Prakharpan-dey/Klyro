import { Field } from '@/components/console/Field'
import { Slider } from '@/components/ui/slider'

/** A number that is easier to find by eye than to type. */
export function SliderField({
  label,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  unit = '',
  shown,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max: number
  step?: number
  unit?: string
  /** in place of the number, where it stands for something else */
  shown?: string
}) {
  return (
    <Field label={label} aside={shown ?? `${value}${unit}`}>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={([next]) => onChange(next)}
        aria-label={label}
      />
    </Field>
  )
}
