import { cn } from '@/lib/utils'
import { strength } from '@/ops/dev/make/password'

const TONES = {
  Weak: 'text-destructive',
  Fair: 'text-egress',
  Strong: 'text-local',
  'Very strong': 'text-local',
}

/** How hard something random is to guess, by the number of others it could have been. */
export function StrengthLine({ bits }: { bits: number }) {
  const { label, text } = strength(bits)
  return (
    <p role="status" className="mt-3.5 font-sans text-[13px] text-soft">
      <span className={cn('font-medium', TONES[label])}>{label}</span> · {Math.floor(bits)} bits ·{' '}
      {text}
    </p>
  )
}
