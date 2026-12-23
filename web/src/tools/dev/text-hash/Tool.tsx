import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Notes, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { ValueRows } from '@/components/tool/ValueRows'
import { Input } from '@/components/ui/input'
import { useAsync } from '@/hooks/useAsync'
import { findHash, hashText, hmacText, type KeyForm } from '@/ops/dev/make/hash'
import { meta } from './meta'

export default function TextHashTool() {
  const [text, setText] = useState('')
  const [opened, setOpened] = useState<string>()
  const [keyed, setKeyed] = useState(false)
  const [key, setKey] = useState('')
  const [form, setForm] = useState<KeyForm>('text')
  const [show, setShow] = useState<'hex' | 'base64'>('hex')
  const [wanted, setWanted] = useState('')

  const made = useAsync(
    () => (keyed ? hmacText(text, key, form) : hashText(text)),
    JSON.stringify([text, keyed, key, form]),
  )
  const rows = made?.value ?? []
  const given = wanted.trim()
  const match = given ? findHash(given, rows) : undefined

  const notes: string[] = []
  if (!text && made) notes.push('There is no text yet: these are the hashes of nothing.')
  if (keyed && !key) notes.push('The key is empty, so this proves nothing about who made it.')
  if (opened) {
    notes.push(
      `These are for the text in ${opened}. For the hash of the file itself, byte for byte, use Hash File.`,
    )
  }

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <SourceBox
            label="Text"
            value={text}
            onChange={(value) => {
              setText(value)
              setOpened(undefined)
            }}
            onName={setOpened}
            rows={5}
            placeholder="Every letter and space counts"
          />
          <SwitchRow id="th-keyed" label="With a key (HMAC)" checked={keyed} onChange={setKeyed} />
          {keyed && (
            <Field label="Key" htmlFor="th-key">
              <Input
                id="th-key"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                className="h-10 font-mono text-sm"
              />
              <Segmented
                label="The key is written as"
                value={form}
                onChange={setForm}
                options={[
                  { value: 'text', label: 'Text' },
                  { value: 'hex', label: 'Hex' },
                  { value: 'base64', label: 'Base64' },
                ]}
              />
            </Field>
          )}
          <Field label="Show as">
            <Segmented
              label="Show as"
              value={show}
              onChange={setShow}
              options={[
                { value: 'hex', label: 'Hex' },
                { value: 'base64', label: 'Base64' },
              ]}
            />
          </Field>
          <Field label="Compare with, if you have one" htmlFor="th-wanted">
            <Input
              id="th-wanted"
              value={wanted}
              onChange={(e) => setWanted(e.target.value)}
              placeholder="Paste a hash"
              spellCheck={false}
              className="h-10 font-mono text-sm"
            />
          </Field>
        </>
      }
    >
      {made?.error ? (
        <Problem>{made.error}</Problem>
      ) : (
        <>
          {given && made && (
            <p
              role="status"
              className={`mt-3.5 font-sans text-[13px] ${match ? 'text-local' : 'text-destructive'}`}
            >
              {match
                ? `It is the same as the ${match.label}.`
                : 'It is not the same as any of these.'}
            </p>
          )}
          <ValueRows
            label="Hashes"
            rows={rows.map((each) => ({
              label: each.label,
              value: each[show],
              note: each.note,
              show: <span className="break-all">{each[show]}</span>,
            }))}
          />
          <Notes notes={notes} />
        </>
      )}
    </LiveLayout>
  )
}
