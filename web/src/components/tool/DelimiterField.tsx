import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import type { Delimiter } from '@/ops/data/table/read'

export type DelimiterChoice = 'auto' | Delimiter

const NAMES: Record<Delimiter, string> = {
  ',': 'comma',
  ';': 'semicolon',
  '\t': 'tab',
  '|': 'pipe',
}

export function DelimiterField({
  value,
  onChange,
  found,
}: {
  value: DelimiterChoice
  onChange: (value: DelimiterChoice) => void
  /** what the file turned out to use, shown while the choice is left open */
  found?: Delimiter
}) {
  return (
    <Field
      label="Separator"
      aside={value === 'auto' && found ? `found: ${NAMES[found]}` : undefined}
    >
      <Segmented
        label="Separator"
        value={value}
        onChange={onChange}
        options={[
          { value: 'auto', label: 'Auto' },
          { value: ',', label: ',' },
          { value: ';', label: ';' },
          { value: '\t', label: 'Tab' },
          { value: '|', label: '|' },
        ]}
      />
    </Field>
  )
}
