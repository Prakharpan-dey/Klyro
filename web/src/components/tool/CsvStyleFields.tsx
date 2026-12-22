import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import type { useCsvStyle } from '@/hooks/useCsvStyle'
import { SwitchRow } from './SwitchRow'

/** What the written CSV looks like: its separator, and two courtesies to Excel. */
export function CsvStyleFields({ csv }: { csv: ReturnType<typeof useCsvStyle> }) {
  const { style } = csv
  return (
    <>
      <Field label="Separate cells with">
        <Segmented
          label="Separate cells with"
          value={style.delimiter}
          onChange={csv.setDelimiter}
          options={[
            { value: ',', label: ',' },
            { value: ';', label: ';' },
            { value: '\t', label: 'Tab' },
            { value: '|', label: '|' },
          ]}
        />
      </Field>
      <SwitchRow
        id="csv-mark"
        label="Show accents properly in Excel"
        checked={Boolean(style.mark)}
        onChange={csv.setMark}
      />
      <SwitchRow
        id="csv-safe"
        label="Stop formulas from running"
        checked={Boolean(style.safe)}
        onChange={csv.setSafe}
      />
    </>
  )
}
