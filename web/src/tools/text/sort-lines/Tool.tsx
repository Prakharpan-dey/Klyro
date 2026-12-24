import { useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { Choices } from '@/components/tool/Choices'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Button } from '@/components/ui/button'
import type { SortBy } from '@/ops/text/lines/sort'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

const WAYS: Partial<Record<SortBy, [string, string]>> = {
  letters: ['A to Z', 'Z to A'],
  number: ['Small first', 'Large first'],
  length: ['Short first', 'Long first'],
  date: ['Old first', 'New first'],
}
const newSeed = () => Math.floor(Math.random() * 2 ** 31)

export default function SortLinesTool() {
  const [by, setBy] = useState<SortBy>('letters')
  const [order, setOrder] = useState<'up' | 'down'>('up')
  const [codes, setCodes] = useState(false)
  const [heading, setHeading] = useState(false)
  const [skipBlank, setSkipBlank] = useState(true)
  const [days, setDays] = useState<'day' | 'month'>('day')
  const [seed, setSeed] = useState(newSeed)
  const way = WAYS[by]

  return (
    <TextJobLayout
      meta={meta}
      job="sort"
      options={{
        by,
        backwards: order === 'down',
        codes,
        heading,
        skipBlank,
        dayFirst: days === 'day',
        seed: by === 'shuffle' ? seed : 0,
      }}
      pastedName="list.txt"
      pasteLabel="Or paste the lines"
      placeholder={'file10\nfile2\nfile1'}
      intakeHint="Any text file. Or paste the lines instead."
      empty="Add a file or paste some lines, and they show here in order."
      runLabel="SAVE THE LIST"
      before={
        <>
          <Choices
            label="Sort by"
            one
            options={[
              { value: 'letters', label: 'Alphabet' },
              { value: 'number', label: 'Number' },
              { value: 'date', label: 'Date' },
              { value: 'length', label: 'Length' },
              { value: 'flip', label: 'Last line first' },
              { value: 'shuffle', label: 'Shuffle' },
            ]}
            picked={[by]}
            onChange={([next]) => setBy(next)}
          />
          {way && (
            <Field label="Order">
              <Segmented
                label="Order"
                value={order}
                onChange={setOrder}
                options={[
                  { value: 'up', label: way[0] },
                  { value: 'down', label: way[1] },
                ]}
              />
            </Field>
          )}
          {by === 'date' && (
            <Field label="04/03/2026 is">
              <Segmented
                label="04/03/2026 is"
                value={days}
                onChange={setDays}
                options={[
                  { value: 'day', label: '4 March' },
                  { value: 'month', label: 'April 3' },
                ]}
              />
            </Field>
          )}
          {by === 'number' && (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              By the first number in each line.
            </p>
          )}
          {by === 'shuffle' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSeed(newSeed())}
              className="self-start tracking-[0.1em]"
            >
              <ArrowsClockwiseIcon data-icon="inline-start" />
              SHUFFLE AGAIN
            </Button>
          )}
          <div className="flex flex-col gap-2.5">
            {by === 'letters' && (
              <SwitchRow
                id="sl-codes"
                label="As programs sort: A to Z before a to z"
                checked={codes}
                onChange={setCodes}
              />
            )}
            <SwitchRow
              id="sl-heading"
              label="The first line is a heading and stays"
              checked={heading}
              onChange={setHeading}
            />
            <SwitchRow
              id="sl-blank"
              label="Leave out empty lines"
              checked={skipBlank}
              onChange={setSkipBlank}
            />
          </div>
        </>
      }
    />
  )
}
