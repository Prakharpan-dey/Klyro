import { useDeferredValue, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { ValueRows } from '@/components/tool/ValueRows'
import { FANCY_STYLES, plainLetters } from '@/ops/text/make/fancy'
import { meta } from './meta'

/** Longer than this it is no longer for decoration, and two dozen copies of it are a lot. */
const MOST = 2000

export default function FancyTextTool() {
  const [way, setWay] = useState<'fancy' | 'plain'>('fancy')
  const [text, setText] = useState('Hello there')
  const settled = useDeferredValue(text)
  const back = way === 'plain'
  const cut = !back && settled.length > MOST
  const made = useMemo(() => {
    if (back) return []
    const start = [...settled.slice(0, MOST)].join('')
    return FANCY_STYLES.map(({ name, make }) => ({ label: name, value: make(start) }))
  }, [back, settled])

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Turn">
            <Segmented
              label="Turn"
              value={way}
              onChange={setWay}
              options={[
                { value: 'fancy', label: 'Plain → fancy' },
                { value: 'plain', label: 'Fancy → plain' },
              ]}
            />
          </Field>
          <SourceBox
            label="Text"
            value={text}
            onChange={setText}
            rows={4}
            most={1}
            prose
            placeholder={back ? '𝓗𝓮𝓵𝓵𝓸' : 'Hello'}
          />
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Screen readers spell these letters out or skip them, and search does not find words
            written with them. Keep them for decoration. Only A to Z and digits have such signs.
          </p>
        </>
      }
      footnote="Made in this tab"
    >
      {!settled.trim() ? (
        <Hint>Type something, and it shows here in every style.</Hint>
      ) : back ? (
        <LiveText text={plainLetters(settled)} label="the plain text" name="plain.txt" prose />
      ) : (
        <>
          {cut && <Hint>Only the first {MOST.toLocaleString('en')} letters are used.</Hint>}
          <ValueRows label="Fancy letters" rows={made} />
        </>
      )}
    </LiveLayout>
  )
}
