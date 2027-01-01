import { useMemo, useState, type ReactNode } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, Problem } from '@/components/tool/LiveText'
import { SelectBox } from '@/components/tool/SelectBox'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { Input } from '@/components/ui/input'
import { useDevPreview } from '@/hooks/useDevPreview'
import { cn } from '@/lib/utils'
import { READY_PATTERNS, REGEX_FLAGS, type RegexMatch } from '@/ops/dev/test/regex'
import { meta } from './meta'

const [FIRST] = READY_PATTERNS
/** Enough to look at; every match is still counted. */
const SHOWN_CHARS = 20_000

/** The text with its matches lit up, in two tones so that neighbours stay apart. */
function Marked({ text, matches }: { text: string; matches: RegexMatch[] }) {
  const parts: ReactNode[] = []
  let at = 0
  matches.forEach(({ start, end }, i) => {
    if (start >= SHOWN_CHARS) return
    parts.push(text.slice(at, start))
    parts.push(
      <mark
        key={i}
        className={cn(
          'text-foreground',
          i % 2 ? 'bg-local/35' : 'bg-primary/35',
          // an empty match has no letters to light up
          start === end && 'border-l-2 border-primary',
        )}
      >
        {text.slice(start, end)}
      </mark>,
    )
    at = end
  })
  parts.push(text.slice(at, Math.max(at, SHOWN_CHARS)))
  return (
    <pre
      role="region"
      aria-label="The text with its matches marked"
      tabIndex={0}
      className="mt-3.5 max-h-72 overflow-auto border border-line-soft p-3 font-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap text-soft outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      {parts}
      {text.length > Math.max(at, SHOWN_CHARS) && '…'}
    </pre>
  )
}

export default function RegexTesterTool() {
  const [pattern, setPattern] = useState(FIRST.pattern)
  const [flags, setFlags] = useState(FIRST.flags)
  const [text, setText] = useState(FIRST.sample)
  const [replacing, setReplacing] = useState(false)
  const [replace, setReplace] = useState('')

  const input = useMemo(
    () =>
      pattern ? { pattern, flags, text, replace: replacing ? replace : undefined } : undefined,
    [pattern, flags, text, replacing, replace],
  )
  const { value, error, busy } = useDevPreview('regex', input, 120)
  const made = input && !error ? value : undefined
  const groups = made?.matches[0]?.groups.map(({ name }) => name) ?? []

  const startFrom = (name: string) => {
    const ready = READY_PATTERNS.find((each) => each.name === name)
    if (!ready) return
    setPattern(ready.pattern)
    setFlags(ready.flags)
    setText(ready.sample)
  }
  const toggle = (flag: string) =>
    setFlags(flags.includes(flag) ? flags.replace(flag, '') : flags + flag)
  const chosen = READY_PATTERNS.find((each) => each.pattern === pattern)?.name ?? ''

  return (
    <LiveLayout
      meta={meta}
      resultMeta={
        made && !busy ? (
          <span role="status" className={made.total ? 'text-local' : 'text-dim'}>
            {made.capped ? 'Over ' : ''}
            {made.total.toLocaleString('en')} {made.total === 1 ? 'match' : 'matches'}
          </span>
        ) : undefined
      }
      footnote="Runs in this tab, for four seconds at most"
      settings={
        <>
          <Field label="Start from" htmlFor="rt-ready">
            <SelectBox
              id="rt-ready"
              value={chosen}
              onChange={startFrom}
              options={[
                { value: '', label: 'Your own pattern' },
                ...READY_PATTERNS.map(({ name }) => ({ value: name, label: name })),
              ]}
            />
          </Field>
          <Field label="Pattern" htmlFor="rt-pattern">
            <div className="flex items-center gap-1.5 font-mono text-sm text-dim">
              /
              <Input
                id="rt-pattern"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                aria-invalid={Boolean(error)}
                className="h-10 font-mono text-sm"
              />
              /{flags}
            </div>
          </Field>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-2 label">Flags</legend>
            {REGEX_FLAGS.map(({ flag, label }) => (
              <label
                key={flag}
                className="flex cursor-pointer items-center gap-2.5 font-sans text-[12.5px] text-soft"
              >
                <input
                  type="checkbox"
                  checked={flags.includes(flag)}
                  onChange={() => toggle(flag)}
                  className="size-3.5 accent-primary"
                />
                <span className="w-3 font-mono text-foreground">{flag}</span>
                {label}
              </label>
            ))}
          </fieldset>
          <SourceBox label="Text to try it on" value={text} onChange={setText} rows={6} />
          <SwitchRow
            id="rt-replacing"
            label="Replace the matches"
            checked={replacing}
            onChange={setReplacing}
          />
          {replacing && (
            <Field label="With" htmlFor="rt-replace">
              <Input
                id="rt-replace"
                value={replace}
                onChange={(e) => setReplace(e.target.value)}
                placeholder="$1 for the first group, $<name>, $& for the whole match"
                spellCheck={false}
                className="h-10 font-mono text-sm"
              />
            </Field>
          )}
        </>
      }
    >
      {!input ? (
        <Hint>Type a pattern, and what it matches lights up here.</Hint>
      ) : error ? (
        <Problem>{error}</Problem>
      ) : (
        made && (
          <div className={cn(busy && 'opacity-60')} aria-busy={busy} inert={busy}>
            <Marked text={text} matches={busy ? [] : made.matches} />
            {made.total > made.matches.length && (
              <Notes
                notes={[`Only the first ${made.matches.length} matches are lit up and listed.`]}
              />
            )}
            {made.replaced !== undefined && (
              <LiveText
                text={made.replaced}
                label="the text after replacing"
                name="replaced.txt"
                facts="After replacing"
                wrap
              />
            )}
            {made.total > 0 && (
              <>
                <TablePreview
                  label="Matches"
                  names={['From', 'Match', ...groups.map((name) => `Group ${name}`)]}
                  rows={made.matches.map((each) => [
                    String(each.start),
                    each.text,
                    ...each.groups.map((group) => group.text ?? 'none'),
                  ])}
                  total={made.total}
                  caption={
                    made.total > 50 ? (
                      <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
                        First 50 of {made.total.toLocaleString('en')} shown
                      </p>
                    ) : undefined
                  }
                />
                <LiveText
                  text={made.matches.map((each) => each.text).join('\n')}
                  label="the matches, one per line"
                  name="matches.txt"
                  facts={
                    made.total > made.matches.length
                      ? `The first ${made.matches.length} matches`
                      : 'The matches, one per line'
                  }
                  wrap
                />
              </>
            )}
          </div>
        )
      )}
    </LiveLayout>
  )
}
