import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

export function SwitchRow({
  id,
  label,
  checked,
  onChange,
}: {
  id: string
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3 pointer-coarse:min-h-11">
      <Label htmlFor={id} className="font-sans text-[13px] text-soft">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}
