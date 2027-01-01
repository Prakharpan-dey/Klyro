import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { Choices } from '@/components/tool/Choices'
import { TextField } from '@/components/tool/TextField'
import { Textarea } from '@/components/ui/textarea'
import type { MadeTable } from '@/ops/textJobs'
import { REDACT_KINDS, type RedactKind } from '@/ops/text/find/redact'
import { cn } from '@/lib/utils'
import { TextJobLayout } from '../_shared/TextJobLayout'
import { meta } from './meta'

const SHOWN = 300

/** Every find with a box to leave it in. A row is kind, text, times, stand-in, key, kept. */
function Finds({
  table,
  onKeep,
}: {
  table: MadeTable
  onKeep: (key: string, keep: boolean) => void
}) {
  if (!table.total) {
    return (
      <p role="status" className="mt-3.5 font-sans text-[12.5px] text-egress">
        Nothing was found to replace. List names and other words yourself, one to a line.
      </p>
    )
  }
  return (
    <section className="mt-3.5" aria-label="What was found">
      <p className="font-sans text-[12.5px] text-soft">
        Found, and replaced where ticked. Untick what should stay.
      </p>
      <ul className="mt-2 max-h-64 overflow-auto border border-line-soft">
        {table.rows.slice(0, SHOWN).map(([kind, text, times, becomes, key, kept]) => (
          <li key={key} className="border-b border-line-soft last:border-0">
            <label className="flex cursor-pointer items-baseline gap-2.5 px-3 py-1.5 pointer-coarse:items-center font-mono text-[12px] hover:bg-line-soft/30">
              <input
                type="checkbox"
                checked={!kept}
                onChange={(e) => onKeep(key, !e.target.checked)}
                className="translate-y-0.5 accent-primary"
              />
              <span className="w-16 shrink-0 text-[12px] text-faint">{kind}</span>
              <span
                className={cn('min-w-0 flex-1 break-words', kept ? 'text-egress' : 'text-soft')}
              >
                {text}
              </span>
              <span className="shrink-0 text-faint">{times}×</span>
              <span className="max-w-32 shrink-0 truncate text-local">
                {kept ? 'stays' : becomes || 'nothing'}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {table.total > SHOWN && (
        <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
          The first {SHOWN} of {table.total.toLocaleString('en')} are listed; all are replaced.
        </p>
      )}
    </section>
  )
}

export default function TextRedactorTool() {
  const [words, setWords] = useState('')
  const [kinds, setKinds] = useState<RedactKind[]>(['email', 'phone', 'card', 'id', 'ip'])
  const [style, setStyle] = useState<'label' | 'bar' | 'own'>('label')
  const [own, setOwn] = useState('[removed]')
  const [keep, setKeep] = useState<string[]>([])

  return (
    <TextJobLayout
      meta={meta}
      job="redact"
      options={{ words, kinds, style, own, keep }}
      prose
      pastedName="text.txt"
      pasteLabel="Or paste the text"
      placeholder="Asha Rao (asha@example.com) called from +91 98765 43210."
      intakeHint="Text files: a chat, a log, a letter. For a PDF, use Redact PDF."
      empty="Add a file or paste some text, and the redacted text shows here."
      runLabel="SAVE REDACTED TEXT"
      footnote="Replaced for good, in this tab"
      table={(table) => (
        <Finds
          table={table}
          onKeep={(key, stays) =>
            setKeep(stays ? [...keep, key] : keep.filter((each) => each !== key))
          }
        />
      )}
      before={
        <>
          <Field label="Names and other words" htmlFor="tr-words">
            <Textarea
              id="tr-words"
              value={words}
              onChange={(e) => setWords(e.target.value)}
              rows={4}
              spellCheck={false}
              autoComplete="off"
              placeholder={'Asha Rao\nAsha\nRao\nNorthwind Ltd'}
              className="max-h-60 min-h-24 font-mono text-[12px]"
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              One to a line. No program finds names reliably, so list each way they are written:
              full name, first name, nickname.
            </p>
          </Field>
          <Choices label="Also find" options={REDACT_KINDS} picked={kinds} onChange={setKinds} />
          <Field label="Replace with">
            <Segmented
              label="Replace with"
              value={style}
              onChange={setStyle}
              options={[
                { value: 'label', label: '[NAME 1]' },
                { value: 'bar', label: '█████' },
                { value: 'own', label: 'Own text' },
              ]}
            />
            {style === 'label' && (
              <p className="font-sans text-[12px] leading-relaxed text-faint">
                The same person or number gets the same label all through a file. In several files,
                names keep their label; the others are counted anew in each.
              </p>
            )}
          </Field>
          {style === 'own' && (
            <TextField id="tr-own" label="Own text" value={own} onChange={setOwn} />
          )}
        </>
      }
      after={
        <p className="font-sans text-[12.5px] leading-relaxed text-soft">
          Read the result before you share it. What was missed is still there, and what is left can
          give a person away too, such as a job title or a place.
        </p>
      }
    />
  )
}
