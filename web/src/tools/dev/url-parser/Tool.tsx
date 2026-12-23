import { useMemo, useState } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { ValueRows, type ValueRow } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { attempt } from '@/lib/attempt'
import { focusSoon } from '@/lib/focusSoon'
import {
  buildUrl,
  isTracker,
  parseUrl,
  queryParts,
  stripTrackers,
  type QueryPart,
} from '@/ops/dev/web/url'
import { meta } from './meta'

const EXAMPLE =
  'https://shop.example.com:8443/caf%C3%A9/menu?item=42&size=large&utm_source=news&gclid=abc123#prices'

export default function UrlParserTool() {
  const [text, setText] = useState(EXAMPLE)
  /** the query while it is being edited; the address alone would drop an empty row */
  const [draft, setDraft] = useState<{ text: string; params: QueryPart[] }>()

  const made = useMemo(
    () =>
      text.trim() ? attempt(() => ({ parts: parseUrl(text), ...stripTrackers(text) })) : undefined,
    [text],
  )
  const read = made?.value
  const parts = read?.parts
  const params = draft?.text === text ? draft.params : parts ? queryParts(text) : []
  // && in an address leaves empty places, which are kept and not shown
  const shown = params.map((part, at) => ({ ...part, at })).filter(({ raw }) => raw !== '')

  const change = (next: QueryPart[]) => {
    const url = buildUrl(text, next)
    setText(url)
    setDraft({ text: url, params: next })
  }
  const edit = (at: number, some: Partial<QueryPart>) =>
    change(params.map((part, i) => (i === at ? { ...part, ...some, raw: undefined } : part)))

  const rows: ValueRow[] = parts
    ? [
        { label: 'Scheme', value: parts.scheme },
        { label: 'User', value: parts.user },
        { label: 'Password', value: parts.password },
        { label: 'Site', value: parts.host },
        { label: 'Port', value: parts.port },
        { label: 'Path', value: parts.path },
        { label: 'After #', value: parts.hash },
      ].filter(({ value }) => value)
    : []

  return (
    <LiveLayout
      meta={meta}
      footnote="Read in this tab. The address is never opened"
      settings={
        <>
          <SourceBox label="Address" value={text} onChange={setText} rows={4} />
          {parts && (
            <Field label="Query" aside={String(shown.length)}>
              {shown.length > 0 && (
                <ol className="flex flex-col gap-1.5">
                  {shown.map(({ name, value, at }, i) => (
                    <li key={at} className="grid grid-cols-[1fr_1.4fr_auto] gap-1.5">
                      <Input
                        aria-label={`Name ${i + 1}`}
                        value={name}
                        onChange={(e) => edit(at, { name: e.target.value })}
                        spellCheck={false}
                        className={`h-9 font-mono text-[12.5px] ${isTracker(name) ? 'text-egress' : ''}`}
                      />
                      <Input
                        aria-label={`Value ${i + 1}: ${name}`}
                        value={value}
                        onChange={(e) => edit(at, { value: e.target.value })}
                        spellCheck={false}
                        className="h-9 font-mono text-[12.5px]"
                      />
                      <Button
                        variant="outline"
                        aria-label={`Remove ${name || `row ${i + 1}`}`}
                        data-remove={i}
                        onClick={() => {
                          change(params.filter((_, each) => each !== at))
                          focusSoon(
                            `[data-remove="${i}"]`,
                            `[data-remove="${i - 1}"]`,
                            '[data-add]',
                          )
                        }}
                        className="h-9 px-2.5"
                      >
                        <XIcon />
                      </Button>
                    </li>
                  ))}
                </ol>
              )}
              <Button
                variant="outline"
                data-add
                onClick={() => change([...params, { name: '', value: '' }])}
                className="h-9 self-start"
              >
                <PlusIcon data-icon="inline-start" />
                ADD A SETTING
              </Button>
            </Field>
          )}
        </>
      }
    >
      {!made ? (
        <Hint>Paste an address, and its parts show here.</Hint>
      ) : !read ? (
        <Problem>{made.problem}</Problem>
      ) : (
        <>
          <ValueRows label="The parts of the address" rows={rows} />
          {read.removed.length > 0 && (
            <div className="mt-5">
              <div className="label">Without trackers</div>
              <LiveText
                text={read.url}
                label="the address without trackers"
                facts={`Taken out: ${[...new Set(read.removed)].join(', ')}`}
                wrap
              />
            </div>
          )}
          <div className="mt-5">
            <div className="label">The whole address</div>
            <LiveText text={text.trim()} label="the address" wrap />
          </div>
        </>
      )}
    </LiveLayout>
  )
}
