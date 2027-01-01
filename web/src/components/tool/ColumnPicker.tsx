import { Field } from '@/components/console/Field'
import { cn } from '@/lib/utils'

/** Picks any number of columns; none picked is a meaning of its own, given by `none`. */
export function ColumnPicker({
  label,
  columns,
  picked,
  onChange,
  none,
}: {
  label: string
  columns: string[]
  picked: string[]
  onChange: (picked: string[]) => void
  /** what happens while nothing is picked, e.g. "all columns" */
  none: string
}) {
  const toggle = (name: string) =>
    onChange(picked.includes(name) ? picked.filter((each) => each !== name) : [...picked, name])

  return (
    <Field label={label} aside={picked.length ? `${picked.length} picked` : none}>
      {columns.length ? (
        <div
          role="group"
          aria-label={label}
          className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto p-px"
        >
          {columns.map((name) => {
            const on = picked.includes(name)
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(name)}
                className={cn(
                  'tap max-w-56 truncate border px-2.5 py-1.5 font-sans text-[12px] outline-none focus-visible:ring-1 focus-visible:ring-ring',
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
      ) : (
        <p className="font-sans text-[12px] text-faint">
          The columns show here once there is a table.
        </p>
      )}
    </Field>
  )
}
