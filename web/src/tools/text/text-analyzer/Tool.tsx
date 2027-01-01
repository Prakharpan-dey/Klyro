import { useDeferredValue, useMemo, useState } from 'react'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ValueRows } from '@/components/tool/ValueRows'
import { useTextWork } from '@/hooks/useTextWork'
import type { Tally } from '@/ops/text/count/analyze'
import { meta } from './meta'

const plain = (n: number) => n.toLocaleString('en')
const one = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 1 })

const tallyRows = (tally: Tally[]) =>
  tally.map(({ text, count, share }) => [text, plain(count), `${(share * 100).toFixed(1)}%`])

function Shown({ first, total }: { first: number; total: number }) {
  if (total <= first) return null
  return (
    <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
      The first {plain(first)} of {plain(total)}
    </p>
  )
}

export default function TextAnalyzerTool() {
  const [text, setText] = useState('')
  const [skipCommon, setSkipCommon] = useState(true)
  const settled = useDeferredValue(text)
  const input = useMemo(
    () => (settled.trim() ? { text: settled, options: { skipCommon } } : undefined),
    [settled, skipCommon],
  )
  const { value, error, busy } = useTextWork('analyze', input)
  const made = input && value

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <>
          <SourceBox
            label="Text"
            value={text}
            onChange={setText}
            rows={10}
            prose
            placeholder="Paste your text, or open a file"
          />
          <SwitchRow
            id="ta-common"
            label='Leave out words such as "the" and "and"'
            checked={skipCommon}
            onChange={setSkipCommon}
          />
        </>
      }
      footnote="Read in this tab"
    >
      {!input ? (
        <Hint>Paste some text, and what is in it shows here.</Hint>
      ) : error ? (
        <Problem>{error}</Problem>
      ) : (
        made && (
          <div aria-busy={busy} className="flex flex-col gap-6">
            <ValueRows
              label="In short"
              rows={[
                {
                  label: 'Words',
                  value: plain(made.words),
                  note: `${plain(made.different)} different ones`,
                  plain: true,
                },
                {
                  label: 'Sentences',
                  value: plain(made.sentences),
                  note: `${one(made.perSentence)} words in each, on average`,
                  plain: true,
                },
                {
                  label: 'Word length',
                  value: `${one(made.perWord)} letters`,
                  note: made.longest && `Longest: ${made.longest}`,
                  plain: true,
                },
                made.reading
                  ? {
                      label: 'Reading ease',
                      value: `${Math.round(made.reading.ease)} · ${made.reading.label}`,
                      note: `School year ${Math.max(1, Math.round(made.reading.grade))} in the United States. From 0, very hard, to 100, very easy`,
                      plain: true,
                    }
                  : {
                      label: 'Reading ease',
                      value: 'Not worked out',
                      note: 'It needs at least 30 words of English',
                      plain: true,
                    },
              ]}
            />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section>
                <h2 className="label">Most used words</h2>
                {made.top.length ? (
                  <TablePreview
                    label="Most used words"
                    names={['Word', 'Times', 'Share']}
                    rows={tallyRows(made.top)}
                    limit={100}
                    total={made.top.length}
                    caption={<></>}
                  />
                ) : (
                  <Hint>Only words that were left out.</Hint>
                )}
              </section>
              <section>
                <h2 className="label">Phrases that come back</h2>
                {made.phrases.length ? (
                  <TablePreview
                    label="Phrases that come back"
                    names={['Phrase', 'Times', 'Share']}
                    rows={tallyRows(made.phrases)}
                    limit={100}
                    total={made.phrases.length}
                    caption={<></>}
                  />
                ) : (
                  <Hint>No phrase of two or three words is there twice.</Hint>
                )}
              </section>
            </div>
            <section>
              <h2 className="label">Words written twice in a row</h2>
              {made.doubled.length ? (
                <>
                  <TablePreview
                    label="Words written twice in a row"
                    names={['Line', 'Word', 'Where']}
                    rows={made.doubled.map((each) => [plain(each.line), each.word, each.around])}
                    limit={100}
                    total={made.doubled.length}
                    caption={<></>}
                  />
                  <Shown first={made.doubled.length} total={made.doubledTotal} />
                </>
              ) : (
                <Hint>None.</Hint>
              )}
            </section>
            <section>
              <h2 className="label">Sentences of more than 30 words</h2>
              {made.long.length ? (
                <>
                  <TablePreview
                    label="Sentences of more than 30 words"
                    names={['Line', 'Words', 'Sentence']}
                    rows={made.long.map((each) => [plain(each.line), plain(each.words), each.text])}
                    limit={100}
                    total={made.long.length}
                    wrap
                    caption={<></>}
                  />
                  <Shown first={made.long.length} total={made.longTotal} />
                </>
              ) : (
                <Hint>None.</Hint>
              )}
            </section>
          </div>
        )
      )}
    </LiveLayout>
  )
}
