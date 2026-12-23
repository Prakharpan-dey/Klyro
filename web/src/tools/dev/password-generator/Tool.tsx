import { useEffect, useMemo, useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Problem } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Button } from '@/components/ui/button'
import { attempt } from '@/lib/attempt'
import { numberIn } from '@/lib/numberIn'
import {
  makePassword,
  makePhrase,
  makePin,
  passwordBits,
  phraseBits,
  type PasswordOptions,
  type PhraseOptions,
} from '@/ops/dev/make/password'
import { StrengthLine } from '../_shared/StrengthLine'
import { meta } from './meta'

const BETWEEN = { dash: '-', space: ' ', dot: '.', none: '' }

export default function PasswordGeneratorTool() {
  const [kind, setKind] = useState<'password' | 'phrase' | 'pin'>('password')
  const [length, setLength] = useState('20')
  const [kinds, setKinds] = useState({ capitals: true, small: true, digits: true, signs: true })
  const [clear, setClear] = useState(false)
  const [wordCount, setWordCount] = useState('6')
  const [between, setBetween] = useState<keyof typeof BETWEEN>('dash')
  const [capitals, setCapitals] = useState(false)
  const [digit, setDigit] = useState(false)
  const [pinLength, setPinLength] = useState('6')
  const [count, setCount] = useState('1')
  const [round, setRound] = useState(0)
  const [words, setWords] = useState<string[]>()

  // the list of words is large, and only a passphrase needs it
  useEffect(() => {
    if (kind === 'phrase' && !words) {
      void import('@/ops/dev/make/wordList').then(({ WORDS }) => setWords(WORDS))
    }
  }, [kind, words])

  const many = numberIn(count, 1, 100)
  const made = useMemo(
    () => {
      if (!many) return undefined
      return attempt(() => {
        const each = (one: () => string) => Array.from({ length: many }, one)
        if (kind === 'password') {
          const size = numberIn(length, 4, 128)
          if (!size) return undefined
          const options: PasswordOptions = { length: size, ...kinds, clear }
          return { items: each(() => makePassword(options)), bits: passwordBits(options) }
        }
        if (kind === 'phrase') {
          const size = numberIn(wordCount, 3, 12)
          if (!size || !words) return undefined
          const options: PhraseOptions = {
            words: size,
            between: BETWEEN[between],
            capitals,
            digit,
          }
          return {
            items: each(() => makePhrase(words, options)),
            bits: phraseBits(options, words.length),
          }
        }
        const size = numberIn(pinLength, 4, 12)
        if (!size) return undefined
        return { items: each(() => makePin(size)), bits: size * Math.log2(10) }
      })
    },
    // `round` is the button being pressed: the same settings, but new ones
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      kind,
      length,
      kinds,
      clear,
      wordCount,
      between,
      capitals,
      digit,
      pinLength,
      many,
      words,
      round,
    ],
  )
  const value = made?.value

  return (
    <LiveLayout
      meta={meta}
      footnote="Made in this tab and kept nowhere"
      settings={
        <>
          <Field label="Kind">
            <Segmented
              label="Kind"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'password', label: 'Password' },
                { value: 'phrase', label: 'Passphrase' },
                { value: 'pin', label: 'PIN' },
              ]}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {kind === 'password' && (
              <NumberField
                id="pg-length"
                label="Characters"
                value={length}
                onChange={setLength}
                low={4}
                high={128}
              />
            )}
            {kind === 'phrase' && (
              <NumberField
                id="pg-words"
                label="Words"
                value={wordCount}
                onChange={setWordCount}
                low={3}
                high={12}
              />
            )}
            {kind === 'pin' && (
              <NumberField
                id="pg-pin"
                label="Digits"
                value={pinLength}
                onChange={setPinLength}
                low={4}
                high={12}
              />
            )}
            <NumberField
              id="pg-count"
              label="How many"
              value={count}
              onChange={setCount}
              low={1}
              high={100}
            />
          </div>
          {kind === 'password' && (
            <>
              {(
                [
                  ['capitals', 'Capital letters, A to Z'],
                  ['small', 'Small letters, a to z'],
                  ['digits', 'Digits, 0 to 9'],
                  ['signs', 'Signs, such as ! % and ?'],
                ] as const
              ).map(([name, label]) => (
                <SwitchRow
                  key={name}
                  id={`pg-${name}`}
                  label={label}
                  checked={kinds[name]}
                  onChange={(on) => setKinds({ ...kinds, [name]: on })}
                />
              ))}
              <SwitchRow
                id="pg-clear"
                label="Without I, l, 1, O and 0, which look alike"
                checked={clear}
                onChange={setClear}
              />
            </>
          )}
          {kind === 'phrase' && (
            <>
              <Field label="Between the words">
                <Segmented
                  label="Between the words"
                  value={between}
                  onChange={setBetween}
                  options={[
                    { value: 'dash', label: 'Dash' },
                    { value: 'space', label: 'Space' },
                    { value: 'dot', label: 'Dot' },
                    { value: 'none', label: 'Nothing' },
                  ]}
                />
              </Field>
              <SwitchRow
                id="pg-caps"
                label="Start words with a capital"
                checked={capitals}
                onChange={setCapitals}
              />
              <SwitchRow
                id="pg-digit"
                label="Put a digit after one of them"
                checked={digit}
                onChange={setDigit}
              />
            </>
          )}
          <Button variant="outline" onClick={() => setRound(round + 1)} className="self-start">
            <ArrowsClockwiseIcon data-icon="inline-start" />
            {many === 1 ? 'MAKE ANOTHER' : 'MAKE NEW ONES'}
          </Button>
        </>
      }
    >
      {made?.problem ? (
        <Problem>{made.problem}</Problem>
      ) : value ? (
        <>
          <LiveText
            text={value.items.join('\n')}
            label={value.items.length === 1 ? 'it' : 'them all'}
            facts={value.items.length > 1 ? `${value.items.length} made` : undefined}
            wrap
          />
          <StrengthLine bits={value.bits} />
          <p className="mt-1.5 font-sans text-[12px] leading-relaxed text-faint">
            {kind === 'pin'
              ? 'A PIN is only safe where a few wrong tries lock it, as on a phone or a bank card.'
              : 'Worked out for someone who has stolen the scrambled passwords of a site and tries 100 billion guesses a second.'}
          </p>
        </>
      ) : (
        <Hint>{kind === 'phrase' && !words ? 'Fetching the words…' : 'It shows here.'}</Hint>
      )}
    </LiveLayout>
  )
}
