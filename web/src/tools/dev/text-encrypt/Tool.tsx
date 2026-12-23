import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { lockText, unlockText } from '@/ops/dev/make/message'
import { meta } from './meta'

export default function TextEncryptTool() {
  const [way, setWay] = useState<'lock' | 'unlock'>('lock')
  // each side keeps its own text, so looking at the other loses nothing
  const [texts, setTexts] = useState({ lock: '', unlock: '' })
  /** what was put in the other box from here, and may be replaced from here */
  const [passed, setPassed] = useState('')
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  /** what was made and from what, so that a later change takes it away */
  const [made, setMade] = useState<{ from: string; value?: string; problem?: string }>()
  const back = way === 'unlock'
  const text = texts[way]
  const setText = (value: string) => setTexts({ ...texts, [way]: value })
  const from = JSON.stringify([way, text, password])
  const current = made?.from === from ? made : undefined

  const run = async () => {
    setBusy(true)
    try {
      const value = await (back ? unlockText(text, password) : lockText(text, password))
      setMade({ from, value })
    } catch (err) {
      setMade({ from, problem: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <LiveLayout
      meta={meta}
      footnote="Locked and unlocked in this tab. The password is not kept"
      settings={
        <>
          <Field label="Do">
            <Segmented
              label="Do"
              value={way}
              onChange={(next) => {
                setWay(next)
                // what was just locked is what people try to unlock
                if (next !== 'unlock' || !current?.value) return
                if (texts.unlock && texts.unlock !== passed) return
                setTexts({ ...texts, unlock: current.value })
                setPassed(current.value)
              }}
              options={[
                { value: 'lock', label: 'Lock' },
                { value: 'unlock', label: 'Unlock' },
              ]}
            />
          </Field>
          <SourceBox
            key={way}
            label={back ? 'Locked message' : 'Message'}
            value={text}
            onChange={setText}
            rows={7}
            most={20}
            placeholder={back ? 'S0xZUk8x…' : 'The door code is 4711'}
          />
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (text && password && !busy) void run()
            }}
          >
            <Field label="Password" htmlFor="te-password">
              <Input
                id="te-password"
                type={shown ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="off"
                className="h-10 text-sm"
              />
            </Field>
            <SwitchRow
              id="te-shown"
              label="Show the password"
              checked={shown}
              onChange={setShown}
            />
            <Button
              type="submit"
              disabled={busy || !text || !password}
              className="h-auto py-3 text-[11.5px] font-semibold tracking-[0.12em]"
            >
              {busy ? 'WORKING…' : back ? 'UNLOCK' : 'LOCK'}
            </Button>
          </form>
          {!back && (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              Send the password another way than the message. If it is forgotten, nobody can open
              the message again.
            </p>
          )}
        </>
      }
    >
      {current?.problem ? (
        <Problem>{current.problem}</Problem>
      ) : current?.value !== undefined ? (
        <LiveText
          text={current.value}
          label={back ? 'the message' : 'the locked message'}
          name={back ? 'message.txt' : 'locked.txt'}
          facts={back ? 'Unlocked' : 'Locked with AES-256'}
          wrap
        />
      ) : (
        <Hint>
          {busy
            ? 'Working. The key is made slowly on purpose, which is what makes guessing slow.'
            : back
              ? 'Paste a locked message and its password, then press Unlock.'
              : 'Type a message and a password, then press Lock.'}
        </Hint>
      )}
    </LiveLayout>
  )
}
