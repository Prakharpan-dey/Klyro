import { useDeferredValue, useMemo, useState } from 'react'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { TablePreview } from '@/components/tool/TablePreview'
import { ValueRows } from '@/components/tool/ValueRows'
import { describe, findHidden, mixedWords, removeHidden, textFacts } from '@/ops/dev/encode/unicode'
import { meta } from './meta'

const SHOWN = 200
/** Hidden characters, so that the example has something to find. */
const EXAMPLE = 'pass\u200Bword caf\u00E9 \u202Etxt.exe p\u0430ypal \u{1F469}\u200D\u{1F680}'

export default function UnicodeInspectorTool() {
  const [text, setText] = useState(EXAMPLE)
  const settled = useDeferredValue(text)
  const made = useMemo(() => {
    const start = [...settled.slice(0, SHOWN * 2)].slice(0, SHOWN)
    return {
      facts: textFacts(settled),
      hidden: findHidden(settled),
      mixed: mixedWords(settled),
      rows: start.map(describe),
      clean: removeHidden(settled),
    }
  }, [settled])
  const { facts, hidden, mixed, rows, clean } = made

  return (
    <LiveLayout
      meta={meta}
      settings={
        <SourceBox label="Text" value={text} onChange={setText} rows={7} placeholder="Paste text" />
      }
      below={
        settled && (
          <TablePreview
            label="Every character"
            names={['Character', 'Code', 'Kind', 'UTF-8', 'HTML', 'JavaScript']}
            rows={rows.map((each) => [
              each.hidden ?? each.char,
              each.code,
              each.hidden ? `Hidden · ${each.kind}` : each.kind,
              each.utf8,
              each.html,
              each.js,
            ])}
            limit={SHOWN}
            total={facts.codePoints}
            caption={
              facts.codePoints > SHOWN ? (
                <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
                  The first {SHOWN} of {facts.codePoints.toLocaleString('en')} are listed; all of
                  them were checked.
                </p>
              ) : undefined
            }
          />
        )
      }
    >
      {!settled ? (
        <Hint>Paste some text, and what is in it shows here.</Hint>
      ) : (
        <>
          <p
            role="status"
            className={`mt-3.5 font-sans text-[13px] ${hidden.length || mixed.length ? 'text-egress' : 'text-local'}`}
          >
            {hidden.length
              ? `${hidden.reduce((sum, { count }) => sum + count, 0).toLocaleString('en')} hidden ${hidden.length === 1 && hidden[0].count === 1 ? 'character' : 'characters'} found.`
              : 'No hidden characters.'}
            {mixed.length > 0 &&
              ` Letters from two alphabets in one word: ${mixed.slice(0, 5).join(', ')}${mixed.length > 5 ? '…' : ''}`}
          </p>
          {hidden.length > 0 && (
            <>
              <TablePreview
                label="Hidden characters"
                names={['What it is', 'Code', 'Times', 'First at']}
                rows={hidden.map((each) => [
                  each.name,
                  each.code,
                  String(each.count),
                  `line ${each.line}, character ${each.column}`,
                ])}
                total={hidden.length}
              />
              <LiveText
                text={clean}
                label="the text without them"
                name="clean.txt"
                facts="The same text without them"
                wrap
              />
            </>
          )}
          <ValueRows
            label="Sizes"
            rows={[
              { label: 'Characters', value: facts.characters.toLocaleString('en'), plain: true },
              {
                label: 'Code points',
                value: facts.codePoints.toLocaleString('en'),
                note: 'What most programs count',
                plain: true,
              },
              { label: 'Bytes as UTF-8', value: facts.bytes.toLocaleString('en'), plain: true },
              { label: 'Words', value: facts.words.toLocaleString('en'), plain: true },
              { label: 'Lines', value: facts.lines.toLocaleString('en'), plain: true },
            ]}
          />
        </>
      )}
    </LiveLayout>
  )
}
