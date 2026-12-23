import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

const LEVELS = ['1', '2', '3', '4', '5', '6'] as const
type Level = (typeof LEVELS)[number]

export default function MarkdownTocTool() {
  const [from, setFrom] = useState<Level>('2')
  const [to, setTo] = useState<Level>('3')
  const [numbered, setNumbered] = useState(false)
  const [what, setWhat] = useState<'list' | 'file'>('list')
  const place = what === 'file'
  const options = (low: Level, high: Level) =>
    LEVELS.filter((level) => level >= low && level <= high).map((level) => ({
      value: level,
      label: `Level ${level}, ${'#'.repeat(Number(level))}`,
    }))

  return (
    <TextJobLayout
      meta={meta}
      job="toc"
      options={{ from: Number(from), to: Number(to), numbered, place }}
      prose
      pastedName="readme.md"
      pasteLabel="Or paste the Markdown"
      placeholder={'# My project\n\n## Install\n\n## Use'}
      intakeHint="One or more .md files. Or paste the Markdown instead."
      empty="Add a file or paste some Markdown, and its contents show here."
      runLabel={place ? 'SAVE THE FILE' : 'SAVE THE LIST'}
      before={
        <>
          <Field label="Make">
            <Segmented
              label="Make"
              value={what}
              onChange={setWhat}
              options={[
                { value: 'list', label: 'Only the list' },
                { value: 'file', label: 'The file with it' },
              ]}
            />
            {place && (
              <p className="font-sans text-[12px] leading-relaxed text-faint">
                It goes under the title, or where the file says {'<!-- toc -->'}. A list made here
                before is replaced.
              </p>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" htmlFor="mc-from">
              <SelectBox id="mc-from" value={from} onChange={setFrom} options={options('1', to)} />
            </Field>
            <Field label="To" htmlFor="mc-to">
              <SelectBox id="mc-to" value={to} onChange={setTo} options={options(from, '6')} />
            </Field>
          </div>
          <SwitchRow
            id="mc-numbered"
            label="Numbers in place of bullets"
            checked={numbered}
            onChange={setNumbered}
          />
        </>
      }
    />
  )
}
