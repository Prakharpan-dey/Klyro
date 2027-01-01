import { Field } from '@/components/console/Field'
import { cn } from '@/lib/utils'

/** A few named things to switch on and off, or to pick one of when `one` is set. */
export function Choices<T extends string>({
  label,
  options,
  picked,
  onChange,
  one = false,
  aside,
}: {
  label: string
  options: { value: T; label: string }[]
  picked: T[]
  onChange: (picked: T[]) => void
  one?: boolean
  aside?: string
}) {
  const press = (value: T) => {
    if (one) onChange([value])
    else if (picked.includes(value)) onChange(picked.filter((each) => each !== value))
    // in the order they are listed and not in the order they were pressed
    else onChange(options.map((o) => o.value).filter((v) => v === value || picked.includes(v)))
  }
  return (
    <Field label={label} aside={aside}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map(({ value, label: name }) => {
          const on = picked.includes(value)
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => press(value)}
              className={cn(
                'tap border px-2.5 py-1.5 font-sans text-[12px] outline-none focus-visible:ring-1 focus-visible:ring-ring',
                on
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-line-soft text-soft hover:text-foreground',
              )}
            >
              {name}
            </button>
          )
        })}
      </div>
    </Field>
  )
}
