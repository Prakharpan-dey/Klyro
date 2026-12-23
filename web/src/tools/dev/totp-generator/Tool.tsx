import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { CopyButton } from '@/components/tool/CopyButton'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { useAsync } from '@/hooks/useAsync'
import { useNow } from '@/hooks/useNow'
import { attempt } from '@/lib/attempt'
import { randomBytes } from '@/ops/dev/make/chance'
import { toBase32 } from '@/ops/dev/encode/bytes'
import { readTotp, totpCode, type TotpSettings } from '@/ops/dev/make/totp'
import { meta } from './meta'

const spaced = (code: string) => {
  const half = Math.ceil(code.length / 2)
  return `${code.slice(0, half)} ${code.slice(half)}`
}

export default function TotpGeneratorTool() {
  const [text, setText] = useState('')
  const [own, setOwn] = useState<Pick<TotpSettings, 'digits' | 'period' | 'hash'>>({
    digits: 6,
    period: 30,
    hash: 'SHA-1',
  })
  const link = /^\s*otpauth:/i.test(text)
  const read = useMemo(() => (text.trim() ? attempt(() => readTotp(text)) : undefined), [text])
  // a link says how its codes are made; a bare secret does not
  const settings = read?.value && (link ? read.value : { ...read.value, ...own })
  const now = useNow(250, Boolean(settings))

  const period = settings?.period ?? 30
  const turn = Math.floor(now / 1000 / period)
  const left = period - ((now / 1000) % period)
  const codes = useAsync(
    async () =>
      settings &&
      Promise.all([
        totpCode(settings, turn * period * 1000),
        totpCode(settings, (turn + 1) * period * 1000),
      ]),
    JSON.stringify([settings, turn]),
  )

  return (
    <LiveLayout
      meta={meta}
      footnote="Worked out in this tab. The secret is not kept"
      settings={
        <>
          <Field label="Secret, or otpauth:// link" htmlFor="tg-secret">
            <Input
              id="tg-secret"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="JBSW Y3DP EHPK 3PXP"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              className="h-10 font-mono text-sm"
            />
          </Field>
          <Button
            variant="outline"
            onClick={() => setText(toBase32(randomBytes(20)))}
            className="self-start"
          >
            MAKE A TEST SECRET
          </Button>
          {link ? (
            settings && (
              <p className="font-sans text-[12.5px] text-soft">
                {settings.label ? `For ${settings.label}. ` : ''}
                {settings.digits} digits, new every {settings.period} seconds, {settings.hash}.
              </p>
            )
          ) : (
            <>
              <Field label="Digits">
                <Segmented
                  label="Digits"
                  value={String(own.digits)}
                  onChange={(digits) => setOwn({ ...own, digits: Number(digits) })}
                  options={['6', '7', '8'].map((value) => ({ value, label: value }))}
                />
              </Field>
              <Field label="A new one every">
                <Segmented
                  label="A new one every"
                  value={String(own.period)}
                  onChange={(seconds) => setOwn({ ...own, period: Number(seconds) })}
                  options={[
                    { value: '30', label: '30 seconds' },
                    { value: '60', label: '60 seconds' },
                  ]}
                />
              </Field>
              <Field label="Hash">
                <Segmented
                  label="Hash"
                  value={own.hash}
                  onChange={(hash) => setOwn({ ...own, hash })}
                  options={(['SHA-1', 'SHA-256', 'SHA-512'] as const).map((value) => ({
                    value,
                    label: value,
                  }))}
                />
              </Field>
              <p className="font-sans text-[12px] leading-relaxed text-faint">
                Nearly every site uses 6 digits, 30 seconds and SHA-1.
              </p>
            </>
          )}
        </>
      }
    >
      {!read ? (
        <Hint>Paste a secret, and its code shows here.</Hint>
      ) : read.problem || codes?.error ? (
        <Problem>{read.problem ?? codes?.error}</Problem>
      ) : (
        codes?.value && (
          <div className="mt-5">
            <div className="flex items-center gap-3">
              <output
                aria-label="The code now"
                className="font-mono text-[44px] leading-none font-medium tracking-[0.06em] text-foreground"
              >
                {spaced(codes.value[0])}
              </output>
              <CopyButton value={codes.value[0]} label="the code" className="text-lg" />
            </div>
            <Progress
              value={(left / period) * 100}
              aria-label="Time left"
              className="mt-4 h-1.5 bg-line-soft"
            />
            <p className="mt-2 font-sans text-[12.5px] text-soft">
              {Math.ceil(left)} seconds left. The next one is{' '}
              <span className="font-mono text-foreground">{spaced(codes.value[1])}</span>.
            </p>
            <Hint>
              Not accepted? The clock of this computer has to be right: it says{' '}
              {new Date(now).toLocaleTimeString()}.
            </Hint>
          </div>
        )
      )}
    </LiveLayout>
  )
}
