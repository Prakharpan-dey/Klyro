import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes } from '@/components/tool/LiveText'
import { ValueRows } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { attempt } from '@/lib/attempt'
import {
  bitOf,
  MAY,
  modeNotes,
  readMode,
  READY_MODES,
  SPECIAL,
  toLetters,
  toOctal,
  toSymbolic,
  WHO,
} from '@/ops/dev/system/chmod'
import { meta } from './meta'

const TITLES = { owner: 'Owner', group: 'Group', others: 'Others' }

export default function ChmodCalculatorTool() {
  const [mode, setMode] = useState(0o644)
  /** kept while it is being typed and is not a mode yet */
  const [typed, setTyped] = useState<string>()
  const problem =
    typed !== undefined && typed.trim() ? attempt(() => readMode(typed)).problem : undefined

  const type = (text: string) => {
    setTyped(text)
    const read = attempt(() => readMode(text))
    if (read.value !== undefined) setMode(read.value)
  }
  const flip = (bit: number) => {
    setMode(mode ^ bit)
    setTyped(undefined)
  }

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse font-sans text-[13px]">
              <caption className="sr-only">Who may do what</caption>
              <thead>
                <tr className="text-dim">
                  <td />
                  {MAY.map((may) => (
                    <th key={may} scope="col" className="py-2 font-normal capitalize">
                      {may}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {WHO.map((who, w) => (
                  <tr key={who} className="border-t border-line-soft">
                    <th scope="row" className="py-2 text-left font-normal text-foreground">
                      {TITLES[who]}
                    </th>
                    {MAY.map((may, m) => (
                      <td key={may} className="py-1 text-center">
                        <label className="inline-flex cursor-pointer p-2">
                          <span className="sr-only">
                            {TITLES[who]} may {may}
                          </span>
                          <input
                            type="checkbox"
                            checked={Boolean(mode & bitOf(w, m))}
                            onChange={() => flip(bitOf(w, m))}
                            className="size-4 accent-primary"
                          />
                        </label>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Field label="Or type it" htmlFor="cc-mode">
            <Input
              id="cc-mode"
              value={typed ?? toOctal(mode)}
              onChange={(e) => type(e.target.value)}
              onBlur={() => !problem && setTyped(undefined)}
              placeholder="755, rwxr-xr-x or u=rwx,g=rx"
              spellCheck={false}
              autoCapitalize="off"
              aria-invalid={Boolean(problem)}
              aria-describedby={problem ? 'cc-problem' : undefined}
              className="h-10 font-mono text-sm"
            />
            {problem && (
              <p id="cc-problem" className="font-sans text-[12px] text-destructive">
                {problem}
              </p>
            )}
          </Field>
          <Field label="Common ones">
            <div className="flex flex-wrap gap-1.5">
              {READY_MODES.map(({ mode: ready, label }) => (
                <Button
                  key={ready}
                  variant={ready === mode ? 'default' : 'outline'}
                  size="sm"
                  aria-pressed={ready === mode}
                  onClick={() => {
                    setMode(ready)
                    setTyped(undefined)
                  }}
                >
                  <span className="font-mono">{toOctal(ready)}</span> {label}
                </Button>
              ))}
            </div>
          </Field>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-2 label">Special</legend>
            {SPECIAL.map(({ bit, label }) => (
              <label
                key={bit}
                className="flex cursor-pointer items-center gap-2.5 font-sans text-[12.5px] text-soft"
              >
                <input
                  type="checkbox"
                  checked={Boolean(mode & bit)}
                  onChange={() => flip(bit)}
                  className="size-3.5 accent-primary"
                />
                {label}
              </label>
            ))}
          </fieldset>
        </>
      }
    >
      {problem ? (
        <Hint>Finish the mode, and what it allows shows here.</Hint>
      ) : (
        <>
          <ValueRows
            label="The mode"
            rows={[
              { label: 'Number', value: toOctal(mode) },
              { label: 'Letters', value: toLetters(mode), note: 'As ls -l shows it' },
              { label: 'Command', value: `chmod ${toOctal(mode)} file` },
              { label: 'In words', value: `chmod ${toSymbolic(mode)} file` },
            ]}
          />
          <Notes notes={modeNotes(mode)} />
        </>
      )}
      <p className="mt-3.5 font-sans text-[12.5px] leading-relaxed text-faint">
        For a folder, run means going into it. Without that, not even its files can be opened.
      </p>
    </LiveLayout>
  )
}
