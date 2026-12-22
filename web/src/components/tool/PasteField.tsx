import { Field } from '@/components/console/Field'
import { Textarea } from '@/components/ui/textarea'
import type { useDataInput } from '@/hooks/useDataInput'

/** A box for text that came from somewhere else, set in a fixed-width face. */
export function PasteBox({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <Field label={label} htmlFor={id}>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={6}
        spellCheck={false}
        placeholder={placeholder}
        // the box grows with its text, and a pasted file can be thousands of lines
        className="max-h-72 min-h-32 font-mono text-[11.5px] whitespace-pre"
      />
    </Field>
  )
}

/** The box to paste into, for when there is no file. */
export function PasteField({
  input,
  label,
  placeholder,
}: {
  input: ReturnType<typeof useDataInput>
  label: string
  placeholder: string
}) {
  if (!input.canPaste) return null
  return (
    <PasteBox
      id="paste"
      label={label}
      value={input.pasted}
      onChange={input.setPasted}
      placeholder={placeholder}
    />
  )
}
