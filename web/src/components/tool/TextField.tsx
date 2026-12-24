import { Field } from '@/components/console/Field'
import { Input } from '@/components/ui/input'

/** A short text typed on one line. */
export function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  aside,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  aside?: string
}) {
  return (
    <Field label={label} htmlFor={id} aside={aside}>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        className="h-10 font-mono text-sm"
      />
    </Field>
  )
}
