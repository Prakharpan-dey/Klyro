import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'

export type Indent = '2' | '4' | 'tab'

export function IndentField({
  value,
  onChange,
}: {
  value: Indent
  onChange: (value: Indent) => void
}) {
  return (
    <Field label="Indent">
      <Segmented
        label="Indent"
        value={value}
        onChange={onChange}
        options={[
          { value: '2', label: '2 spaces' },
          { value: '4', label: '4 spaces' },
          { value: 'tab', label: 'Tab' },
        ]}
      />
    </Field>
  )
}
