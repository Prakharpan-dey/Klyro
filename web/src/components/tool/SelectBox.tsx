import { cn } from '@/lib/utils'

/** A plain drop-down, for lists too long for a row of buttons. */
export function SelectBox<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
  className,
}: {
  id?: string
  /** read out when there is no visible label tied to `id` */
  label?: string
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
  className?: string
}) {
  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={cn(
        'h-9 w-full min-w-0 border border-input bg-well px-2 font-sans text-[12.5px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring',
        className,
      )}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}
