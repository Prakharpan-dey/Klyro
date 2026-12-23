import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'

export type Width = '80' | '100' | '120'

/** How long a line may get before it is broken. */
export function WidthField({
  value,
  onChange,
}: {
  value: Width
  onChange: (value: Width) => void
}) {
  return (
    <Field label="Longest line">
      <Segmented
        label="Longest line"
        value={value}
        onChange={onChange}
        options={[
          { value: '80', label: '80' },
          { value: '100', label: '100' },
          { value: '120', label: '120' },
        ]}
      />
    </Field>
  )
}
