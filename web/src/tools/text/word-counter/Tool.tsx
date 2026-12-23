import { useDeferredValue, useMemo, useState } from 'react'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { ValueRows } from '@/components/tool/ValueRows'
import { useTextWork } from '@/hooks/useTextWork'
import { cn } from '@/lib/utils'
import type { Limit } from '@/ops/text/count/count'
import { meta } from './meta'

const plain = (n: number) => n.toLocaleString('en')

function spoken(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const rest = seconds % 60
  if (hours) return `${hours} h ${minutes % 60} min`
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`
}

function LimitRow({ name, used, most, note }: Limit) {
  const over = used > most
  return (
    <li className="border-b border-line-soft px-3 py-2 last:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-sans text-[12px] text-dim">{name}</span>
        <span className={cn('font-mono text-[12px]', over ? 'text-destructive' : 'text-soft')}>
          {plain(used)} of {plain(most)}
          <span className={over ? 'text-destructive' : 'text-faint'}>
            {' · '}
            {over ? `${plain(used - most)} too many` : `${plain(most - used)} left`}
          </span>
        </span>
      </div>
      <div aria-hidden className="mt-1.5 h-0.5 bg-line-soft">
        <div
          className={cn('h-full', over ? 'bg-destructive' : 'bg-local')}
          style={{ width: `${Math.min(100, (used / most) * 100)}%` }}
        />
      </div>
      {note && <p className="mt-1 font-sans text-[11.5px] text-faint">{note}</p>}
    </li>
  )
}

export default function WordCounterTool() {
  const [text, setText] = useState('')
  const settled = useDeferredValue(text)
  const input = useMemo(() => ({ text: settled }), [settled])
  const { value: made, error, busy } = useTextWork('count', settled ? input : undefined)

  return (
    <LiveLayout
      meta={meta}
      settings={
        <SourceBox
          label="Text"
          value={text}
          onChange={setText}
          rows={18}
          prose
          placeholder="Type or paste your text, or open a file"
        />
      }
      footnote="Counted in this tab"
    >
      {!settled ? (
        <Hint>Start typing, and the count follows.</Hint>
      ) : error ? (
        <Problem>{error}</Problem>
      ) : (
        made && (
          <div aria-busy={busy} className={cn(busy && 'opacity-60')}>
            <p role="status" className="mt-3.5 font-display text-3xl text-foreground">
              {plain(made.words)}{' '}
              <span className="font-sans text-[13px] text-dim">
                {made.words === 1 ? 'word' : 'words'}
              </span>
            </p>
            <ValueRows
              label="Counts"
              rows={[
                { label: 'Characters', value: plain(made.characters), plain: true },
                { label: 'Without spaces', value: plain(made.solid), plain: true },
                { label: 'Sentences', value: plain(made.sentences), plain: true },
                { label: 'Paragraphs', value: plain(made.paragraphs), plain: true },
                { label: 'Lines', value: plain(made.lines), plain: true },
                {
                  label: 'To read',
                  value: spoken(made.readSeconds),
                  note: 'At 238 words a minute, or 500 Chinese or Japanese signs',
                  plain: true,
                },
                {
                  label: 'To say aloud',
                  value: spoken(made.speakSeconds),
                  note: 'At 150 words a minute, or 260 signs',
                  plain: true,
                },
                { label: 'Bytes', value: plain(made.bytes), note: 'Saved as UTF-8', plain: true },
              ]}
            />
            <h2 className="label mt-5">Room left</h2>
            <ul className="mt-2 border border-line-soft">
              {made.limits.map((limit) => (
                <LimitRow key={limit.name} {...limit} />
              ))}
            </ul>
          </div>
        )
      )}
    </LiveLayout>
  )
}
