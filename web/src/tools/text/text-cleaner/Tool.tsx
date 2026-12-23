import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import type { CleanTextOptions } from '@/ops/text/change/clean'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

const SWITCHES: { key: Exclude<keyof CleanTextOptions, 'blank'>; label: string }[] = [
  { key: 'inner', label: 'Several spaces into one' },
  { key: 'ends', label: 'No spaces at the end of lines' },
  { key: 'starts', label: 'No spaces at the start of lines' },
  { key: 'hidden', label: 'No hidden characters' },
  { key: 'unwrap', label: 'Join lines a PDF or email has broken' },
  { key: 'quoted', label: 'No > in front of quoted emails' },
  { key: 'plain', label: 'Plain quotes and dashes: “” – … into "" - ...' },
  { key: 'accents', label: 'No accents: é into e' },
]

export default function TextCleanerTool() {
  const [options, setOptions] = useState<CleanTextOptions>({
    inner: true,
    ends: true,
    starts: false,
    hidden: true,
    unwrap: false,
    quoted: false,
    plain: false,
    accents: false,
    blank: 'one',
  })

  return (
    <TextJobLayout
      meta={meta}
      job="clean"
      options={options}
      prose
      pastedName="text.txt"
      pasteLabel="Or paste the text"
      placeholder="Text copied from a PDF, an email or a web page"
      intakeHint="Any text file. Or paste the text instead."
      empty="Add a file or paste some text, and the clean text shows here."
      runLabel="SAVE CLEAN TEXT"
      after={
        <>
          <Field label="Clean up">
            <div className="flex flex-col gap-2.5">
              {SWITCHES.map(({ key, label }) => (
                <SwitchRow
                  key={key}
                  id={`tc-${key}`}
                  label={label}
                  checked={options[key]}
                  onChange={(on) => setOptions({ ...options, [key]: on })}
                />
              ))}
            </div>
          </Field>
          <Field label="Empty lines">
            <Segmented
              label="Empty lines"
              value={options.blank}
              onChange={(blank) => setOptions({ ...options, blank })}
              options={[
                { value: 'keep', label: 'Keep' },
                { value: 'one', label: 'One at a time' },
                { value: 'none', label: 'None' },
              ]}
            />
          </Field>
        </>
      }
    />
  )
}
