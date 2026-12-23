import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { SelectBox } from '@/components/tool/SelectBox'
import { offsetAt, offsetText, ownZone, timeZones } from '@/ops/dev/system/time'

/** Every time zone, with your own and UTC at the top. */
export function ZoneField({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  // four hundred zones take a moment to work out, so it is done once
  const [options] = useState(() => {
    const now = Date.now()
    const own = ownZone()
    const name = (zone: string) =>
      `${zone.replaceAll('_', ' ')} (${zone === 'UTC' ? '+00:00' : offsetText(offsetAt(now, zone))})`
    const rest = timeZones().filter((zone) => zone !== own && zone !== 'UTC')
    return [
      { value: own, label: `${name(own)} · yours` },
      ...(own === 'UTC' ? [] : [{ value: 'UTC', label: name('UTC') }]),
      ...rest.map((zone) => ({ value: zone, label: name(zone) })),
    ]
  })
  return (
    <Field label={label} htmlFor={id}>
      <SelectBox id={id} value={value} onChange={onChange} options={options} />
    </Field>
  )
}
