import { useMemo, useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, Problem } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SelectBox } from '@/components/tool/SelectBox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { attempt } from '@/lib/attempt'
import { numberIn } from '@/lib/numberIn'
import { countsBytes, makeSecrets, secretBits, type SecretKind } from '@/ops/dev/make/secret'
import { StrengthLine } from '../_shared/StrengthLine'
import { meta } from './meta'

const KINDS: { value: SecretKind; label: string }[] = [
  { value: 'hex', label: 'Hex' },
  { value: 'base64', label: 'Base64' },
  { value: 'base64url', label: 'Base64, safe in links' },
  { value: 'letters', label: 'Letters and digits' },
  { value: 'small', label: 'Small letters and digits' },
  { value: 'clear', label: 'Letters and digits that are not mixed up' },
  { value: 'own', label: 'My own alphabet' },
]

export default function RandomStringTool() {
  const [kind, setKind] = useState<SecretKind>('hex')
  const [size, setSize] = useState('32')
  const [own, setOwn] = useState('ACDEFGHJKMNPQRTUVWXY34679')
  const [prefix, setPrefix] = useState('')
  const [count, setCount] = useState('1')
  const [round, setRound] = useState(0)

  const long = numberIn(size, 1, 1024)
  const many = numberIn(count, 1, 1000)
  const made = useMemo(
    () => {
      if (!long || !many) return undefined
      const options = { kind, size: long, own, prefix, count: many }
      return attempt(() => ({ items: makeSecrets(options), bits: secretBits(options) }))
    },
    // `round` is the button being pressed: the same settings, but new ones
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, long, own, prefix, many, round],
  )

  const value = made?.value
  // the birthday problem: a batch repeats long before every one there is has been used
  const clash =
    value && value.items.length > 1 && value.items.length ** 2 / 2 ** (value.bits + 1) > 0.001

  return (
    <LiveLayout
      meta={meta}
      footnote="Made in this tab and kept nowhere"
      settings={
        <>
          <Field label="Written as" htmlFor="rs-kind">
            <SelectBox id="rs-kind" value={kind} onChange={setKind} options={KINDS} />
          </Field>
          {kind === 'own' && (
            <Field label="Alphabet" htmlFor="rs-own">
              <Input
                id="rs-own"
                value={own}
                onChange={(e) => setOwn(e.target.value)}
                spellCheck={false}
                className="h-10 font-mono text-sm"
              />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="rs-size"
              label={countsBytes(kind) ? 'Bytes' : 'Characters'}
              value={size}
              onChange={setSize}
              low={1}
              high={1024}
            />
            <NumberField
              id="rs-count"
              label="How many"
              value={count}
              onChange={setCount}
              low={1}
              high={1000}
            />
          </div>
          <Field label="In front of each, if anything" htmlFor="rs-prefix">
            <Input
              id="rs-prefix"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="sk_test_"
              spellCheck={false}
              className="h-10 font-mono text-sm"
            />
          </Field>
          <Button variant="outline" onClick={() => setRound(round + 1)} className="self-start">
            <ArrowsClockwiseIcon data-icon="inline-start" />
            {many === 1 ? 'MAKE ANOTHER' : 'MAKE NEW ONES'}
          </Button>
        </>
      }
    >
      {made?.problem ? (
        <Problem>{made.problem}</Problem>
      ) : made?.value ? (
        <>
          <LiveText
            text={made.value.items.join('\n')}
            label={made.value.items.length === 1 ? 'it' : 'them all'}
            name={made.value.items.length > 1 ? 'strings.txt' : undefined}
            facts={`${[...made.value.items[0]].length.toLocaleString('en')} characters${made.value.items.length > 1 ? ' each' : ''}`}
            wrap
          />
          <StrengthLine bits={made.value.bits} />
          <Notes
            notes={
              clash
                ? [
                    'So short, two in one batch can turn out the same. Make them longer if each has to be its own.',
                  ]
                : []
            }
          />
        </>
      ) : (
        <Hint>Choose how long, and it shows here.</Hint>
      )}
    </LiveLayout>
  )
}
