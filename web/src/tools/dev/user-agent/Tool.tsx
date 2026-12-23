import { useMemo, useState, useSyncExternalStore } from 'react'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { ValueRows, type ValueRow } from '@/components/tool/ValueRows'
import { Panel } from '@/components/console/Panel'
import { Button } from '@/components/ui/button'
import { attempt } from '@/lib/attempt'
import { readAgent } from '@/ops/dev/web/userAgent'
import { meta } from './meta'

const onResize = (tell: () => void) => {
  window.addEventListener('resize', tell)
  return () => window.removeEventListener('resize', tell)
}

/** What any page can find out without asking. */
function ownDetails(windowSize: string): ValueRow[] {
  const { screen } = window
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const memory = (navigator as { deviceMemory?: number }).deviceMemory
  const yes = (query: string) => matchMedia(query).matches
  return [
    { label: 'Window', value: windowSize },
    {
      label: 'Screen',
      value: `${screen.width} × ${screen.height}`,
      note: `${window.devicePixelRatio.toLocaleString('en', { maximumFractionDigits: 2 })} dots to a pixel, ${screen.colorDepth}-bit colour`,
    },
    { label: 'Languages', value: navigator.languages.join(', ') },
    { label: 'Time zone', value: zone },
    { label: 'Processor threads', value: String(navigator.hardwareConcurrency ?? 'not said') },
    ...(memory ? [{ label: 'Memory', value: `${memory} GB`, note: 'Rounded, on purpose' }] : []),
    { label: 'Touch points', value: String(navigator.maxTouchPoints) },
    {
      label: 'Theme',
      value: yes('(prefers-color-scheme: dark)') ? 'Dark' : 'Light',
      note: yes('(prefers-reduced-motion: reduce)') ? 'Asks for less motion' : undefined,
    },
    { label: 'Cookies', value: navigator.cookieEnabled ? 'Allowed' : 'Blocked' },
  ]
}

export default function UserAgentTool() {
  const own = navigator.userAgent
  const [text, setText] = useState(own)
  const size = useSyncExternalStore(onResize, () => `${window.innerWidth} × ${window.innerHeight}`)

  const made = useMemo(() => (text.trim() ? attempt(() => readAgent(text)) : undefined), [text])
  const facts = made?.value

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <SourceBox label="User agent" value={text} onChange={setText} rows={5} />
          <Button variant="outline" onClick={() => setText(own)} className="self-start">
            USE MINE
          </Button>
        </>
      }
      below={
        <Panel label="C · What your browser tells every page" tone="deep">
          <ValueRows label="What your browser tells every page" rows={ownDetails(size)} />
        </Panel>
      }
    >
      {!facts ? (
        made?.problem ? (
          <Problem>{made.problem}</Problem>
        ) : (
          <Hint>Paste a user agent, and what it says shows here.</Hint>
        )
      ) : (
        <>
          <ValueRows
            label="What it says"
            rows={[
              ...(facts.bot ? [{ label: 'Not a person', value: facts.bot }] : []),
              { label: 'Browser', value: facts.browser },
              ...(facts.version ? [{ label: 'Version', value: facts.version }] : []),
              { label: 'System', value: facts.system },
              { label: 'Device', value: facts.device },
              { label: 'Engine', value: facts.engine },
            ]}
          />
          <Notes notes={facts.notes} />
        </>
      )}
    </LiveLayout>
  )
}
