import { useMemo, useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Button } from '@/components/ui/button'
import { numberIn } from '@/lib/numberIn'
import { count } from '@/ops/dev/made'
import { loremText, type LoremLanguage, type LoremOptions } from '@/ops/text/make/lorem'
import { meta } from './meta'

const newSeed = () => Math.floor(Math.random() * 2 ** 31)
const MOST = { words: 20_000, sentences: 2000, paragraphs: 500 }

export default function LoremIpsumTool() {
  const [language, setLanguage] = useState<LoremLanguage>('latin')
  const [unit, setUnit] = useState<LoremOptions['unit']>('paragraphs')
  const [amount, setAmount] = useState('3')
  const [classic, setClassic] = useState(true)
  const [html, setHtml] = useState(false)
  const [seed, setSeed] = useState(newSeed)
  const size = numberIn(amount, 1, MOST[unit])
  const text = useMemo(
    () => size && loremText({ language, unit, amount: size, classic, html, seed }),
    [language, unit, size, classic, html, seed],
  )

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Language">
            <Segmented
              label="Language"
              value={language}
              onChange={setLanguage}
              options={[
                { value: 'latin', label: 'Latin' },
                { value: 'english', label: 'English' },
                { value: 'hindi', label: 'हिंदी' },
              ]}
            />
          </Field>
          <Field label="Make">
            <Segmented
              label="Make"
              value={unit}
              onChange={setUnit}
              options={[
                { value: 'paragraphs', label: 'Paragraphs' },
                { value: 'sentences', label: 'Sentences' },
                { value: 'words', label: 'Words' },
              ]}
            />
          </Field>
          <NumberField
            id="li-amount"
            label="How many"
            value={amount}
            onChange={setAmount}
            low={1}
            high={MOST[unit]}
          />
          <div className="flex flex-col gap-2.5">
            {language === 'latin' && (
              <SwitchRow
                id="li-classic"
                label='Start with "Lorem ipsum dolor sit amet"'
                checked={classic}
                onChange={setClassic}
              />
            )}
            <SwitchRow
              id="li-html"
              label="As HTML, in <p> tags"
              checked={html}
              onChange={setHtml}
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSeed(newSeed())}
            className="self-start tracking-[0.06em] whitespace-nowrap"
          >
            <ArrowsClockwiseIcon data-icon="inline-start" />
            ANOTHER TEXT
          </Button>
        </>
      }
      footnote="Made in this tab"
    >
      {text ? (
        <LiveText
          text={text}
          label="the filler text"
          name={html ? 'filler.html' : 'filler.txt'}
          type={html ? 'text/html' : 'text/plain'}
          facts={count(
            text
              .replace(/<[^>]+>/g, ' ')
              .trim()
              .split(/\s+/).length,
            'word',
          )}
          prose
        />
      ) : (
        <Hint>Say how many, from 1 to {MOST[unit].toLocaleString('en')}.</Hint>
      )}
    </LiveLayout>
  )
}
