import { useDeferredValue, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { Panel } from '@/components/console/Panel'
import { Choices } from '@/components/tool/Choices'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, Problem } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SourceBox } from '@/components/tool/SourceBox'
import { TextField } from '@/components/tool/TextField'
import { attempt } from '@/lib/attempt'
import { numberIn } from '@/lib/numberIn'
import { cn } from '@/lib/utils'
import { allShifts, cipherText, type CipherKind } from '@/ops/text/make/cipher'
import { meta } from './meta'

const KINDS: { value: CipherKind; label: string }[] = [
  { value: 'caesar', label: 'Caesar' },
  { value: 'rot13', label: 'ROT13' },
  { value: 'atbash', label: 'Atbash' },
  { value: 'vigenere', label: 'Vigenère' },
]
const ABOUT: Record<CipherKind, string> = {
  caesar: 'Every letter moves on by the same number of places.',
  rot13: 'Caesar with 13 places. Doing it twice gives the text back.',
  atbash: 'A becomes Z, B becomes Y. Doing it twice gives the text back.',
  vigenere: 'A word says how far each letter moves, over and over.',
}

export default function CipherTool() {
  const [text, setText] = useState('Meet me at the station at noon')
  const [kind, setKind] = useState<CipherKind>('caesar')
  const [way, setWay] = useState<'write' | 'solve'>('write')
  const [shift, setShift] = useState('3')
  const [key, setKey] = useState('LEMON')
  const settled = useDeferredValue(text)
  const same = kind === 'rot13' || kind === 'atbash'
  const back = way === 'solve' && !same
  const places = numberIn(shift, 1, 25)
  const made = useMemo(() => {
    if (!settled || (kind === 'caesar' && !places)) return undefined
    return attempt(() => cipherText(settled, { kind, back, shift: places ?? 0, key }))
  }, [settled, kind, back, places, key])
  const all = useMemo(
    () => (kind === 'caesar' && back && settled.trim() ? allShifts(settled) : undefined),
    [kind, back, settled],
  )
  // a guess from fewer letters is as often wrong as right
  const enough = (settled.match(/[a-z]/gi)?.length ?? 0) >= 12
  const likely =
    all && enough ? all.reduce((a, b) => (b.distance < a.distance ? b : a)).shift : undefined

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Choices
            label="Cipher"
            one
            options={KINDS}
            picked={[kind]}
            onChange={([next]) => setKind(next)}
          />
          <p className="-mt-3 font-sans text-[12px] leading-relaxed text-faint">{ABOUT[kind]}</p>
          {!same && (
            <Field label="What to do">
              <Segmented
                label="What to do"
                value={way}
                onChange={setWay}
                options={[
                  { value: 'write', label: 'Write' },
                  { value: 'solve', label: 'Solve' },
                ]}
              />
            </Field>
          )}
          {kind === 'caesar' && (
            <NumberField
              id="ci-shift"
              label="Places"
              value={shift}
              onChange={setShift}
              low={1}
              high={25}
            />
          )}
          {kind === 'vigenere' && (
            <TextField id="ci-key" label="Key word" value={key} onChange={setKey} />
          )}
          <SourceBox
            label="Text"
            value={text}
            onChange={setText}
            rows={6}
            most={1}
            prose
            placeholder={back ? 'The secret text' : 'The text to write in cipher'}
          />
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            For puzzles only: these are solved in seconds. To keep a text secret, use{' '}
            <Link to="/tools/text-encrypt" className="text-foreground underline">
              Encrypt Text
            </Link>
            .
          </p>
        </>
      }
      footnote="Worked out in this tab"
      below={
        all && (
          <Panel label="C · All 25 shifts" tone="deep">
            <ul aria-label="All 25 shifts" className="mt-3.5 border border-line-soft">
              {all.map((each) => (
                <li key={each.shift} className="border-b border-line-soft last:border-0">
                  <button
                    type="button"
                    onClick={() => setShift(String(each.shift))}
                    aria-pressed={each.shift === places}
                    className={cn(
                      'flex w-full items-baseline gap-3 px-3 py-1.5 text-left font-mono text-[12px] outline-none hover:bg-line-soft/40 focus-visible:ring-1 focus-visible:ring-ring',
                      each.shift === likely ? 'text-local' : 'text-soft',
                    )}
                  >
                    <span className="w-6 shrink-0 text-right text-faint">{each.shift}</span>
                    <span className="min-w-0 flex-1 truncate">{each.text}</span>
                    {each.shift === likely && (
                      <span className="shrink-0 font-sans text-[11.5px]">most like English</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        )
      }
    >
      {!settled ? (
        <Hint>Type some text, and the result shows here.</Hint>
      ) : !made ? (
        <Hint>Say how many places, from 1 to 25.</Hint>
      ) : made.problem !== undefined ? (
        <Problem>{made.problem}</Problem>
      ) : (
        <>
          <LiveText
            text={made.value}
            label="the result"
            name={back ? 'solved.txt' : 'cipher.txt'}
            prose
          />
          {/[^\P{L}a-z]/iu.test(settled) && (
            <Notes notes={['Only the letters A to Z change; all others stay as they are.']} />
          )}
        </>
      )}
    </LiveLayout>
  )
}
