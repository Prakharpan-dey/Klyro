import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { NumberField } from '@/components/tool/NumberField'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { numberIn } from '@/lib/numberIn'
import { unescapeBreaks } from '@/ops/text/change/replace'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

const SIGNS = {
  comma: ', ',
  tight: ',',
  semicolon: '; ',
  bar: ' | ',
  space: ' ',
  tab: '\t',
  own: '',
}

export default function JoinLinesTool() {
  const [way, setWay] = useState<'join' | 'split'>('join')
  const [sign, setSign] = useState<keyof typeof SIGNS>('comma')
  const [own, setOwn] = useState(' and ')
  const [quote, setQuote] = useState<'none' | 'single' | 'double'>('none')
  const [open, setOpen] = useState('')
  const [close, setClose] = useState('')
  const [each, setEach] = useState('')
  const [tidy, setTidy] = useState(true)
  const back = way === 'split'
  const separator =
    sign === 'own' ? unescapeBreaks(own) : back && sign === 'bar' ? '|' : SIGNS[sign]
  const perLine = each.trim() ? numberIn(each, 1, 1000) : undefined
  const wrongEach = !back && Boolean(each.trim()) && !perLine
  const problem = wrongEach
    ? 'Items on a line have to be from 1 to 1,000'
    : back && !separator
      ? 'Type what stands between the items'
      : undefined

  return (
    <TextJobLayout
      meta={meta}
      job="join"
      options={
        problem
          ? undefined
          : {
              back,
              separator,
              quote: ({ none: '', single: "'", double: '"' } as const)[quote],
              open,
              close,
              each: perLine,
              tidy,
            }
      }
      problem={problem}
      prose
      pastedName="list.txt"
      pasteLabel={back ? 'Or paste the list' : 'Or paste the lines'}
      placeholder={back ? 'Asha, Ben, Chen' : 'Asha\nBen\nChen'}
      intakeHint={back ? 'A text file with the list.' : 'A text file with one item to a line.'}
      empty="Add a file or paste a list, and the result shows here."
      runLabel="SAVE RESULT"
      before={
        <>
          <Field label="What to do">
            <Segmented
              label="What to do"
              value={way}
              onChange={setWay}
              options={[
                { value: 'join', label: 'Lines → list' },
                { value: 'split', label: 'List → lines' },
              ]}
            />
          </Field>
          <Field label="Between items" htmlFor="jl-sign">
            <SelectBox
              id="jl-sign"
              value={sign}
              onChange={setSign}
              options={[
                { value: 'comma', label: back ? 'Comma' : 'Comma and space' },
                ...(back ? [] : [{ value: 'tight' as const, label: 'Comma' }]),
                { value: 'semicolon', label: back ? 'Semicolon' : 'Semicolon and space' },
                { value: 'bar', label: 'Bar |' },
                { value: 'space', label: 'Space' },
                { value: 'tab', label: 'Tab' },
                { value: 'own', label: 'Something else' },
              ]}
            />
          </Field>
          {sign === 'own' && (
            <TextField
              id="jl-own"
              label="Something else"
              value={own}
              onChange={setOwn}
              aside="\n is a new line, \t a tab"
            />
          )}
          <Field label={back ? 'Items are in' : 'Put items in'}>
            <Segmented
              label={back ? 'Items are in' : 'Put items in'}
              value={quote}
              onChange={setQuote}
              options={[
                { value: 'none', label: 'Nothing' },
                { value: 'single', label: "'Single'" },
                { value: 'double', label: '"Double"' },
              ]}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="jl-open"
              label="In front of all"
              value={open}
              onChange={setOpen}
              placeholder="("
            />
            <TextField
              id="jl-close"
              label="After all"
              value={close}
              onChange={setClose}
              placeholder=")"
            />
          </div>
          {!back && (
            <NumberField
              id="jl-each"
              label="Items on a line"
              value={each}
              onChange={setEach}
              low={1}
              high={1000}
              placeholder="All on one"
            />
          )}
          <SwitchRow
            id="jl-tidy"
            label="Leave out extra spaces and empty items"
            checked={tidy}
            onChange={setTidy}
          />
        </>
      }
    />
  )
}
