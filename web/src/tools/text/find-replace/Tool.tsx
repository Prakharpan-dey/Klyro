import { useState } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pairProblem } from '@/ops/text/change/replace'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

const MOST = 50
let made = 0
const newPair = () => ({ id: ++made, find: '', replace: '' })

export default function FindReplaceTool() {
  const [pairs, setPairs] = useState(() => [newPair()])
  const [kind, setKind] = useState<'plain' | 'patterns'>('plain')
  const [matchCase, setMatchCase] = useState(false)
  const [wholeWords, setWholeWords] = useState(false)
  const patterns = kind === 'patterns'
  const options = {
    pairs: pairs.map(({ find, replace }) => ({ find, replace })),
    patterns,
    matchCase,
    wholeWords,
  }
  const problem = pairProblem(options)
  const ready = pairs.some(({ find }) => find)
  const change = (id: number, part: { find?: string; replace?: string }) =>
    setPairs(pairs.map((pair) => (pair.id === id ? { ...pair, ...part } : pair)))

  return (
    <TextJobLayout
      meta={meta}
      job="replace"
      options={ready && !problem ? options : undefined}
      problem={problem ?? (ready ? undefined : 'Type what to look for')}
      prose
      pastedName="text.txt"
      pasteLabel="Or paste the text"
      placeholder="The text to change"
      intakeHint="One or more text files. Or paste the text instead."
      empty="Add a file or paste some text, and every change shows here."
      runLabel="SAVE RESULT"
      before={
        <>
          <Field label="Find and replace">
            <div className="flex flex-col gap-2.5">
              {pairs.map(({ id, find, replace }, i) => (
                <div key={id} className="flex items-center gap-1.5">
                  <div className="grid min-w-0 flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <Input
                      value={find}
                      onChange={(e) => change(id, { find: e.target.value })}
                      aria-label={`Find ${i + 1}`}
                      placeholder="Find"
                      spellCheck={false}
                      autoCapitalize="off"
                      autoComplete="off"
                      className="h-9 font-mono text-sm"
                    />
                    <Input
                      value={replace}
                      onChange={(e) => change(id, { replace: e.target.value })}
                      aria-label={`Replace ${i + 1} with`}
                      placeholder="Replace with"
                      spellCheck={false}
                      autoCapitalize="off"
                      autoComplete="off"
                      className="h-9 font-mono text-sm"
                    />
                  </div>
                  {pairs.length > 1 && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setPairs(pairs.filter((pair) => pair.id !== id))}
                      aria-label={`Remove pair ${i + 1}`}
                    >
                      <XIcon />
                    </Button>
                  )}
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPairs([...pairs, newPair()])}
                disabled={pairs.length >= MOST}
                className="self-start tracking-[0.1em]"
              >
                <PlusIcon data-icon="inline-start" />
                ANOTHER PAIR
              </Button>
            </div>
          </Field>
          <Field label="Read it as">
            <Segmented
              label="Read it as"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'plain', label: 'Plain text' },
                { value: 'patterns', label: 'Patterns' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              {patterns
                ? 'JavaScript patterns, used one after another. $1 is the first group, \\n a new line.'
                : 'All pairs are done at once, so two words can be swapped.'}
            </p>
          </Field>
          <div className="flex flex-col gap-2.5">
            <SwitchRow
              id="fr-case"
              label="Capitals must match"
              checked={matchCase}
              onChange={setMatchCase}
            />
            <SwitchRow
              id="fr-words"
              label="Whole words only"
              checked={wholeWords}
              onChange={setWholeWords}
            />
          </div>
        </>
      }
    />
  )
}
