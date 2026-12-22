import { useId, useState } from 'react'
import { Field } from '@/components/console/Field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'

interface PasswordFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  /** shown under the box; `problem` takes its place */
  hint?: string
  problem?: string
  /** lets the browser offer a saved password or stay out of the way */
  fresh?: boolean
}

export function PasswordField({
  label,
  value,
  onChange,
  hint,
  problem,
  fresh = false,
}: PasswordFieldProps) {
  const id = useId()
  const [shown, setShown] = useState(false)
  const note = problem ?? hint
  return (
    <Field label={label} htmlFor={id}>
      <InputGroup className="h-10">
        <InputGroupInput
          id={id}
          type={shown ? 'text' : 'password'}
          autoComplete={fresh ? 'new-password' : 'off'}
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(problem)}
          aria-describedby={note ? `${id}-note` : undefined}
          className="h-full text-sm"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            aria-pressed={shown}
            aria-label={`Show ${label.toLowerCase()}`}
            onClick={() => setShown((s) => !s)}
          >
            {shown ? 'Hide' : 'Show'}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {note && (
        <p
          id={`${id}-note`}
          className={`font-sans text-[12px] leading-relaxed ${problem ? 'text-destructive' : 'text-faint'}`}
        >
          {note}
        </p>
      )}
    </Field>
  )
}
