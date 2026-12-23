import type { ClipboardEvent } from 'react'
import { Field } from '@/components/console/Field'
import { Textarea } from '@/components/ui/textarea'
import type { useDataInput } from '@/hooks/useDataInput'
import { cn } from '@/lib/utils'

/** A box for text that came from somewhere else, set in a fixed-width face. */
export function PasteBox({
  id,
  label,
  value,
  onChange,
  placeholder,
  html,
  prose,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  /** take the formatting of what is pasted from a web page or a document, as HTML */
  html?: boolean
  /** sentences, which wrap; otherwise lines, which do not */
  prose?: boolean
}) {
  const paste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const page = event.clipboardData.getData('text/html')
    const plain = event.clipboardData.getData('text/plain')
    // HTML copied out of an editor is wanted as it is, not the colours it had there; an
    // article that only mentions a tag is not HTML
    if (!html || !page || /^\s*<[a-z!][\s\S]*>\s*$/i.test(plain)) return
    event.preventDefault()
    const { selectionStart, selectionEnd } = event.currentTarget
    onChange(value.slice(0, selectionStart) + page + value.slice(selectionEnd))
  }
  return (
    <Field label={label} htmlFor={id}>
      <Textarea
        onPaste={paste}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={6}
        spellCheck={false}
        placeholder={placeholder}
        // the box grows with its text, and a pasted file can be thousands of lines
        className={cn(
          'max-h-72 min-h-32 font-mono text-[11.5px]',
          prose ? 'break-words whitespace-pre-wrap' : 'whitespace-pre',
        )}
      />
    </Field>
  )
}

/** The box to paste into, for when there is no file. */
export function PasteField({
  input,
  label,
  placeholder,
  html,
  prose,
}: {
  input: ReturnType<typeof useDataInput>
  label: string
  placeholder: string
  html?: boolean
  prose?: boolean
}) {
  if (!input.canPaste) return null
  return (
    <PasteBox
      id="paste"
      label={label}
      value={input.pasted}
      onChange={input.setPasted}
      placeholder={placeholder}
      html={html}
      prose={prose}
    />
  )
}
