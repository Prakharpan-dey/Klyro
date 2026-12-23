import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import type { DedupeLinesOptions } from '@/ops/text/lines/dedupe'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

export default function RemoveDuplicateLinesTool() {
  const [options, setOptions] = useState<DedupeLinesOptions>({
    show: 'once',
    keep: 'first',
    ignoreCase: false,
    ignoreSpaces: true,
    counts: false,
    blanks: false,
  })
  const set = (part: Partial<DedupeLinesOptions>) => setOptions({ ...options, ...part })

  return (
    <TextJobLayout
      meta={meta}
      job="dedupe"
      options={options}
      pastedName="list.txt"
      pasteLabel="Or paste the lines"
      placeholder={'apple\nbanana\napple'}
      intakeHint="Any text file. Or paste the lines instead."
      empty="Add a file or paste some lines, and what is left shows here."
      runLabel="SAVE THE LIST"
      before={
        <>
          <Field label="Show">
            <Segmented
              label="Show"
              value={options.show}
              onChange={(show) => set({ show })}
              options={[
                { value: 'once', label: 'Each once' },
                { value: 'repeated', label: 'Repeated' },
                { value: 'single', label: 'Single' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              {
                {
                  once: 'Every line once, the repeats taken out.',
                  repeated: 'Only lines that are there more than once.',
                  single: 'Only lines that are there a single time.',
                }[options.show]
              }
            </p>
          </Field>
          {options.show !== 'single' && (
            <Field label="Keep">
              <Segmented
                label="Keep"
                value={options.keep}
                onChange={(keep) => set({ keep })}
                options={[
                  { value: 'first', label: 'The first' },
                  { value: 'last', label: 'The last' },
                ]}
              />
            </Field>
          )}
          <div className="flex flex-col gap-2.5">
            <SwitchRow
              id="rd-case"
              label="Capitals do not matter"
              checked={options.ignoreCase}
              onChange={(ignoreCase) => set({ ignoreCase })}
            />
            <SwitchRow
              id="rd-spaces"
              label="Extra spaces do not matter"
              checked={options.ignoreSpaces}
              onChange={(ignoreSpaces) => set({ ignoreSpaces })}
            />
            <SwitchRow
              id="rd-counts"
              label="Put how often in front"
              checked={options.counts}
              onChange={(counts) => set({ counts })}
            />
            <SwitchRow
              id="rd-blanks"
              label="Take out repeated empty lines too"
              checked={options.blanks}
              onChange={(blanks) => set({ blanks })}
            />
          </div>
        </>
      }
    />
  )
}
