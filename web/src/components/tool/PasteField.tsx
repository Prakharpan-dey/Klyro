import { Field } from '@/components/console/Field'
import { Textarea } from '@/components/ui/textarea'
import type { useDataInput } from '@/hooks/useDataInput'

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
    <Field label={label} htmlFor="paste">
      <Textarea
        id="paste"
        value={input.pasted}
        onChange={(e) => input.setPasted(e.target.value)}
        rows={6}
        spellCheck={false}
        placeholder={placeholder}
        // the box grows with its text, and a pasted file can be thousands of lines
        className="max-h-72 min-h-32 font-mono text-[11.5px] whitespace-pre"
      />
    </Field>
  )
}
